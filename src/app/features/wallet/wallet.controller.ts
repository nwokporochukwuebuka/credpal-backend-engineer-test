// src/app/features/wallet/wallet.controller.ts — updated

import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { WalletService } from './wallet.service';
import { FundWalletDto } from './dto/fund-wallet.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { VerifiedGuard } from '../../../common/guards/verified.guard';
import { TradingService } from './trading.servcie';
import { ConvertDto } from '../fx/dto/convert.dto';
import { TradeDto } from '../fx/dto/trade.dto';

@Controller('wallet')
@UseGuards(JwtAuthGuard, VerifiedGuard)
export class WalletController {
  constructor(
    private readonly walletService: WalletService,
    private readonly tradingService: TradingService,
  ) {}

  @Get()
  getWallet(@Req() req) {
    return this.walletService.getWallet(req.user.id);
  }

  @Post('fund')
  @HttpCode(200)
  fundWallet(@Req() req, @Body() dto: FundWalletDto) {
    return this.walletService.fundWallet(req.user.id, dto);
  }

  @Post('convert')
  @HttpCode(200)
  convert(@Req() req, @Body() dto: ConvertDto) {
    return this.tradingService.convert(req.user.id, dto);
  }

  @Post('trade')
  @HttpCode(200)
  trade(@Req() req, @Body() dto: TradeDto) {
    return this.tradingService.trade(req.user.id, dto);
  }
}
