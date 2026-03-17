// src/app/features/auth/entities/otp-verification.entity.ts

import { Column, Entity, Index, ManyToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from '../../../../common/entities/base.entity';
import { User } from './user.entity';

export const OtpType = {
  EMAIL_VERIFICATION: 'email_verification',
  PASSWORD_RESET: 'password_reset',
};

export type OtpType = (typeof OtpType)[keyof typeof OtpType];

@Entity('otp_verifications')
export class OtpVerification extends BaseEntity {
  @Column({ name: 'user_id' })
  @Index()
  userId: string;

  @Column({ length: 6 })
  @Index()
  code: string;

  @Column({ type: 'enum', enum: OtpType, default: OtpType.EMAIL_VERIFICATION })
  type: OtpType;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt: Date | null;

  // Relations
  @ManyToOne(() => User, (user) => user.otpVerifications, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'user_id' })
  user: User;

  // Helper — call this instead of comparing manually
  get isExpired(): boolean {
    return new Date() > this.expiresAt;
  }

  get isUsed(): boolean {
    return this.usedAt !== null;
  }
}
