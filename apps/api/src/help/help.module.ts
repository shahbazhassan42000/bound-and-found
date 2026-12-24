import { Module } from '@nestjs/common';
import { PicturesModule } from '../pictures/pictures.module.js';
import { AnswersService } from './answers.service.js';
import { ChatsService } from './chats.service.js';
import { HelpController } from './help.controller.js';
import { Live } from './live.js';
import { ManageHelpController } from './manage-help.controller.js';
import { VoiceStorage } from './voice-storage.js';

@Module({
  imports: [PicturesModule],
  controllers: [HelpController, ManageHelpController],
  providers: [AnswersService, ChatsService, Live, VoiceStorage],
})
export class HelpModule {}
