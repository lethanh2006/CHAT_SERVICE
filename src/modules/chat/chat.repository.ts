import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';

import { Chat, type LatestMessage } from '../../schemas/chat.schema';

/** Toàn bộ truy vấn collection `chats`. */
@Injectable()
export class ChatRepository {
  constructor(@InjectModel(Chat.name) private readonly model: Model<Chat>) {}

  /** Id cuộc trò chuyện 1-1 giữa hai người, nếu đã có. */
  async findIdBetween(
    userId: string,
    otherUserId: string,
  ): Promise<Types.ObjectId | null> {
    const chat = await this.model
      .findOne({ users: { $all: [userId, otherUserId], $size: 2 } })
      .select('_id')
      .lean()
      .exec();
    return chat?._id ?? null;
  }

  async create(users: [string, string]): Promise<Types.ObjectId> {
    const chat = await this.model.create({ users });
    return chat._id;
  }

  /** Thành viên của cuộc trò chuyện, hoặc null nếu không tồn tại. */
  async findMembers(chatId: string): Promise<string[] | null> {
    const chat = await this.model
      .findById(chatId)
      .select('users')
      .lean()
      .exec();
    return chat ? chat.users : null;
  }

  async setLatestMessage(
    chatId: string,
    latestMessage: LatestMessage,
  ): Promise<void> {
    await this.model
      .updateOne({ _id: chatId }, { latestMessage, updatedAt: new Date() })
      .exec();
  }

  /** Các cuộc trò chuyện của một người, mới cập nhật nhất trước. */
  listForUser(userId: string) {
    return this.model
      .find({ users: userId })
      .sort({ updatedAt: -1 })
      .lean()
      .exec();
  }
}
