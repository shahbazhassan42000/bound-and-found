import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  UploadedFile,
} from '@nestjs/common';
import { idParam } from '../books/books.schema.js';
import { CurrentUser, type SessionUser, StaffOnly } from '../common/access.js';
import { AnswersService } from './answers.service.js';
import { ChatsService } from './chats.service.js';
import {
  type FaqForm,
  faqForm,
  type MessageForm,
  messageForm,
  type PresenceForm,
  presenceForm,
  type VoiceForm,
  voiceForm,
} from './help.schema.js';
import {
  allChats,
  allWatchers,
  Live,
  messagesIn,
  peopleIn,
} from './live.js';
import { VoiceUpload } from './voice-storage.js';

/** Readers' questions at the desk, and what the bot knows. */
@StaffOnly()
@Controller('api/manage/help')
export class ManageHelpController {
  constructor(
    private readonly answers: AnswersService,
    private readonly chats: ChatsService,
    private readonly live: Live,
  ) {}

  @Get('chats')
  all(@CurrentUser() librarian: SessionUser) {
    return this.live.rows(allChats(librarian.id));
  }

  @Get('watchers')
  watchers(@CurrentUser() librarian: SessionUser) {
    return this.live.rows(allWatchers(librarian.id));
  }

  @Get('chats/:id/reader')
  reader(@Param('id', { schema: idParam }) id: number) {
    return this.chats.readerOf(id);
  }

  @Get('chats/:id/messages')
  messages(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) chatId: number,
  ) {
    return this.live.rows(messagesIn({ librarianId: librarian.id, chatId }));
  }

  @Get('chats/:id/people')
  people(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) chatId: number,
  ) {
    return this.live.rows(peopleIn({ librarianId: librarian.id, chatId }));
  }

  @Post('chats/:id/messages')
  @HttpCode(204)
  reply(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: messageForm }) { text }: MessageForm,
  ) {
    return this.chats.reply(librarian, id, text);
  }

  @Post('chats/:id/voice')
  @HttpCode(204)
  @VoiceUpload()
  replyAloud(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: voiceForm }) { seconds }: VoiceForm,
    @UploadedFile() voice?: Express.Multer.File,
  ) {
    return this.chats.replyAloud(librarian, id, seconds, voice?.buffer);
  }

  @Put('chats/:id/presence')
  present(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: presenceForm }) form: PresenceForm,
  ) {
    return this.chats.present(librarian, form, id);
  }

  @Post('chats/:id/settle')
  @HttpCode(204)
  settle(@Param('id', { schema: idParam }) id: number) {
    return this.chats.settle(id);
  }

  @Get('answers')
  known() {
    return this.answers.managed();
  }

  @Post('answers')
  @HttpCode(204)
  add(
    @CurrentUser() librarian: SessionUser,
    @Body({ schema: faqForm }) form: FaqForm,
  ) {
    return this.answers.add(librarian, form);
  }

  @Put('answers/:id')
  @HttpCode(204)
  change(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: faqForm }) form: FaqForm,
  ) {
    return this.answers.change(librarian, id, form);
  }

  @Delete('answers/:id')
  @HttpCode(204)
  remove(@Param('id', { schema: idParam }) id: number) {
    return this.answers.remove(id);
  }
}
