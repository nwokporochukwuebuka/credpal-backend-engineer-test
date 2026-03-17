import { IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { SupportedCurrency } from '../../wallet/entities/wallet-balance.entity';

export class TradeDto {
  @IsEnum(SupportedCurrency, { message: 'Invalid source currency' })
  fromCurrency: SupportedCurrency;

  @IsEnum(SupportedCurrency, { message: 'Invalid target currency' })
  toCurrency: SupportedCurrency;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Minimum trade amount is 0.01' })
  amount: number;

  @IsString()
  @IsOptional()
  idempotencyKey?: string;
}
