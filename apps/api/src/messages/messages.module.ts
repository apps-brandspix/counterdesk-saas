import { Module } from '@nestjs/common';
import { MessagesController } from './messages.controller.js';
import {
  ClickToChatMessagingProvider,
  MESSAGING_PROVIDER,
  MessagesService,
} from './messages.service.js';

@Module({
  controllers: [MessagesController],
  providers: [
    { provide: MESSAGING_PROVIDER, useClass: ClickToChatMessagingProvider },
    MessagesService,
  ],
  exports: [MessagesService],
})
export class MessagesModule {}
