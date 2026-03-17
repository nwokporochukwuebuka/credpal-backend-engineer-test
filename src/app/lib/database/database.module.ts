import { Module } from '@nestjs/common';
import { DatabaseService } from './database.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { User } from 'src/app/features/auth/entities/user.entity';
import { OtpVerification } from 'src/app/features/auth/entities/otp-verification.entity';
import { Wallet } from 'src/app/features/wallet/entities/wallet.entity';
import { WalletBalance } from 'src/app/features/wallet/entities/wallet-balance.entity';
import { FxRate } from 'src/app/features/fx/entities/fx-rate.entity';
import { Transaction } from 'src/app/features/transactions/entities/transaction.entity';
import { RefreshToken } from 'src/app/features/auth/entities/refresh-token.entity';

@Module({
  providers: [DatabaseService],
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.getOrThrow('POSTGRES_HOST'),
        port: configService.getOrThrow<number>('POSTGRES_PORT'),
        database: configService.getOrThrow('POSTGRES_DB'),
        username: configService.getOrThrow('POSTGRES_USER'),
        password: configService.getOrThrow('POSTGRES_PASSWORD'),
        autoLoadEntities: true,
        entities: [
          User,
          OtpVerification,
          Wallet,
          WalletBalance,
          FxRate,
          Transaction,
          RefreshToken,
        ],
        synchronize: configService.get('NODE_ENV') !== 'production', // auto-creates tables in dev
        logging: configService.get('NODE_ENV') === 'development',
      }),
      inject: [ConfigService],
    }),
  ],
})
export class DatabaseModule {}
