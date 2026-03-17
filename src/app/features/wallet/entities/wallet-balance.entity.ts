// src/app/features/wallet/entities/wallet-balance.entity.ts

import { Column, Entity, Index, JoinColumn, ManyToOne, Unique } from 'typeorm';
import { BaseEntity } from '../../../../common/entities/base.entity';
import { Wallet } from './wallet.entity';

export const SupportedCurrency = {
  NGN: 'NGN',
  USD: 'USD',
  EUR: 'EUR',
  GBP: 'GBP',
};

export type SupportedCurrency =
  (typeof SupportedCurrency)[keyof typeof SupportedCurrency];

@Entity('wallet_balances')
@Unique(['walletId', 'currency']) // one row per currency per wallet
export class WalletBalance extends BaseEntity {
  @Column({ name: 'wallet_id' })
  @Index()
  walletId: string;

  @Column({
    type: 'enum',
    enum: SupportedCurrency,
  })
  currency: SupportedCurrency;

  @Column({
    type: 'decimal',
    precision: 20,
    scale: 8,
    default: 0,
    transformer: {
      // TypeORM returns DECIMAL as string by default — this fixes that
      to: (value: number) => value,
      from: (value: string) => parseFloat(value),
    },
  })
  balance: number;

  // Relations
  @ManyToOne(() => Wallet, (wallet) => wallet.balances, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'wallet_id' })
  wallet: Wallet;
}
