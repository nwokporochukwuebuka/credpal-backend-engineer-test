import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HttpModule } from '@nestjs/axios';
import { ScheduleModule } from '@nestjs/schedule';

import { FxController } from './fx.controller';
import { FxService } from './fx.service';
import { FxRate } from './entities/fx-rate.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([FxRate]),
    HttpModule.register({
      timeout: 8000,
      maxRedirects: 3,
    }),
    ScheduleModule.forRoot(),
  ],
  controllers: [FxController],
  providers: [FxService],
  exports: [FxService],
})
export class FxModule {}
