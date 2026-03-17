import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler'; // rate limiting

// Feature modules
import { AuthModule } from './features/auth/auth.module';
import { WalletModule } from './features/wallet/wallet.module';
import { FxModule } from './features/fx/fx.module';
import { DatabaseModule } from 'src/app/lib/database/database.module';
import { TransactionsModule } from './features/transactions/transaction.module';

import { FxService } from './features/fx/fx.service';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { APP_FILTER } from '@nestjs/core';
import { AppException } from 'src/common/exception/app.exception';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    AuthModule,
    WalletModule,
    FxModule,
    TransactionsModule,
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 60,
      },
    ]),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useClass: AppException,
    },
  ],
})
export class AppModule implements OnModuleInit {
  constructor(private readonly fxService: FxService) {}

  async onModuleInit() {
    // Seed all FX rates when app boots
    await this.fxService.refreshAllRates();
  }
}
