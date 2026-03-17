// src/app/features/transactions/transactions.service.ts

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  Transaction,
  TransactionType,
  TransactionStatus,
} from './entities/transaction.entity';
import { TransactionQueryDto } from './dto/transaction-query.dto';
import { SupportedCurrency } from '../wallet/entities/wallet-balance.entity';

@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactionRepo: Repository<Transaction>,
  ) {}

  // ─── GET ALL (paginated + filtered) ──────────────────────────
  async getTransactions(userId: string, query: TransactionQueryDto) {
    const {
      type,
      status,
      currency,
      from,
      to,
      page = 1,
      limit = 20,
      order = 'desc',
    } = query;

    const qb = this.transactionRepo
      .createQueryBuilder('tx')
      .where('tx.user_id = :userId', { userId })
      .orderBy('tx.created_at', order.toUpperCase() as 'ASC' | 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    // ── Optional filters ──────────────────────────────────────
    if (type) {
      qb.andWhere('tx.type = :type', { type });
    }

    if (status) {
      qb.andWhere('tx.status = :status', { status });
    }

    // Currency filter — match either side of the transaction
    if (currency) {
      qb.andWhere(
        '(tx.from_currency = :currency OR tx.to_currency = :currency)',
        { currency },
      );
    }

    // Date range filter
    if (from) {
      qb.andWhere('tx.created_at >= :from', { from: new Date(from) });
    }

    if (to) {
      // Include the full end day by setting time to end of day
      const endOfDay = new Date(to);
      endOfDay.setHours(23, 59, 59, 999);
      qb.andWhere('tx.created_at <= :to', { to: endOfDay });
    }

    const [transactions, total] = await qb.getManyAndCount();

    return {
      message: 'Transaction fetched successfully',
      data: {
        data: transactions.map(this.formatTransaction),
        meta: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasNextPage: page < Math.ceil(total / limit),
          hasPrevPage: page > 1,
        },
      },
    };
  }

  // ─── GET SINGLE by reference or id ───────────────────────────
  async getTransaction(userId: string, referenceOrId: string) {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        referenceOrId,
      );

    const qb = this.transactionRepo
      .createQueryBuilder('tx')
      .where('tx.user_id = :userId', { userId });

    if (isUuid) {
      qb.andWhere('tx.id = :id', { id: referenceOrId });
    } else {
      qb.andWhere('tx.reference = :reference', { reference: referenceOrId });
    }

    const transaction = await qb.getOne();

    if (!transaction) {
      throw new NotFoundException(`Transaction ${referenceOrId} not found`);
    }

    return {
      message: 'Transaction fetched successfully',
      data: this.formatTransaction(transaction),
    };
  }

  // ─── SUMMARY STATS (bonus — useful for frontend dashboard) ───
  async getSummary(userId: string) {
    const stats = await this.transactionRepo
      .createQueryBuilder('tx')
      .select('tx.type', 'type')
      .addSelect('tx.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .addSelect('SUM(tx.to_amount)', 'totalAmount')
      .where('tx.user_id = :userId', { userId })
      .groupBy('tx.type')
      .addGroupBy('tx.status')
      .getRawMany();

    // Total funding received in NGN
    const totalFunded = await this.transactionRepo
      .createQueryBuilder('tx')
      .select('SUM(tx.to_amount)', 'total')
      .where('tx.user_id = :userId', { userId })
      .andWhere('tx.type = :type', { type: TransactionType.FUNDING })
      .andWhere('tx.status = :status', { status: TransactionStatus.COMPLETED })
      .andWhere('tx.to_currency = :currency', {
        currency: SupportedCurrency.NGN,
      })
      .getRawOne();

    // Total trades completed
    const totalTrades = await this.transactionRepo.count({
      where: {
        userId,
        type: TransactionType.TRADE,
        status: TransactionStatus.COMPLETED,
      },
    });

    return {
      message: 'Transaction summary fetched successfully',
      data: {
        breakdown: stats.map((s) => ({
          type: s.type,
          status: s.status,
          count: parseInt(s.count),
          totalAmount: parseFloat(s.totalAmount ?? 0),
        })),
        totalFundedNgn: parseFloat(totalFunded?.total ?? 0),
        totalTradesCompleted: totalTrades,
      },
    };
  }

  // ─── FORMAT HELPER ────────────────────────────────────────────
  private formatTransaction(tx: Transaction) {
    const isExchange =
      tx.type === TransactionType.CONVERSION ||
      tx.type === TransactionType.TRADE;

    return {
      id: tx.id,
      reference: tx.reference,
      type: tx.type,
      status: tx.status,
      // Funding only has a "to" side — no from
      ...(isExchange && {
        from: {
          currency: tx.fromCurrency,
          amount: tx.fromAmount,
        },
      }),
      to: {
        currency: tx.toCurrency,
        amount: tx.toAmount,
      },
      ...(isExchange && { rateUsed: tx.fxRate }),
      description: tx.description,
      completedAt: tx.completedAt,
      createdAt: tx.createdAt,
    };
  }
}
