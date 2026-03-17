import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import * as nodemailer from 'nodemailer';
import { MAIL_EVENTS } from './mail.constant';

@Injectable()
export class MailService {
  private transport: nodemailer.Transporter;

  constructor(private readonly configService: ConfigService) {
    this.transport = nodemailer.createTransport({
      host: this.configService.get('MAIL_HOST'),
      port: this.configService.get<number>('MAIL_PORT'),
      secure: false,
      pool: true,
      auth: {
        user: this.configService.get<string>('MAIL_USERNAME'),
        pass: this.configService.get<string>('MAIL_PASSWORD'),
      },
    });

    if (this.configService.get('env') !== 'test') {
      this.transport
        .verify()
        .then(() => console.log('Connected to email server'))
        .catch(() =>
          console.warn(
            'Unable to connect to email server. Make sure you have configured the SMTP options in .env',
          ),
        );
    }
  }

  /**
   * Send an email
   * @param {string} to
   * @param {string} subject
   * @param {string} text
   * @returns {Promise}
   */
  async sendEmail(options: {
    to: string;
    subject: string;
    text?: string;
    html?: string;
    attachments?: any[];
    from?: string;
  }): Promise<void> {
    const msg = {
      from: options.from || this.configService.get('MAIL_FROM'),
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
      attachments: options.attachments,
    };
    await this.transport.sendMail(msg);
    console.log('Email Sent');
    return;
  }

  @OnEvent(MAIL_EVENTS.SEND_OTP_EMAIL, { async: true })
  async sendOtpEmail(payload: {
    email: string;
    otp: string;
    firstName: string;
  }) {
    const { email, firstName, otp } = payload;
    const subject = `Verify your email address`;

    const body = `Hi ${firstName},

Welcome! To complete your registration, please verify your email address using the One-Time Password (OTP) below:

${otp}

This code will expire in 10 minutes.

If you did not create an account, you can safely ignore this email.

Thanks,
The Team`;

    await this.sendEmail({ to: email, subject, text: body });
    return;
  }
}
