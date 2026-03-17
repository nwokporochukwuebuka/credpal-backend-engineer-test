import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';
import { Wallet } from './entities/wallet.entity';
import { WalletBalance } from './entities/wallet-balance.entity';
import { Transaction } from '../transactions/entities/transaction.entity';
import { FxModule } from '../fx/fx.module';
import { TradingService } from './trading.servcie';

@Module({
  imports: [
    TypeOrmModule.forFeature([Wallet, WalletBalance, Transaction]),
    FxModule,
  ],
  controllers: [WalletController],
  providers: [WalletService, TradingService],
  exports: [WalletService],
})
export class WalletModule {}
