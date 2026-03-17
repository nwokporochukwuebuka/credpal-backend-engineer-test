import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from '../../../common/guards/jwt.strategy';
import { User } from './entities/user.entity';
import { OtpVerification } from './entities/otp-verification.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { Wallet } from '../wallet/entities/wallet.entity';
import { WalletBalance } from '../wallet/entities/wallet-balance.entity';
import { MailModule } from 'src/app/lib/mail/mail.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      OtpVerification,
      RefreshToken,
      Wallet,
      WalletBalance,
    ]),
    PassportModule,
    JwtModule.register({}), // secrets passed per-call in service
    MailModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService],
})
export class AuthModule {}
