import { Module } from '@nestjs/common';
import { CoverSearch } from './cover-search.js';
import { CoversController } from './covers.controller.js';

@Module({ controllers: [CoversController], providers: [CoverSearch] })
export class CoversModule {}
