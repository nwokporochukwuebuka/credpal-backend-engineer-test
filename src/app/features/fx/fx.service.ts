import {
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { firstValueFrom } from 'rxjs';
import { timeout, catchError } from 'rxjs/operators';
import { throwError } from 'rxjs';

import { FxRate } from './entities/fx-rate.entity';
import { SupportedCurrency } from '../wallet/entities/wallet-balance.entity';
import {
  SUPPORTED_PAIRS,
  FX_CACHE_TTL_MS,
  FX_API_ERRORS,
} from './fx.constants';

// In-memory cache shape
interface CachedRate {
  rate: number;
  fetchedAt: Date;
  expiresAt: Date;
}

@Injectable()
export class FxService {
  private readonly logger = new Logger(FxService.name);
  private readonly apiKey: string;
  private readonly baseUrl: string;

  // In-memory cache: key = "NGN_USD", value = cached rate
  private rateCache = new Map<string, CachedRate>();

  constructor(
    @InjectRepository(FxRate)
    private readonly fxRateRepo: Repository<FxRate>,

    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {
    this.apiKey = this.configService.getOrThrow<string>('FX_API_KEY');
    this.baseUrl = 'https://v6.exchangerate-api.com/v6';
  }

  // ─── GET RATE (main method called by trading service) ────────
  // This is the method other services call — they don't care where
  // the rate comes from, just that it's fresh and accurate
  async getRate(
    baseCurrency: SupportedCurrency,
    quoteCurrency: SupportedCurrency,
  ) {
    if (baseCurrency === quoteCurrency) {
      throw new InternalServerErrorException(
        'Base and quote currency cannot be the same',
      );
    }

    const cacheKey = `${baseCurrency}_${quoteCurrency}`;

    // 1. Check in-memory cache first (fastest)
    const cached = this.rateCache.get(cacheKey);
    if (cached && new Date() < cached.expiresAt) {
      this.logger.debug(`Rate ${cacheKey} served from memory cache`);
      const fxRateRecord = await this.fxRateRepo.findOne({
        where: { baseCurrency, quoteCurrency },
      });
      return { rate: cached.rate, fxRateRecord, fromCache: true };
    }

    // 2. Try to fetch fresh rate from external API
    try {
      const freshRate = await this.fetchPairFromApi(
        baseCurrency,
        quoteCurrency,
      );

      // Save/update in DB
      const fxRateRecord = await this.saveRateToDB(
        baseCurrency,
        quoteCurrency,
        freshRate,
      );

      // Save to in-memory cache
      this.setCache(cacheKey, freshRate);

      return { rate: freshRate, fxRateRecord, fromCache: false };
    } catch (error) {
      this.logger.warn(
        `FX API failed for ${cacheKey}: ${error.message}. Falling back to DB.`,
      );

      // 3. Fallback — use last known rate from DB
      const fallback = await this.fxRateRepo.findOne({
        where: { baseCurrency, quoteCurrency },
        order: { fetchedAt: 'DESC' },
      });

      if (!fallback) {
        throw new ServiceUnavailableException(
          `Exchange rate for ${baseCurrency}/${quoteCurrency} is currently unavailable. Please try again shortly.`,
        );
      }

      this.logger.warn(
        `Using stale rate for ${cacheKey} from ${fallback.fetchedAt.toISOString()}`,
      );

      return { rate: fallback.rate, fxRateRecord: fallback, fromCache: true };
    }
  }

  // ─── GET ALL RATES (for GET /fx/rates endpoint) ───────────────
  async getAllRates() {
    const rates = await this.fxRateRepo.find({
      order: { baseCurrency: 'ASC' },
    });

    if (!rates.length) {
      // No rates in DB yet — trigger a refresh
      await this.refreshAllRates();
      const freshRates = await this.fxRateRepo.find({
        order: { baseCurrency: 'ASC' },
      });
      return {
        message: 'Rates fetched successfully',
        data: this.formatRatesResponse(freshRates),
      };
    }

    return {
      message: 'Rates fetched successfully',
      data: this.formatRatesResponse(rates),
    };
  }

  // ─── CRON: refresh all rates every hour ───────────────────────
  @Cron(CronExpression.EVERY_HOUR)
  async refreshAllRates(): Promise<void> {
    this.logger.log('Starting scheduled FX rate refresh...');

    const results = await Promise.allSettled(
      SUPPORTED_PAIRS.map(async ({ base, quote }) => {
        try {
          const rate = await this.fetchPairFromApi(
            base as SupportedCurrency,
            quote as SupportedCurrency,
          );
          await this.saveRateToDB(
            base as SupportedCurrency,
            quote as SupportedCurrency,
            rate,
          );
          this.setCache(`${base}_${quote}`, rate);
          this.logger.debug(`Refreshed ${base}/${quote}: ${rate}`);
        } catch (err) {
          this.logger.error(
            `Failed to refresh ${base}/${quote}: ${err.message}`,
          );
          throw err;
        }
      }),
    );

    const failed = results.filter((r) => r.status === 'rejected').length;
    const succeeded = results.length - failed;

    this.logger.log(
      `FX rate refresh complete. ${succeeded} succeeded, ${failed} failed.`,
    );
  }

  // ─── FETCH PAIR FROM EXTERNAL API ────────────────────────────
  private async fetchPairFromApi(
    base: SupportedCurrency,
    quote: SupportedCurrency,
  ): Promise<number> {
    const url = `${this.baseUrl}/${this.apiKey}/pair/${base}/${quote}`;

    try {
      const response = await firstValueFrom(
        this.httpService.get(url).pipe(
          timeout(8000), // 8 second timeout
          catchError((err) => throwError(() => err)),
        ),
      );

      const data = response.data;

      if (data.result === 'error') {
        const message =
          FX_API_ERRORS[data['error-type']] ?? 'Unknown FX API error';
        throw new Error(`FX API error: ${message}`);
      }

      return data.conversion_rate as number;
    } catch (error) {
      // Re-throw with context
      throw new Error(
        `Failed to fetch ${base}/${quote} from FX API: ${error.message}`,
      );
    }
  }

  // ─── SAVE OR UPDATE RATE IN DB ────────────────────────────────
  private async saveRateToDB(
    baseCurrency: SupportedCurrency,
    quoteCurrency: SupportedCurrency,
    rate: number,
  ): Promise<FxRate> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + FX_CACHE_TTL_MS);

    // Upsert — update if exists, insert if not
    let fxRate = await this.fxRateRepo.findOne({
      where: { baseCurrency, quoteCurrency },
    });

    if (fxRate) {
      fxRate.rate = rate;
      fxRate.fetchedAt = now;
      fxRate.expiresAt = expiresAt;
      fxRate.source = 'exchangerate-api';
    } else {
      fxRate = this.fxRateRepo.create({
        baseCurrency,
        quoteCurrency,
        rate,
        source: 'exchangerate-api',
        fetchedAt: now,
        expiresAt,
      });
    }

    return this.fxRateRepo.save(fxRate);
  }

  // ─── IN-MEMORY CACHE HELPERS ──────────────────────────────────
  private setCache(key: string, rate: number): void {
    const now = new Date();
    this.rateCache.set(key, {
      rate,
      fetchedAt: now,
      expiresAt: new Date(now.getTime() + FX_CACHE_TTL_MS),
    });
  }

  private formatRatesResponse(rates: FxRate[]) {
    const now = new Date();
    return {
      rates: rates.map((r) => ({
        pair: `${r.baseCurrency}/${r.quoteCurrency}`,
        baseCurrency: r.baseCurrency,
        quoteCurrency: r.quoteCurrency,
        rate: r.rate,
        fetchedAt: r.fetchedAt,
        isStale: now > r.expiresAt,
      })),
      lastUpdated: rates.length ? rates[0].fetchedAt : null,
    };
  }
}
