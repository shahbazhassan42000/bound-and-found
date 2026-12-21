import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/access.js';
import { LocationsService } from './locations.service.js';

@Controller('api/cities')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  /** Public: a visitor picks a city before they have an account. */
  @Public()
  @Get()
  list() {
    return this.locations.withBooks();
  }
}
