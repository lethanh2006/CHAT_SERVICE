import { performance } from 'node:perf_hooks';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { StructuredLoggerService } from '../../common/logging/structured-logger.service';
import { ReadCache } from '../../common/utils/read-cache';
import { UserClientService } from '../user-client/user-client.service';
import { logUserLookupFailure } from '../user-client/user-lookup-log';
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
    private readonly userClient: UserClientService,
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
      this.logChatListPerformance(requestId, 0, findMs, 0, 0, started);
      return { chats: [] };
    }

    const otherUserIds = [
      ...new Set(
        chats
          .map((chat) =>
            chat.users.find((id) => id.toString() !== userId.toString()),
          )
          .filter((id): id is string => typeof id === 'string'),
      ),
    ];
    const [unseenResult, userResult] = await Promise.all([
      this.timeStage(() =>
        this.messages.countUnseenByChat(
          chats.map((chat) => chat._id),
          userId,
        ),
      ),
      this.timeStage(() =>
        this.userClient
          .getUsers(otherUserIds, requestId)
          .catch((error: unknown) => {
            return { error };
          }),
      ),
    ]);
    const unseenCountByChatId = unseenResult.value;
    const directoryUsers = userResult.value;

    const lookupError = Array.isArray(directoryUsers)
      ? undefined
      : directoryUsers.error;
    const usersById = new Map<string, Record<string, unknown>>();
    if (Array.isArray(directoryUsers)) {
      for (const value of directoryUsers) {
        if (typeof value === 'object' && value !== null && '_id' in value) {
          const directoryUser = value as Record<string, unknown>;
          usersById.set(String(directoryUser._id), directoryUser);
        }
      }
    }

    const chatWithUserData = chats.map((chat) => {
      const otherUserId = chat.users.find(
        (id) => id.toString() !== userId.toString(),
      );
      const otherUserKey = String(otherUserId);
      const directoryUser = usersById.get(otherUserKey);
      let user: unknown;
      if (directoryUser) {
        // Giữ nguyên dạng response cũ { user: { user: ... } }.
        user = { user: directoryUser };
      } else {
        logUserLookupFailure(
          this.logger,
          'chat_user_lookup_failed',
          otherUserKey,
          lookupError ?? new NotFoundException('Không tìm thấy người dùng'),
          requestId,
        );
        user = { _id: otherUserId, name: 'Unknown User' };
      }

      return {
        user,
        chat: {
          ...chat,
          latestMessage: chat.latestMessage || null,
          unseenCount: unseenCountByChatId.get(String(chat._id)) ?? 0,
        },
      };
    });

    this.logChatListPerformance(
      requestId,
      chats.length,
      findMs,
      unseenResult.durationMs,
      userResult.durationMs,
      started,
    );
    return { chats: chatWithUserData };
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
    userBatchMs: number,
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
      user_batch_ms: Math.round(userBatchMs * 100) / 100,
      total_ms: Math.round(totalMs * 100) / 100,
    });
  }
}
