// src/app/features/wallet/trading.service.ts

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Wallet } from './entities/wallet.entity';
import {
  WalletBalance,
  SupportedCurrency,
} from './entities/wallet-balance.entity';
import { FxService } from '../fx/fx.service';
import {
  Transaction,
  TransactionStatus,
  TransactionType,
} from '../transactions/entities/transaction.entity';
import { ConvertDto } from '../fx/dto/convert.dto';
import { TradeDto } from '../fx/dto/trade.dto';
import { generateReference } from 'src/common/util/reference.util';

// Internal shape so convert + trade share the same core logic
interface ExecuteExchangeParams {
  userId: string;
  fromCurrency: SupportedCurrency;
  toCurrency: SupportedCurrency;
  amount: number;
  type: typeof TransactionType.CONVERSION | typeof TransactionType.TRADE;
  idempotencyKey?: string;
}

@Injectable()
export class TradingService {
  private readonly logger = new Logger(TradingService.name);

  constructor(
    @InjectRepository(Wallet)
    private readonly walletRepo: Repository<Wallet>,

    @InjectRepository(WalletBalance)
    private readonly balanceRepo: Repository<WalletBalance>,

    @InjectRepository(Transaction)
    private readonly transactionRepo: Repository<Transaction>,

    private readonly fxService: FxService,
    private readonly dataSource: DataSource,
  ) {}

  // ─── CONVERT ─────────────────────────────────────────────────
  async convert(userId: string, dto: ConvertDto) {
    return this.executeExchange({
      userId,
      fromCurrency: dto.fromCurrency,
      toCurrency: dto.toCurrency,
      amount: dto.amount,
      type: TransactionType.CONVERSION,
      idempotencyKey: dto.idempotencyKey,
    });
  }

  // ─── TRADE ───────────────────────────────────────────────────
  async trade(userId: string, dto: TradeDto) {
    // Enforce requirement: one side must always be NGN
    const hasNgn =
      dto.fromCurrency === SupportedCurrency.NGN ||
      dto.toCurrency === SupportedCurrency.NGN;

    if (!hasNgn) {
      throw new BadRequestException(
        'Trading is only supported between NGN and another currency. ' +
          'For example: NGN → USD or EUR → NGN.',
      );
    }

    return this.executeExchange({
      userId,
      fromCurrency: dto.fromCurrency,
      toCurrency: dto.toCurrency,
      amount: dto.amount,
      type: TransactionType.TRADE,
      idempotencyKey: dto.idempotencyKey,
    });
  }

  // ─── CORE EXCHANGE LOGIC (shared by convert + trade) ─────────
  private async executeExchange(params: ExecuteExchangeParams) {
    const { userId, fromCurrency, toCurrency, amount, type, idempotencyKey } =
      params;

    // ── Validate currencies are different ──
    if (fromCurrency === toCurrency) {
      throw new BadRequestException(
        'Source and target currency cannot be the same',
      );
    }

    // ── Idempotency check ──────────────────────────────────────
    // If the client already sent this exact request and it succeeded,
    // return the original result instead of processing again
    if (idempotencyKey) {
      const existing = await this.transactionRepo.findOne({
        where: { idempotencyKey },
      });
      if (existing) {
        this.logger.log(
          `Duplicate request detected for key: ${idempotencyKey}`,
        );
        return {
          message: 'Transaction already processed',
          data: {
            transaction: this.formatTransaction(existing),
            duplicate: true,
          },
        };
      }
    }

    // ── Get wallet ─────────────────────────────────────────────
    const wallet = await this.walletRepo.findOne({
      where: { user: { id: userId } },
    });
    if (!wallet) throw new NotFoundException('Wallet not found');

    // ── Fetch live FX rate BEFORE entering DB transaction ──────
    // We do this outside the DB transaction intentionally:
    // - DB transactions should be as short as possible
    // - If FX API is slow, we don't want to hold a DB lock while waiting
    // - Rate is still "live enough" — the whole operation takes <100ms
    const { rate, fxRateRecord } = await this.fxService.getRate(
      fromCurrency,
      toCurrency,
    );

    // Calculate how much the user will receive
    // e.g. 1000 NGN × 0.000631 = 0.631 USD
    const toAmount = this.calculateToAmount(amount, rate);

    this.logger.log(
      `Exchange: ${amount} ${fromCurrency} → ${toAmount} ${toCurrency} @ rate ${rate}`,
    );

    // ── Execute atomically ─────────────────────────────────────
    const result = await this.dataSource.transaction(async (manager) => {
      // Lock BOTH balance rows at the same time
      // This prevents two simultaneous trades from reading stale balances
      // Order locks consistently (alphabetical) to prevent deadlocks
      const [firstCurrency, secondCurrency] = [fromCurrency, toCurrency].sort();

      const firstBalance = await manager.findOne(WalletBalance, {
        where: {
          walletId: wallet.id,
          currency: firstCurrency as SupportedCurrency,
        },
        lock: { mode: 'pessimistic_write' },
      });

      const secondBalance = await manager.findOne(WalletBalance, {
        where: {
          walletId: wallet.id,
          currency: secondCurrency as SupportedCurrency,
        },
        lock: { mode: 'pessimistic_write' },
      });

      // Map them back by currency name for clarity
      const balanceMap = new Map<string, WalletBalance | null>([
        [firstCurrency, firstBalance],
        [secondCurrency, secondBalance],
      ]);

      // ── Get or create fromCurrency balance ──
      let fromBalance = balanceMap.get(fromCurrency);
      if (!fromBalance) {
        // User has never held this currency — balance is effectively 0
        fromBalance = manager.create(WalletBalance, {
          walletId: wallet.id,
          currency: fromCurrency,
          balance: 0,
        });
      }

      // ── Insufficient balance check ─────────────────────────
      // Use Number() to handle TypeORM decimal string issue
      if (Number(fromBalance.balance) < amount) {
        throw new BadRequestException(
          `Insufficient ${fromCurrency} balance. ` +
            `Available: ${Number(fromBalance.balance).toFixed(2)} ${fromCurrency}, ` +
            `Required: ${amount} ${fromCurrency}`,
        );
      }

      // ── Get or create toCurrency balance ──────────────────
      let toBalance = balanceMap.get(toCurrency);
      if (!toBalance) {
        // First time user is holding this currency — create the row
        toBalance = manager.create(WalletBalance, {
          walletId: wallet.id,
          currency: toCurrency,
          balance: 0,
        });
      }

      // ── Debit from source, credit to target ───────────────
      fromBalance.balance = Number(fromBalance.balance) - amount;
      toBalance.balance = Number(toBalance.balance) + toAmount;

      await manager.save(fromBalance);
      await manager.save(toBalance);

      // ── Record the transaction ─────────────────────────────
      const prefix = type === TransactionType.TRADE ? 'TRD' : 'CVT';
      const transaction = manager.create(Transaction, {
        userId,
        walletId: wallet.id,
        type,
        status: TransactionStatus.COMPLETED,
        fromCurrency,
        fromAmount: amount,
        toCurrency,
        toAmount,
        fxRate: rate,
        fxRateId: fxRateRecord?.id ?? null,
        idempotencyKey: idempotencyKey ?? null,
        reference: generateReference(prefix),
        description:
          `${type === TransactionType.TRADE ? 'Trade' : 'Convert'}: ` +
          `${amount} ${fromCurrency} → ${toAmount.toFixed(8)} ${toCurrency} @ ${rate}`,
        completedAt: new Date(),
        metadata: {
          rateSource: fxRateRecord?.source ?? 'unknown',
          rateFetchedAt: fxRateRecord?.fetchedAt ?? null,
        },
      });

      await manager.save(transaction);

      return {
        transaction,
        fromBalance,
        toBalance,
      };
    });

    return {
      message: `${type === TransactionType.TRADE ? 'Trade' : 'Conversion'} successful`,
      data: {
        summary: {
          from: {
            currency: fromCurrency,
            spent: amount,
            newBalance: Number(result.fromBalance.balance),
          },
          to: {
            currency: toCurrency,
            received: toAmount,
            newBalance: Number(result.toBalance.balance),
          },
          rateUsed: rate,
        },
        transaction: this.formatTransaction(result.transaction),
      },
    };
  }

  // ─── HELPERS ──────────────────────────────────────────────────
  private calculateToAmount(fromAmount: number, rate: number): number {
    // Round to 8 decimal places — precise enough for all FX pairs
    return Math.round(fromAmount * rate * 1e8) / 1e8;
  }

  private formatTransaction(tx: Transaction) {
    return {
      id: tx.id,
      reference: tx.reference,
      type: tx.type,
      status: tx.status,
      from: {
        currency: tx.fromCurrency,
        amount: tx.fromAmount,
      },
      to: {
        currency: tx.toCurrency,
        amount: tx.toAmount,
      },
      rateUsed: tx.fxRate,
      description: tx.description,
      createdAt: tx.createdAt,
    };
  }
}
