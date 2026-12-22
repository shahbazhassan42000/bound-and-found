import { Controller, Get, Query } from '@nestjs/common';
import { StaffOnly } from '../common/access.js';
import {
  ReadersService,
  type ReadersQuery,
  readersQuery,
} from './readers.service.js';

@StaffOnly()
@Controller('api/manage/readers')
export class ReadersController {
  constructor(private readonly readers: ReadersService) {}

  @Get()
  list(@Query({ schema: readersQuery }) query: ReadersQuery) {
    return this.readers.list(query);
  }
}
