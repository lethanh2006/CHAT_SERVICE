import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';

import {
  Message,
  type MessageDocument,
  type MessageImage,
} from '../../schemas/message.schema';

export interface NewMessage {
  chatId: string;
  sender: string;
  seen: false;
  messageType: 'text' | 'image';
  text?: string;
  image?: MessageImage;
}

/** Toàn bộ truy vấn collection `messages`. */
@Injectable()
export class MessageRepository {
  constructor(
    @InjectModel(Message.name) private readonly model: Model<Message>,
  ) {}

  create(data: NewMessage): Promise<MessageDocument> {
    return this.model.create(data);
  }

  async deleteById(id: Types.ObjectId): Promise<void> {
    await this.model.deleteOne({ _id: id }).exec();
  }

  /**
   * Đánh dấu đã đọc mọi tin chưa đọc của người khác trong cuộc trò chuyện và trả về
   * những người gửi bị ảnh hưởng. Không có tin nào chưa đọc thì không ghi gì.
   */
  async markSeen(chatId: string, viewerId: string): Promise<string[]> {
    const unseen = { chatId, sender: { $ne: viewerId }, seen: false };
    const senders = await this.model.distinct('sender', unseen).exec();
    if (senders.length > 0) {
      await this.model
        .updateMany(unseen, { seen: true, seenAt: new Date() })
        .exec();
    }
    return senders;
  }

  /** Toàn bộ tin của cuộc trò chuyện, cũ nhất trước. */
  listByChat(chatId: string) {
    return this.model.find({ chatId }).sort({ createdAt: 1 }).lean().exec();
  }

  /** Số tin chưa đọc (của người khác gửi) theo từng cuộc trò chuyện. */
  async countUnseenByChat(
    chatIds: Types.ObjectId[],
    viewerId: string,
  ): Promise<Map<string, number>> {
    const rows = await this.model
      .aggregate<{ _id: Types.ObjectId; count: number }>([
        {
          $match: {
            chatId: { $in: chatIds },
            sender: { $ne: viewerId },
            seen: false,
          },
        },
        { $group: { _id: '$chatId', count: { $sum: 1 } } },
      ])
      .exec();
    return new Map(rows.map((row) => [String(row._id), row.count]));
  }
}
