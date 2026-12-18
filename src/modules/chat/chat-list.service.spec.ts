import { Types } from 'mongoose';

import { ChatListService } from './chat-list.service';
import type { ChatRepository } from './chat.repository';
import type { MessageRepository } from './message.repository';

const viewerId = '64a000000000000000000001';
const peerOneId = '64a000000000000000000002';
const peerTwoId = '64a000000000000000000003';
const chatOneId = new Types.ObjectId('64b000000000000000000001');
const chatTwoId = new Types.ObjectId('64b000000000000000000002');

function createService() {
  const chats = { listForUser: jest.fn() };
  const messages = { countUnseenByChat: jest.fn() };
  const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const service = new ChatListService(
    chats as unknown as ChatRepository,
    messages as unknown as MessageRepository,
    logger,
  );
  return { service, chats, messages, logger };
}

describe('ChatListService.getAllChats', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('chỉ trả cuộc trò chuyện (Gateway gắn hồ sơ) và đếm tin chưa đọc trong một truy vấn', async () => {
    const { service, chats, messages } = createService();
    chats.listForUser.mockResolvedValue([
      {
        _id: chatOneId,
        users: [viewerId, peerOneId],
        latestMessage: { text: 'hello' },
      },
      { _id: chatTwoId, users: [viewerId, peerTwoId], latestMessage: null },
    ]);
    messages.countUnseenByChat.mockResolvedValue(
      new Map([[String(chatOneId), 3]]),
    );

    const result = await service.getAllChats({ _id: viewerId }, 'request-1');

    expect(messages.countUnseenByChat).toHaveBeenCalledWith(
      [chatOneId, chatTwoId],
      viewerId,
    );
    expect(result.chats).toEqual([
      {
        chat: {
          _id: chatOneId,
          users: [viewerId, peerOneId],
          latestMessage: { text: 'hello' },
          unseenCount: 3,
        },
      },
      {
        chat: {
          _id: chatTwoId,
          users: [viewerId, peerTwoId],
          latestMessage: null,
          unseenCount: 0,
        },
      },
    ]);

    await service.getAllChats({ _id: viewerId }, 'request-cache-hit');
    expect(chats.listForUser).toHaveBeenCalledTimes(1);
  });

  it('gộp lượt đọc đang chạy, cache 5 giây rồi tải lại', async () => {
    const { service, chats, messages } = createService();
    let resolveChats!: (value: unknown[]) => void;
    chats.listForUser.mockReturnValue(
      new Promise((resolve) => {
        resolveChats = resolve;
      }),
    );
    messages.countUnseenByChat.mockResolvedValue(new Map());
    const user = { _id: viewerId, role: 'user' };
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);

    const first = service.getAllChats(user, 'request-first');
    const concurrent = service.getAllChats(user, 'request-concurrent');
    expect(chats.listForUser).toHaveBeenCalledTimes(1);
    resolveChats([
      {
        _id: chatOneId,
        users: [viewerId, peerOneId],
        latestMessage: { text: 'hello' },
      },
    ]);
    const [firstResult, concurrentResult] = await Promise.all([
      first,
      concurrent,
    ]);

    expect(firstResult).toEqual(concurrentResult);
    expect(messages.countUnseenByChat).toHaveBeenCalledTimes(1);

    await service.getAllChats(user, 'request-after-completion');
    expect(chats.listForUser).toHaveBeenCalledTimes(1);
    now.mockReturnValue(6_000);
    chats.listForUser.mockResolvedValue([]);
    await service.getAllChats(user, 'request-after-expiration');
    expect(chats.listForUser).toHaveBeenCalledTimes(2);
  });

  it('không đếm tin chưa đọc khi người dùng chưa có cuộc trò chuyện nào', async () => {
    const { service, chats, messages } = createService();
    chats.listForUser.mockResolvedValue([]);

    await expect(
      service.getAllChats({ _id: viewerId }, 'request-1'),
    ).resolves.toEqual({ chats: [] });
    expect(messages.countUnseenByChat).not.toHaveBeenCalled();
  });
});
