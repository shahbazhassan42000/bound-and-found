import { Module } from '@nestjs/common';
import { LibrariansController } from './librarians.controller.js';
import { LibrariansService } from './librarians.service.js';

@Module({
  controllers: [LibrariansController],
  providers: [LibrariansService],
})
export class LibrariansModule {}
