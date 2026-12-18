import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Types } from 'mongoose';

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
    const userId = user?._id;
    const otherUserId = dto.otherUserId;

    if (!otherUserId) {
      throw new BadRequestException({
        message: 'Cần cung cấp otherUserId ',
      });
    }
    if (otherUserId.toString() === userId?.toString()) {
      throw new BadRequestException({
        message: 'Không thể tạo cuộc trò chuyện với chính mình',
      });
    }
    if (
      !Types.ObjectId.isValid(userId) ||
      !Types.ObjectId.isValid(otherUserId)
    ) {
      throw new BadRequestException({
        message: 'ID người dùng không hợp lệ',
      });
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
    const senderId = user?._id;
    const { chatId, text } = dto;

    if (!senderId) {
      throw new UnauthorizedException({ message: 'Không có quyền truy cập' });
    }
    if (!chatId) {
      throw new BadRequestException({
        message: 'Cần cung cấp chatId (ID cuộc trò chuyện)',
      });
    }
    if (!Types.ObjectId.isValid(chatId)) {
      throw new BadRequestException({ message: 'chatId không hợp lệ' });
    }
    if (!text && !imageFile) {
      throw new BadRequestException({
        message: 'Cần có văn bản hoặc hình ảnh để gửi tin nhắn',
      });
    }

    const members = await this.chats.findMembers(chatId);
    if (!members) {
      throw new NotFoundException({
        message: 'Không tìm thấy cuộc trò chuyện',
      });
    }
    const isUserInChat = members.some(
      (memberId) => memberId.toString() === senderId.toString(),
    );
    if (!isUserInChat) {
      throw new ForbiddenException({
        message: 'Bạn không tham gia vào cuộc trò chuyện này',
      });
    }
    const otherUserId = members.find(
      (memberId) => memberId.toString() !== senderId.toString(),
    );
    if (!otherUserId) {
      throw new UnauthorizedException({
        message: 'Không tìm thấy người dùng khác',
      });
    }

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
    const userId = user?._id;
    if (!userId) {
      throw new UnauthorizedException({ message: 'Không có quyền truy cập' });
    }
    if (!chatId) {
      throw new BadRequestException({
        message: 'Cần cung cấp chatId (ID cuộc trò chuyện)',
      });
    }
    if (!Types.ObjectId.isValid(chatId)) {
      throw new BadRequestException({ message: 'chatId không hợp lệ' });
    }

    const members = await this.chats.findMembers(chatId);
    if (!members) {
      throw new NotFoundException({
        message: 'Không tìm thấy cuộc trò chuyện',
      });
    }
    const isUserInChat = members.some(
      (memberId) => memberId.toString() === userId.toString(),
    );
    if (!isUserInChat) {
      throw new ForbiddenException({
        message: 'Bạn không tham gia vào cuộc trò chuyện này',
      });
    }

    const otherUserId = members.find(
      (id) => id.toString() !== userId.toString(),
    );
    const seenSenders = await this.messages.markSeen(chatId, userId);
    this.chatListService.invalidate();
    const messages = await this.messages.listByChat(chatId);
    for (const senderId of seenSenders) {
      this.chatGateway.emitMessagesSeen(senderId, chatId, userId);
    }

    return { messages, partnerId: otherUserId?.toString() };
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
