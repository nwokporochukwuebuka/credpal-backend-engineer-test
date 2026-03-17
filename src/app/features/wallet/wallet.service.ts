import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { Wallet } from './entities/wallet.entity';
import {
  WalletBalance,
  SupportedCurrency,
} from './entities/wallet-balance.entity';
import {
  Transaction,
  TransactionType,
  TransactionStatus,
} from '../transactions/entities/transaction.entity';
import { FundWalletDto } from './dto/fund-wallet.dto';
import { generateReference } from 'src/common/util/reference.util';

@Injectable()
export class WalletService {
  constructor(
    @InjectRepository(Wallet)
    private readonly walletRepo: Repository<Wallet>,

    @InjectRepository(WalletBalance)
    private readonly balanceRepo: Repository<WalletBalance>,

    @InjectRepository(Transaction)
    private readonly transactionRepo: Repository<Transaction>,

    private readonly dataSource: DataSource,
  ) {}

  // ─── GET WALLET ───────────────────────────────────────────────
  async getWallet(userId: string) {
    const wallet = await this.walletRepo.findOne({
      where: { user: { id: userId } },
      relations: ['balances'],
    });

    if (!wallet) throw new NotFoundException('Wallet not found');

    // Shape the response — map balances into a clean currency → amount object
    const balances = wallet.balances.reduce(
      (acc, b) => {
        acc[b.currency] = b.balance;
        return acc;
      },
      {} as Record<SupportedCurrency, number>,
    );

    return {
      message: 'Wallet fetched successfully',
      data: {
        walletId: wallet.id,
        balances,
        currencies: wallet.balances.map((b) => b.currency),
      },
    };
  }

  // ─── FUND WALLET ──────────────────────────────────────────────
  async fundWallet(userId: string, dto: FundWalletDto) {
    const currency = dto.currency ?? SupportedCurrency.NGN;

    // Idempotency check — if this key was already processed, return the original tx
    if (dto.idempotencyKey) {
      const existing = await this.transactionRepo.findOne({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) {
        return {
          message: 'Transaction already processed',
          data: {
            transaction: this.formatTransaction(existing),
            duplicate: true,
          },
        };
      }
    }

    const wallet = await this.walletRepo.findOne({
      where: { user: { id: userId } },
    });

    if (!wallet) throw new NotFoundException('Wallet not found');

    const result = await this.dataSource.transaction(async (manager) => {
      // Lock the balance row so no other request can touch it simultaneously
      // This prevents race conditions when two funding requests come in at once
      let balanceRow = await manager.findOne(WalletBalance, {
        where: { walletId: wallet.id, currency },
        lock: { mode: 'pessimistic_write' },
      });

      // If user doesn't have this currency yet, create the row
      if (!balanceRow) {
        balanceRow = manager.create(WalletBalance, {
          walletId: wallet.id,
          currency,
          balance: 0,
        });
      }

      // Credit the balance
      balanceRow.balance = Number(balanceRow.balance) + Number(dto.amount);
      await manager.save(balanceRow);

      // Record the transaction
      const transaction = manager.create(Transaction, {
        userId,
        walletId: wallet.id,
        type: TransactionType.FUNDING,
        status: TransactionStatus.COMPLETED,
        fromCurrency: null,
        fromAmount: null,
        toCurrency: currency,
        toAmount: dto.amount,
        fxRate: null,
        idempotencyKey: dto.idempotencyKey ?? null,
        reference: generateReference('FND'),
        description: `Wallet funded with ${dto.amount} ${currency}`,
        completedAt: new Date(),
      });
      await manager.save(transaction);

      return { balanceRow, transaction };
    });

    return {
      message: `Wallet funded successfully`,
      data: {
        newBalance: result.balanceRow.balance,
        currency,
        transaction: this.formatTransaction(result.transaction),
      },
    };
  }

  // ─── INTERNAL: get or create a balance row (used by other services) ───
  async getOrCreateBalance(
    walletId: string,
    currency: SupportedCurrency,
    manager?: any,
  ): Promise<WalletBalance> {
    const repo = manager
      ? manager.getRepository(WalletBalance)
      : this.balanceRepo;

    let balance = await repo.findOne({ where: { walletId, currency } });

    if (!balance) {
      balance = repo.create({ walletId, currency, balance: 0 });
      await repo.save(balance);
    }

    return balance;
  }

  // ─── INTERNAL: get wallet by userId (used by other services) ──
  async getWalletByUserId(userId: string): Promise<Wallet> {
    const wallet = await this.walletRepo.findOne({
      where: { user: { id: userId } },
    });

    if (!wallet) throw new NotFoundException('Wallet not found');
    return wallet;
  }

  // ─── FORMAT HELPER ────────────────────────────────────────────
  private formatTransaction(tx: Transaction) {
    return {
      id: tx.id,
      reference: tx.reference,
      type: tx.type,
      status: tx.status,
      amount: tx.toAmount,
      currency: tx.toCurrency,
      description: tx.description,
      createdAt: tx.createdAt,
    };
  }
}
