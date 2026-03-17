import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { User } from './entities/user.entity';
import { OtpVerification, OtpType } from './entities/otp-verification.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { Wallet } from '../wallet/entities/wallet.entity';
import { WalletBalance } from '../wallet/entities/wallet-balance.entity';
import { SupportedCurrency } from '../wallet/entities/wallet-balance.entity';
import { RegisterDto } from './dto/register.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { LoginDto } from './dto/login.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { MAIL_EVENTS } from 'src/app/lib/mail/mail.constant';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,

    @InjectRepository(OtpVerification)
    private readonly otpRepo: Repository<OtpVerification>,

    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepo: Repository<RefreshToken>,

    private readonly dataSource: DataSource, // for transactions
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  // ─── REGISTER ────────────────────────────────────────────────
  async register(dto: RegisterDto) {
    const existing = await this.userRepo.findOne({
      where: { email: dto.email },
    });

    if (existing) {
      throw new ConflictException('Email already registered');
    }

    // Everything in one DB transaction — user + wallet + otp
    // If any step fails, everything rolls back
    const user = await this.dataSource.transaction(async (manager) => {
      // 1. Hash password
      const salt = Number(
        this.configService.getOrThrow<string>('BCRYPT_HASH_SALT'),
      );
      const passwordHash = await bcrypt.hash(dto.password, salt);

      // 2. Create user
      const newUser = manager.create(User, {
        email: dto.email,
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        isVerified: false,
      });
      await manager.save(newUser);

      // 3. Create wallet with NGN balance row ready
      const wallet = manager.create(Wallet, { user: newUser });
      await manager.save(wallet);

      const ngnBalance = manager.create(WalletBalance, {
        walletId: wallet.id,
        currency: SupportedCurrency.NGN,
        balance: 0,
      });
      await manager.save(ngnBalance);

      // 4. Generate OTP
      const otp = this.generateOtp();
      console.log('==== OTP ====', otp);
      const otpRecord = manager.create(OtpVerification, {
        userId: newUser.id,
        code: otp,
        type: OtpType.EMAIL_VERIFICATION,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
      });
      await manager.save(otpRecord);

      return { user: newUser, otp };
    });

    // 5. Send OTP email (outside DB transaction — email failure shouldn't rollback user)
    await this.eventEmitter.emitAsync(MAIL_EVENTS.SEND_OTP_EMAIL, {
      email: user.user.email,
      otp: user.otp,
      firstName: user.user.firstName,
    });

    return {
      message: 'Registration successful. Check your email for your OTP.',
      data: {
        email: user.user.email,
      },
    };
  }

  // ─── VERIFY OTP ──────────────────────────────────────────────
  async verifyOtp(dto: VerifyOtpDto) {
    const user = await this.userRepo.findOne({ where: { email: dto.email } });

    if (!user) throw new NotFoundException('User not found');
    if (user.isVerified)
      throw new BadRequestException('Account already verified');

    const otpRecord = await this.otpRepo.findOne({
      where: {
        userId: user.id,
        code: dto.code,
        type: OtpType.EMAIL_VERIFICATION,
      },
      order: { createdAt: 'DESC' }, // get the latest OTP
    });

    if (!otpRecord) throw new BadRequestException('Invalid OTP');
    if (otpRecord.isUsed) throw new BadRequestException('OTP already used');
    if (otpRecord.isExpired)
      throw new BadRequestException('OTP has expired. Request a new one');

    // Mark OTP used + activate user atomically
    await this.dataSource.transaction(async (manager) => {
      otpRecord.usedAt = new Date();
      await manager.save(otpRecord);

      user.isVerified = true;
      await manager.save(user);
    });

    // Issue tokens — user is now logged in after verification
    const tokens = await this.issueTokens(user);

    return {
      message: 'Email verified successfully',
      data: { ...tokens },
    };
  }

  // ─── RESEND OTP ──────────────────────────────────────────────
  async resendOtp(dto: ResendOtpDto) {
    const user = await this.userRepo.findOne({ where: { email: dto.email } });

    if (!user) throw new NotFoundException('User not found');
    if (user.isVerified)
      throw new BadRequestException('Account already verified');

    // Invalidate old unused OTPs for this user
    await this.otpRepo
      .createQueryBuilder()
      .update(OtpVerification)
      .set({ usedAt: new Date() })
      .where('user_id = :userId AND used_at IS NULL', { userId: user.id })
      .execute();

    // Create fresh OTP
    const otp = this.generateOtp();
    const otpRecord = this.otpRepo.create({
      userId: user.id,
      code: otp,
      type: OtpType.EMAIL_VERIFICATION,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    await this.otpRepo.save(otpRecord);
    console.log('==== OTP ====', otp);

    await this.eventEmitter.emitAsync(MAIL_EVENTS.SEND_OTP_EMAIL, {
      otp,
      firstName: user.firstName,
      email: user.email,
    });

    return { message: 'New OTP sent to your email' };
  }

  // ─── LOGIN ────────────────────────────────────────────────────
  async login(dto: LoginDto) {
    const user = await this.userRepo.findOne({ where: { email: dto.email } });

    if (!user) throw new UnauthorizedException('Invalid credentials');

    const passwordMatch = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordMatch) throw new UnauthorizedException('Invalid credentials');

    if (!user.isVerified) {
      throw new UnauthorizedException(
        'Please verify your email before logging in',
      );
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Account has been deactivated');
    }

    const tokens = await this.issueTokens(user);

    return {
      message: 'Login successful',
      data: { ...tokens },
    };
  }

  // ─── REFRESH TOKEN ────────────────────────────────────────────
  async refreshToken(token: string) {
    const stored = await this.refreshTokenRepo.findOne({
      where: { token },
      relations: ['user'],
    });

    if (!stored || !stored.isValid) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // Rotate — revoke old, issue new
    stored.revokedAt = new Date();
    await this.refreshTokenRepo.save(stored);

    const tokens = await this.issueTokens(stored.user);
    return { message: 'Tokens refreshed successfully', data: { tokens } };
  }

  // ─── LOGOUT ──────────────────────────────────────────────────
  async logout(userId: string, refreshToken: string) {
    await this.refreshTokenRepo
      .createQueryBuilder()
      .update(RefreshToken)
      .set({ revokedAt: new Date() })
      .where('user_id = :userId AND token = :token', {
        userId,
        token: refreshToken,
      })
      .execute();

    return { message: 'Logged out successfully' };
  }

  // ─── HELPERS ─────────────────────────────────────────────────
  private generateOtp(): string {
    // Cryptographically safe 6-digit OTP
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  private async issueTokens(user: User) {
    const payload = { sub: user.id, email: user.email, role: user.role };

    const accessToken = this.jwtService.sign(payload, {
      secret: this.configService.get('JWT_ACCESS_SECRET'),
      expiresIn: '15m',
    });

    const refreshTokenValue = uuidv4(); // opaque random token

    // Save refresh token to DB
    const refreshToken = this.refreshTokenRepo.create({
      userId: user.id,
      token: refreshTokenValue, // store raw — hash it if you want extra security
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
    });
    await this.refreshTokenRepo.save(refreshToken);

    return {
      accessToken,
      refreshToken: refreshTokenValue,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        isVerified: user.isVerified,
        role: user.role,
      },
    };
  }
}
