import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';

import { AppException } from '../../common/errors/app.exception';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { StructuredLoggerService } from '../../common/logging/structured-logger.service';
import type { MessageDocument } from '../../schemas/message.schema';
import { ChatImageService, type UploadedImage } from './chat-image.service';
import { ChatListService } from './chat-list.service';
import { ChatGateway } from './chat.gateway';
import { ChatRepository } from './chat.repository';
import type { CreateChatDto } from './dto/create-chat.dto';
import type { SendMessageDto } from './dto/send-message.dto';
import { MessageRepository } from './message.repository';

function assertChatId(chatId: string | undefined): asserts chatId is string {
  if (!chatId) throw new AppException('CHAT_ID_REQUIRED');
  if (!Types.ObjectId.isValid(chatId)) {
    throw new AppException('CHAT_ID_INVALID');
  }
}

export interface CreateChatResult {
  statusCode: 200 | 201;
  body: {
    message: string;
    chatId: Types.ObjectId;
  };
}

@Injectable()
export class ChatService {
  constructor(
    private readonly chats: ChatRepository,
    private readonly messages: MessageRepository,
    private readonly chatImageService: ChatImageService,
    private readonly chatGateway: ChatGateway,
    private readonly logger: StructuredLoggerService,
    private readonly chatListService: ChatListService,
  ) {}

  /** Người còn lại đã được Gateway kiểm tra tồn tại bên User trước khi gọi tới đây. */
  async createChat(
    dto: CreateChatDto,
    user: AuthenticatedUser,
  ): Promise<CreateChatResult> {
    const userId = user._id;
    const otherUserId = dto.otherUserId;

    if (!otherUserId) throw new AppException('CHAT_PARTNER_REQUIRED');
    if (otherUserId === userId) throw new AppException('CHAT_WITH_SELF');
    if (
      !Types.ObjectId.isValid(userId) ||
      !Types.ObjectId.isValid(otherUserId)
    ) {
      throw new AppException('USER_ID_INVALID');
    }

    const existingChatId = await this.chats.findIdBetween(userId, otherUserId);
    if (existingChatId) {
      return {
        statusCode: 200,
        body: {
          message: 'Cuộc trò chuyện đã tồn tại',
          chatId: existingChatId,
        },
      };
    }

    const chatId = await this.chats.create([userId, otherUserId]);
    this.chatListService.invalidate();
    return {
      statusCode: 201,
      body: {
        message: 'Tạo cuộc trò chuyện mới thành công',
        chatId,
      },
    };
  }

  async sendMessage(
    dto: SendMessageDto,
    imageFile: Express.Multer.File | undefined,
    user: AuthenticatedUser,
  ): Promise<{ message: MessageDocument; sender: string }> {
    const senderId = user._id;
    const { chatId, text } = dto;

    assertChatId(chatId);
    if (!text && !imageFile) throw new AppException('MESSAGE_EMPTY');

    const members = await this.membersOf(chatId, senderId);
    const otherUserId = members.find(
      (memberId) => memberId.toString() !== senderId,
    );
    if (!otherUserId) throw new AppException('CHAT_PARTNER_MISSING');

    let uploadedImage: UploadedImage | undefined;
    let savedMessage: MessageDocument | undefined;
    try {
      if (imageFile) {
        uploadedImage = await this.chatImageService.upload(imageFile.buffer);
      }

      savedMessage = await this.messages.create({
        chatId,
        sender: senderId,
        seen: false,
        ...(uploadedImage
          ? {
              image: uploadedImage,
              messageType: 'image',
              text: text || '',
            }
          : {
              text,
              messageType: 'text',
            }),
      });

      await this.chats.setLatestMessage(chatId, {
        text: uploadedImage ? 'Sent an image' : text,
        sender: senderId,
      });
      this.chatListService.invalidate();
    } catch (error: unknown) {
      await this.rollbackFailedMessage(savedMessage, uploadedImage);
      throw error;
    }

    this.chatGateway.emitNewMessage(
      otherUserId.toString(),
      savedMessage.toObject(),
    );
    return { message: savedMessage, sender: senderId };
  }

  /** Trả id người còn lại; Gateway thay bằng hồ sơ của họ. */
  async getMessages(
    chatId: string,
    user: AuthenticatedUser,
  ): Promise<{ messages: unknown[]; partnerId: string | undefined }> {
    const userId = user._id;
    assertChatId(chatId);

    const members = await this.membersOf(chatId, userId);
    const otherUserId = members.find((id) => id.toString() !== userId);
    const seenSenders = await this.messages.markSeen(chatId, userId);
    this.chatListService.invalidate();
    const messages = await this.messages.listByChat(chatId);
    for (const senderId of seenSenders) {
      this.chatGateway.emitMessagesSeen(senderId, chatId, userId);
    }

    return { messages, partnerId: otherUserId?.toString() };
  }

  /** Thành viên của cuộc trò chuyện; người gọi phải là một trong số đó. */
  private async membersOf(chatId: string, userId: string) {
    const members = await this.chats.findMembers(chatId);
    if (!members) throw new AppException('CHAT_NOT_FOUND');
    if (!members.some((memberId) => memberId.toString() === userId)) {
      throw new AppException('CHAT_NOT_MEMBER');
    }
    return members;
  }

  private async rollbackFailedMessage(
    savedMessage: MessageDocument | undefined,
    uploadedImage: UploadedImage | undefined,
  ): Promise<void> {
    const cleanup: Promise<unknown>[] = [];
    if (savedMessage) {
      cleanup.push(this.messages.deleteById(savedMessage._id));
    }
    if (uploadedImage) {
      cleanup.push(this.chatImageService.remove(uploadedImage.publicId));
    }
    const results = await Promise.allSettled(cleanup);
    const failures = results.filter((result) => result.status === 'rejected');
    if (failures.length) {
      this.logger.error('message_rollback_failed', {
        messageId: savedMessage?._id?.toString(),
        imagePublicId: uploadedImage?.publicId,
        failureCount: failures.length,
      });
    }
  }
}
