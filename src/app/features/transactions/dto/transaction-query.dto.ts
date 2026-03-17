import {
  IsEnum,
  IsInt,
  IsOptional,
  IsDateString,
  Min,
  Max,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  TransactionType,
  TransactionStatus,
} from '../entities/transaction.entity';
import { SupportedCurrency } from '../../wallet/entities/wallet-balance.entity';

export class TransactionQueryDto {
  @IsOptional()
  @IsEnum(TransactionType, { message: 'Invalid transaction type' })
  type?: TransactionType;

  @IsOptional()
  @IsEnum(TransactionStatus, { message: 'Invalid status' })
  status?: TransactionStatus;

  @IsOptional()
  @IsEnum(SupportedCurrency, { message: 'Invalid currency' })
  currency?: SupportedCurrency; // filters where fromCurrency OR toCurrency matches

  @IsOptional()
  @IsDateString()
  from?: string; // e.g. 2024-01-01

  @IsOptional()
  @IsDateString()
  to?: string; // e.g. 2024-12-31

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @IsEnum(['asc', 'desc'], { message: 'Order must be asc or desc' })
  @Transform(({ value }) => value?.toLowerCase())
  order?: 'asc' | 'desc' = 'desc'; // newest first by default
}
