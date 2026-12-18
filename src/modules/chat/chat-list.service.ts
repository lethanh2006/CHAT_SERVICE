import { performance } from 'node:perf_hooks';
import { BadRequestException, Injectable } from '@nestjs/common';

import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { StructuredLoggerService } from '../../common/logging/structured-logger.service';
import { ReadCache } from '../../common/utils/read-cache';
import { ChatRepository } from './chat.repository';
import { MessageRepository } from './message.repository';

const LIST_CACHE_TTL_MS = 5_000;

@Injectable()
export class ChatListService {
  private readonly lists = new ReadCache<{ chats: unknown[] }>(
    LIST_CACHE_TTL_MS,
  );

  constructor(
    private readonly chats: ChatRepository,
    private readonly messages: MessageRepository,
    private readonly logger: StructuredLoggerService,
  ) {}

  invalidate(): void {
    this.lists.invalidate();
  }

  async getAllChats(
    user: AuthenticatedUser,
    requestId?: string,
  ): Promise<{ chats: unknown[] }> {
    const userId = user?._id;
    if (!userId) {
      throw new BadRequestException({
        message: 'Cần cung cấp ID người dùng',
      });
    }

    const key = userId.toString();
    const generation = this.lists.generation;
    return this.lists.read(`${generation}:${key}`, generation, () =>
      this.loadAllChats(key, requestId),
    );
  }

  private async loadAllChats(
    userId: string,
    requestId?: string,
  ): Promise<{ chats: unknown[] }> {
    const started = performance.now();
    const findStarted = performance.now();
    const chats = await this.chats.listForUser(userId);
    const findMs = performance.now() - findStarted;
    if (chats.length === 0) {
      this.logChatListPerformance(requestId, 0, findMs, 0, started);
      return { chats: [] };
    }

    const unseenResult = await this.timeStage(() =>
      this.messages.countUnseenByChat(
        chats.map((chat) => chat._id),
        userId,
      ),
    );
    const unseenCountByChatId = unseenResult.value;

    // Chỉ trả cuộc trò chuyện; Gateway gắn hồ sơ người còn lại (lấy từ `chat.users`).
    const chatsWithUnseen = chats.map((chat) => ({
      chat: {
        ...chat,
        latestMessage: chat.latestMessage || null,
        unseenCount: unseenCountByChatId.get(String(chat._id)) ?? 0,
      },
    }));

    this.logChatListPerformance(
      requestId,
      chats.length,
      findMs,
      unseenResult.durationMs,
      started,
    );
    return { chats: chatsWithUnseen };
  }

  private async timeStage<T>(
    operation: () => Promise<T>,
  ): Promise<{ value: T; durationMs: number }> {
    const started = performance.now();
    const value = await operation();
    return { value, durationMs: performance.now() - started };
  }

  private logChatListPerformance(
    requestId: string | undefined,
    chatCount: number,
    findMs: number,
    unseenAggregateMs: number,
    started: number,
  ): void {
    const totalMs = performance.now() - started;
    const logMinMs = Number(process.env.CHAT_LIST_PERF_LOG_MIN_MS || 0);
    if (logMinMs <= 0 || totalMs < logMinMs) return;
    this.logger.info('chat_list.perf', {
      request_id: requestId,
      chat_count: chatCount,
      find_ms: Math.round(findMs * 100) / 100,
      unseen_aggregate_ms: Math.round(unseenAggregateMs * 100) / 100,
      total_ms: Math.round(totalMs * 100) / 100,
    });
  }
}
