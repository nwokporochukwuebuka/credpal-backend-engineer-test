// src/app/features/wallet/entities/wallet.entity.ts

import { Entity, JoinColumn, OneToMany, OneToOne } from 'typeorm';
import { BaseEntity } from '../../../../common/entities/base.entity';
import { User } from '../../auth/entities/user.entity';
import { Transaction } from '../../transactions/entities/transaction.entity';
import { WalletBalance } from './wallet-balance.entity';

@Entity('wallets')
export class Wallet extends BaseEntity {
  // Relations
  @OneToOne(() => User, (user) => user.wallet, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @OneToMany(() => WalletBalance, (balance) => balance.wallet, {
    cascade: true, // saving wallet also saves its balances
    eager: true, // always load balances when wallet is fetched
  })
  balances: WalletBalance[];

  @OneToMany(() => Transaction, (transaction) => transaction.wallet)
  transactions: Transaction[];
}
