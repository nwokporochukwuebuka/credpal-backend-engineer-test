// src/app/features/fx/entities/fx-rate.entity.ts

import { Column, Entity, Index, Unique } from 'typeorm';
import { BaseEntity } from '../../../../common/entities/base.entity';
import { SupportedCurrency } from '../../wallet/entities/wallet-balance.entity';

@Entity('fx_rates')
@Unique(['baseCurrency', 'quoteCurrency'])
export class FxRate extends BaseEntity {
  @Column({
    name: 'base_currency',
    type: 'enum',
    enum: SupportedCurrency,
  })
  @Index()
  baseCurrency: SupportedCurrency;

  @Column({
    name: 'quote_currency',
    type: 'enum',
    enum: SupportedCurrency,
  })
  @Index()
  quoteCurrency: SupportedCurrency;

  @Column({
    type: 'decimal',
    precision: 20,
    scale: 8,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => parseFloat(value),
    },
  })
  rate: number;

  @Column({ length: 50 })
  source: string; // 'exchangerate-api' | 'manual' | 'fallback'

  @Column({ name: 'fetched_at', type: 'timestamptz' })
  fetchedAt: Date;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  get isExpired(): boolean {
    return new Date() > this.expiresAt;
  }
}
