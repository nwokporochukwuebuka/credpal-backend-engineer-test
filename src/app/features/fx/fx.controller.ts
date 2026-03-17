// src/app/features/fx/fx.controller.ts

import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { FxService } from './fx.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { VerifiedGuard } from '../../../common/guards/verified.guard';
import { SupportedCurrency } from '../wallet/entities/wallet-balance.entity';
import { BadRequestException } from '@nestjs/common';

@Controller('fx')
@UseGuards(JwtAuthGuard, VerifiedGuard)
export class FxController {
  constructor(private readonly fxService: FxService) {}

  // GET /fx/rates — all supported pairs
  @Get('rates')
  getAllRates() {
    return this.fxService.getAllRates();
  }

  // GET /fx/rates/NGN/USD — specific pair
  @Get('rates/:base/:quote')
  async getPairRate(
    @Param('base') base: string,
    @Param('quote') quote: string,
  ) {
    if (!base || !quote) {
      throw new BadRequestException('Please pass the base or quote as params');
    }

    const baseCurrency = base.toUpperCase() as SupportedCurrency;
    const quoteCurrency = quote.toUpperCase() as SupportedCurrency;

    const validCurrencies = Object.values(SupportedCurrency);
    if (
      !validCurrencies.includes(baseCurrency) ||
      !validCurrencies.includes(quoteCurrency)
    ) {
      throw new BadRequestException('Unsupported currency code');
    }

    const { rate, fromCache, fxRateRecord } = await this.fxService.getRate(
      baseCurrency,
      quoteCurrency,
    );

    return {
      message: 'Rates fetched successfully',
      data: {
        pair: `${baseCurrency}/${quoteCurrency}`,
        rate,
        fetchedAt: fxRateRecord?.fetchedAt,
        isStale: fromCache,
      },
    };
  }
}
