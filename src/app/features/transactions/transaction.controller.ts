import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';

import { TransactionQueryDto } from './dto/transaction-query.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { VerifiedGuard } from '../../../common/guards/verified.guard';
import { TransactionsService } from './transaction.service';

@Controller('transactions')
@UseGuards(JwtAuthGuard, VerifiedGuard)
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Get()
  getTransactions(@Req() req, @Query() query: TransactionQueryDto) {
    return this.transactionsService.getTransactions(req.user.id, query);
  }

  @Get('summary')
  getSummary(@Req() req) {
    return this.transactionsService.getSummary(req.user.id);
  }

  @Get(':referenceOrId')
  getTransaction(@Req() req, @Param('referenceOrId') referenceOrId: string) {
    return this.transactionsService.getTransaction(req.user.id, referenceOrId);
  }
}
