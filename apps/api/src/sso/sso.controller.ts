import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AdminOnly } from '../common/access.js';
import { type ProviderForm, providerForm, SsoService } from './sso.service.js';

/** Organisations whose people can sign in with SAML. */
@AdminOnly()
@Controller('api/manage/sso')
export class SsoController {
  constructor(private readonly sso: SsoService) {}

  @Get()
  setup() {
    return this.sso.setup();
  }

  @Post()
  add(
    @Req() request: Request,
    @Body({ schema: providerForm }) form: ProviderForm,
  ) {
    return this.sso.add(request, form);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string) {
    await this.sso.remove(id);
  }
}
