// src/app/features/transactions/entities/transaction.entity.ts

import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../../common/entities/base.entity';
import { User } from '../../auth/entities/user.entity';
import { Wallet } from '../../wallet/entities/wallet.entity';
import { SupportedCurrency } from '../../wallet/entities/wallet-balance.entity';
import { FxRate } from '../../fx/entities/fx-rate.entity';

export const TransactionType = {
  FUNDING: 'funding',
  CONVERSION: 'conversion',
  TRADE: 'trade',
};

export type TransactionType =
  (typeof TransactionType)[keyof typeof TransactionType];

export const TransactionStatus = {
  PENDING: 'pending',
  COMPLETED: 'completed',
  FAILED: 'failed',
  REVERSED: 'reversed',
};

export type TransactionStatus =
  (typeof TransactionStatus)[keyof typeof TransactionStatus];

@Entity('transactions')
export class Transaction extends BaseEntity {
  @Column({ name: 'user_id' })
  @Index()
  userId: string;

  @Column({ name: 'wallet_id' })
  @Index()
  walletId: string;

  @Column({ type: 'enum', enum: TransactionType })
  @Index()
  type: TransactionType;

  @Column({
    type: 'enum',
    enum: TransactionStatus,
    default: TransactionStatus.PENDING,
  })
  @Index()
  status: TransactionStatus;

  // Debit side
  @Column({
    name: 'from_currency',
    type: 'enum',
    enum: SupportedCurrency,
    nullable: true, // null for pure funding
  })
  fromCurrency: SupportedCurrency | null;

  @Column({
    name: 'from_amount',
    type: 'decimal',
    precision: 20,
    scale: 8,
    nullable: true,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => (value ? parseFloat(value) : null),
    },
  })
  fromAmount: number | null;

  // Credit side
  @Column({
    name: 'to_currency',
    type: 'enum',
    enum: SupportedCurrency,
  })
  toCurrency: SupportedCurrency;

  @Column({
    name: 'to_amount',
    type: 'decimal',
    precision: 20,
    scale: 8,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => parseFloat(value),
    },
  })
  toAmount: number;

  // FX info
  @Column({
    name: 'fx_rate',
    type: 'decimal',
    precision: 20,
    scale: 8,
    nullable: true,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => (value ? parseFloat(value) : null),
    },
  })
  fxRate: number | null;

  @Column({ name: 'fx_rate_id', nullable: true })
  fxRateId: string | null;

  //   @Column({
  //     name: 'idempotency_key',
  //     length: 100,
  //     unique: true,
  //     nullable: true,
  //   })
  //   idempotencyKey: string | null;

  @Column({
    name: 'idempotency_key',
    type: 'varchar',
    length: 100,
    unique: true,
    nullable: true,
  })
  idempotencyKey: string | null;

  @Column({ length: 100, unique: true })
  reference: string; // auto-generated e.g. TXN-1721234567-ABC123

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, any> | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  @Index()
  completedAt: Date | null;

  // Relations
  @ManyToOne(() => User, (user) => user.transactions)
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => Wallet, (wallet) => wallet.transactions)
  @JoinColumn({ name: 'wallet_id' })
  wallet: Wallet;

  @ManyToOne(() => FxRate, { nullable: true, eager: false })
  @JoinColumn({ name: 'fx_rate_id' })
  fxRateSnapshot: FxRate | null;
}
