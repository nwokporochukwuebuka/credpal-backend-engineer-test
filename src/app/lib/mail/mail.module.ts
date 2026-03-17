import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { EventEmitterModule } from '@nestjs/event-emitter';

@Global()
@Module({
  providers: [MailService],
  exports: [MailService],
  imports: [EventEmitterModule.forRoot()],
})
export class MailModule {}
