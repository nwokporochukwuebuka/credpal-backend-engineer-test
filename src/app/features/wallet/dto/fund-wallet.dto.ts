import { IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { SupportedCurrency } from '../entities/wallet-balance.entity';

export class FundWalletDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1, { message: 'Minimum funding amount is 1' })
  amount: number;

  @IsEnum(SupportedCurrency, { message: 'Invalid currency' })
  @IsOptional() // defaults to NGN if not provided
  currency?: SupportedCurrency;

  @IsString()
  @IsOptional()
  idempotencyKey?: string; // client sends this to prevent duplicate funding
}
