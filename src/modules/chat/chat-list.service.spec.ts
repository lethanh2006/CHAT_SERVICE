import { Types } from 'mongoose';

import type { UserClientService } from '../user-client/user-client.service';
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
  const userClient = { getUsers: jest.fn() };
  const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const service = new ChatListService(
    chats as unknown as ChatRepository,
    messages as unknown as MessageRepository,
    userClient as unknown as UserClientService,
    logger,
  );
  return { service, chats, messages, userClient, logger };
}

describe('ChatListService.getAllChats', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('tải hồ sơ người còn lại trong một lượt và đếm tin chưa đọc trong một truy vấn', async () => {
    const { service, chats, messages, userClient } = createService();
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
    userClient.getUsers.mockResolvedValue([
      { _id: peerOneId, username: 'one' },
      { _id: peerTwoId, username: 'two' },
    ]);

    const result = await service.getAllChats({ _id: viewerId }, 'request-1');

    expect(userClient.getUsers).toHaveBeenCalledTimes(1);
    expect(userClient.getUsers).toHaveBeenCalledWith(
      [peerOneId, peerTwoId],
      'request-1',
    );
    expect(messages.countUnseenByChat).toHaveBeenCalledWith(
      [chatOneId, chatTwoId],
      viewerId,
    );
    expect(result.chats).toEqual([
      {
        user: { user: { _id: peerOneId, username: 'one' } },
        chat: {
          _id: chatOneId,
          users: [viewerId, peerOneId],
          latestMessage: { text: 'hello' },
          unseenCount: 3,
        },
      },
      {
        user: { user: { _id: peerTwoId, username: 'two' } },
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
    expect(userClient.getUsers).toHaveBeenCalledTimes(1);
  });

  it('gộp lượt đọc đang chạy, cache 5 giây rồi tải lại', async () => {
    const { service, chats, messages, userClient } = createService();
    let resolveChats!: (value: unknown[]) => void;
    chats.listForUser.mockReturnValue(
      new Promise((resolve) => {
        resolveChats = resolve;
      }),
    );
    messages.countUnseenByChat.mockResolvedValue(new Map());
    userClient.getUsers.mockResolvedValue([
      { _id: peerOneId, username: 'peer' },
    ]);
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
    expect(userClient.getUsers).toHaveBeenCalledTimes(1);

    await service.getAllChats(user, 'request-after-completion');
    expect(chats.listForUser).toHaveBeenCalledTimes(1);
    now.mockReturnValue(6_000);
    chats.listForUser.mockResolvedValue([]);
    await service.getAllChats(user, 'request-after-expiration');
    expect(chats.listForUser).toHaveBeenCalledTimes(2);
  });

  it('trả hồ sơ tạm khi User Service không tìm được người còn lại', async () => {
    const { service, chats, messages, userClient, logger } = createService();
    chats.listForUser.mockResolvedValue([
      { _id: chatOneId, users: [viewerId, peerOneId], latestMessage: null },
    ]);
    messages.countUnseenByChat.mockResolvedValue(new Map());
    userClient.getUsers.mockRejectedValue(new Error('user service down'));

    const result = await service.getAllChats({ _id: viewerId }, 'request-1');

    expect(result.chats).toEqual([
      {
        user: { _id: peerOneId, name: 'Unknown User' },
        chat: {
          _id: chatOneId,
          users: [viewerId, peerOneId],
          latestMessage: null,
          unseenCount: 0,
        },
      },
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      'chat_user_lookup_failed',
      expect.objectContaining({ userId: peerOneId }),
    );
  });

  it('không hỏi User Service khi người dùng chưa có cuộc trò chuyện nào', async () => {
    const { service, chats, userClient, messages } = createService();
    chats.listForUser.mockResolvedValue([]);

    await expect(
      service.getAllChats({ _id: viewerId }, 'request-1'),
    ).resolves.toEqual({ chats: [] });
    expect(userClient.getUsers).not.toHaveBeenCalled();
    expect(messages.countUnseenByChat).not.toHaveBeenCalled();
  });
});
