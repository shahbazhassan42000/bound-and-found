import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { idParam } from '../books/books.schema.js';
import { CurrentUser, Public, type SessionUser } from '../common/access.js';
import { AnswersService } from './answers.service.js';
import { ChatsService } from './chats.service.js';
import {
  type ChosenForm,
  chosenForm,
  type HelpedForm,
  helpedForm,
  type MessageForm,
  messageForm,
  type PresenceForm,
  presenceForm,
  type VoiceForm,
  voiceForm,
} from './help.schema.js';
import { Live, messagesIn, peopleIn } from './live.js';
import { VoiceUpload } from './voice-storage.js';

/** Common questions, and a reader's own chat with the bot and the librarians. */
@Controller('api/help')
export class HelpController {
  constructor(
    private readonly answers: AnswersService,
    private readonly chats: ChatsService,
    private readonly live: Live,
  ) {}

  /** Joining is something people ask about before they have. */
  @Public()
  @Get('questions')
  questions() {
    return this.answers.list();
  }

  @Get('chat/messages')
  messages(@CurrentUser() reader: SessionUser) {
    return this.live.rows(messagesIn({ readerId: reader.id }));
  }

  @Get('chat/people')
  people(@CurrentUser() reader: SessionUser) {
    return this.live.rows(peopleIn({ readerId: reader.id }));
  }

  @Post('chat/messages')
  @HttpCode(204)
  ask(
    @CurrentUser() reader: SessionUser,
    @Body({ schema: messageForm }) { text }: MessageForm,
  ) {
    return this.chats.ask(reader, text);
  }

  @Post('chat/voice')
  @HttpCode(204)
  @VoiceUpload()
  askAloud(
    @CurrentUser() reader: SessionUser,
    @Body({ schema: voiceForm }) { seconds }: VoiceForm,
    @UploadedFile() voice?: Express.Multer.File,
  ) {
    return this.chats.askAloud(reader, seconds, voice?.buffer);
  }

  @Post('chat/messages/:id/choose')
  @HttpCode(204)
  choose(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: chosenForm }) { faqId }: ChosenForm,
  ) {
    return this.chats.choose(reader, id, faqId);
  }

  @Post('chat/messages/:id/helped')
  @HttpCode(204)
  rate(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: helpedForm }) { helped }: HelpedForm,
  ) {
    return this.chats.rate(reader, id, helped);
  }

  @Put('chat/presence')
  present(
    @CurrentUser() reader: SessionUser,
    @Body({ schema: presenceForm }) form: PresenceForm,
  ) {
    return this.chats.present(reader, form);
  }

  @Get('voice/:id')
  async listen(
    @CurrentUser() person: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Res({ passthrough: true }) response: Response,
    @Headers('range') range?: string,
  ) {
    const asked = range && /^bytes=\d+-\d*$/.test(range) ? range : undefined;
    const sound = await this.chats.listen(person, id, asked);
    response.set({
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      ...(sound.range && { 'Content-Range': sound.range }),
    });
    if (sound.range) response.status(206);
    return new StreamableFile(sound.body, {
      type: sound.type,
      length: sound.size,
    });
  }
}
