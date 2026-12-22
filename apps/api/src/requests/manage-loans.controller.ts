import { Controller, Get, Query } from '@nestjs/common';
import { StaffOnly } from '../common/access.js';
import { LoansService, type LoansQuery, loansQuery } from './loans.service.js';

@StaffOnly()
@Controller('api/manage/loans')
export class ManageLoansController {
  constructor(private readonly loans: LoansService) {}

  /** One book's history, or one reader's. */
  @Get()
  list(@Query({ schema: loansQuery }) query: LoansQuery) {
    return this.loans.list(query);
  }
}
