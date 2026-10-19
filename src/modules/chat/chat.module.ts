import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';

import { ChatAuthGuard } from '../../common/guards/chat-auth.guard';
import { Chat, ChatSchema } from '../../schemas/chat.schema';
import { Message, MessageSchema } from '../../schemas/message.schema';
import { UserClientModule } from '../user-client/user-client.module';
import { ChatImageService } from './chat-image.service';
import { ChatListService } from './chat-list.service';
import { ChatController } from './chat.controller';
import { ChatGateway } from './chat.gateway';
import { ChatRepository } from './chat.repository';
import { ChatService } from './chat.service';
import { MessageRepository } from './message.repository';

@Module({
  imports: [
    JwtModule.register({}),
    MongooseModule.forFeature([
      { name: Chat.name, schema: ChatSchema },
      { name: Message.name, schema: MessageSchema },
    ]),
    UserClientModule,
  ],
  controllers: [ChatController],
  providers: [
    ChatAuthGuard,
    ChatGateway,
    ChatImageService,
    ChatListService,
    ChatRepository,
    MessageRepository,
    ChatService,
  ],
})
export class ChatModule {}
