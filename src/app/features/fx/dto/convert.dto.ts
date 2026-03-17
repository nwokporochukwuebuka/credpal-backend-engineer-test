import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  NotEquals,
} from 'class-validator';
import { SupportedCurrency } from '../../wallet/entities/wallet-balance.entity';

export class ConvertDto {
  @IsEnum(SupportedCurrency, { message: 'Invalid source currency' })
  fromCurrency: SupportedCurrency;

  @IsEnum(SupportedCurrency, { message: 'Invalid target currency' })
  @NotEquals('fromCurrency', {
    message: 'Source and target currency cannot be the same',
  })
  toCurrency: SupportedCurrency;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Minimum conversion amount is 0.01' })
  amount: number; // amount of fromCurrency to convert

  @IsString()
  @IsOptional()
  idempotencyKey?: string;
}
