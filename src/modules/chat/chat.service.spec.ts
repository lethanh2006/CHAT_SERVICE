import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Types } from 'mongoose';

import type { UserClientService } from '../user-client/user-client.service';
import type { ChatImageService } from './chat-image.service';
import { ChatListService } from './chat-list.service';
import type { ChatGateway } from './chat.gateway';
import type { ChatRepository } from './chat.repository';
import { ChatService } from './chat.service';
import type { MessageRepository } from './message.repository';

const viewerId = '64a000000000000000000001';
const peerId = '64a000000000000000000002';
const strangerId = '64a000000000000000000003';
const chatId = new Types.ObjectId('64b000000000000000000001');
const user = { _id: viewerId, role: 'user' };

function createService() {
  const chats = {
    findIdBetween: jest.fn(),
    create: jest.fn(),
    findMembers: jest.fn(),
    setLatestMessage: jest.fn().mockResolvedValue(undefined),
    listForUser: jest.fn().mockResolvedValue([]),
  };
  const messages = {
    create: jest.fn(),
    deleteById: jest.fn().mockResolvedValue(undefined),
    markSeen: jest.fn().mockResolvedValue([]),
    listByChat: jest.fn().mockResolvedValue([]),
    countUnseenByChat: jest.fn().mockResolvedValue(new Map()),
  };
  const userClient = {
    getUser: jest.fn().mockResolvedValue({ user: { _id: peerId } }),
    getUsers: jest.fn().mockResolvedValue([]),
  };
  const images = {
    upload: jest.fn(),
    remove: jest.fn().mockResolvedValue(undefined),
  };
  const gateway = { emitNewMessage: jest.fn(), emitMessagesSeen: jest.fn() };
  const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const lists = new ChatListService(
    chats as unknown as ChatRepository,
    messages as unknown as MessageRepository,
    userClient as unknown as UserClientService,
    logger,
  );
  const service = new ChatService(
    chats as unknown as ChatRepository,
    messages as unknown as MessageRepository,
    userClient as unknown as UserClientService,
    images as unknown as ChatImageService,
    gateway as unknown as ChatGateway,
    logger,
    lists,
  );
  return {
    service,
    lists,
    chats,
    messages,
    userClient,
    images,
    gateway,
    logger,
  };
}

describe('ChatService.createChat', () => {
  it('tạo cuộc trò chuyện mới và làm mới danh sách đã cache', async () => {
    const { service, lists, chats } = createService();
    chats.findIdBetween.mockResolvedValue(null);
    chats.create.mockResolvedValue(chatId);
    const invalidate = jest.spyOn(lists, 'invalidate');

    await expect(
      service.createChat({ otherUserId: peerId }, user),
    ).resolves.toEqual({
      statusCode: 201,
      body: { message: 'Tạo cuộc trò chuyện mới thành công', chatId },
    });

    expect(chats.create).toHaveBeenCalledWith([viewerId, peerId]);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('trả lại cuộc trò chuyện đã có mà không tạo thêm', async () => {
    const { service, chats } = createService();
    chats.findIdBetween.mockResolvedValue(chatId);

    await expect(
      service.createChat({ otherUserId: peerId }, user),
    ).resolves.toMatchObject({ statusCode: 200, body: { chatId } });
    expect(chats.create).not.toHaveBeenCalled();
  });

  it('danh sách được đọc lại sau khi tạo cuộc trò chuyện mới', async () => {
    const { service, lists, chats } = createService();
    chats.findIdBetween.mockResolvedValue(null);
    chats.create.mockResolvedValue(chatId);

    await lists.getAllChats(user);
    await service.createChat({ otherUserId: peerId }, user);
    await lists.getAllChats(user);

    expect(chats.listForUser).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['thiếu otherUserId', ''],
    ['tạo với chính mình', viewerId],
    ['id không hợp lệ', 'khong-phai-id'],
  ])('từ chối khi %s', async (_label, otherUserId) => {
    const { service, chats } = createService();

    await expect(
      service.createChat({ otherUserId }, user),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(chats.findIdBetween).not.toHaveBeenCalled();
  });

  it('báo không tìm thấy khi User Service không biết người kia', async () => {
    const { service, userClient, chats } = createService();
    userClient.getUser.mockRejectedValue(new NotFoundException());

    await expect(
      service.createChat({ otherUserId: peerId }, user),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(chats.create).not.toHaveBeenCalled();
  });
});

describe('ChatService.sendMessage', () => {
  const savedMessage = {
    _id: new Types.ObjectId('64c000000000000000000001'),
    toObject: () => ({ text: 'xin chào' }),
  };
  const dto = { chatId: chatId.toString(), text: 'xin chào' };

  it.each([
    ['không có người gửi', dto, { _id: '' }, UnauthorizedException],
    ['thiếu chatId', { text: 'x' }, user, BadRequestException],
    ['chatId sai', { chatId: 'sai', text: 'x' }, user, BadRequestException],
    [
      'không có nội dung',
      { chatId: chatId.toString() },
      user,
      BadRequestException,
    ],
  ])('từ chối khi %s', async (_label, body, sender, error) => {
    const { service, chats } = createService();

    await expect(
      service.sendMessage(body as never, undefined, sender),
    ).rejects.toBeInstanceOf(error);
    expect(chats.findMembers).not.toHaveBeenCalled();
  });

  it('báo 404 khi cuộc trò chuyện không còn và 403 khi không phải thành viên', async () => {
    const { service, chats } = createService();

    chats.findMembers.mockResolvedValue(null);
    await expect(
      service.sendMessage(dto, undefined, user),
    ).rejects.toBeInstanceOf(NotFoundException);

    chats.findMembers.mockResolvedValue([peerId, strangerId]);
    await expect(
      service.sendMessage(dto, undefined, user),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lưu tin nhắn, cập nhật tin cuối, làm mới danh sách và báo cho người nhận', async () => {
    const { service, lists, chats, messages, gateway } = createService();
    chats.findMembers.mockResolvedValue([viewerId, peerId]);
    messages.create.mockResolvedValue(savedMessage);
    const invalidate = jest.spyOn(lists, 'invalidate');

    const result = await service.sendMessage(dto, undefined, user);

    expect(messages.create).toHaveBeenCalledWith({
      chatId: chatId.toString(),
      sender: viewerId,
      seen: false,
      text: 'xin chào',
      messageType: 'text',
    });
    expect(chats.setLatestMessage).toHaveBeenCalledWith(chatId.toString(), {
      text: 'xin chào',
      sender: viewerId,
    });
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(gateway.emitNewMessage).toHaveBeenCalledWith(peerId, {
      text: 'xin chào',
    });
    expect(result).toEqual({ message: savedMessage, sender: viewerId });
  });

  it('gửi ảnh: tải lên trước, tin cuối là "Sent an image"', async () => {
    const { service, chats, messages, images } = createService();
    chats.findMembers.mockResolvedValue([viewerId, peerId]);
    images.upload.mockResolvedValue({ url: 'https://img', publicId: 'p1' });
    messages.create.mockResolvedValue(savedMessage);

    await service.sendMessage(
      { chatId: chatId.toString() },
      { buffer: Buffer.from('x') } as Express.Multer.File,
      user,
    );

    expect(messages.create).toHaveBeenCalledWith(
      expect.objectContaining({
        messageType: 'image',
        text: '',
        image: { url: 'https://img', publicId: 'p1' },
      }),
    );
    expect(chats.setLatestMessage).toHaveBeenCalledWith(
      chatId.toString(),
      expect.objectContaining({ text: 'Sent an image' }),
    );
  });

  it('xoá tin và ảnh đã tải lên nếu bước sau thất bại', async () => {
    const { service, chats, messages, images, gateway } = createService();
    chats.findMembers.mockResolvedValue([viewerId, peerId]);
    images.upload.mockResolvedValue({ url: 'https://img', publicId: 'p1' });
    messages.create.mockResolvedValue(savedMessage);
    chats.setLatestMessage.mockRejectedValue(new Error('mongo down'));

    await expect(
      service.sendMessage(
        { chatId: chatId.toString() },
        { buffer: Buffer.from('x') } as Express.Multer.File,
        user,
      ),
    ).rejects.toThrow('mongo down');

    expect(messages.deleteById).toHaveBeenCalledWith(savedMessage._id);
    expect(images.remove).toHaveBeenCalledWith('p1');
    expect(gateway.emitNewMessage).not.toHaveBeenCalled();
  });
});

describe('ChatService.getMessages', () => {
  it('đánh dấu đã đọc, báo cho người gửi và trả tin kèm hồ sơ người còn lại', async () => {
    const { service, lists, chats, messages, userClient, gateway } =
      createService();
    chats.findMembers.mockResolvedValue([viewerId, peerId]);
    messages.markSeen.mockResolvedValue([peerId]);
    messages.listByChat.mockResolvedValue([{ text: 'a' }, { text: 'b' }]);
    const invalidate = jest.spyOn(lists, 'invalidate');

    const result = await service.getMessages(chatId.toString(), user, 'req-1');

    expect(messages.markSeen).toHaveBeenCalledWith(chatId.toString(), viewerId);
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(gateway.emitMessagesSeen).toHaveBeenCalledWith(
      peerId,
      chatId.toString(),
      viewerId,
    );
    expect(userClient.getUser).toHaveBeenCalledWith(peerId, 'req-1');
    expect(result).toEqual({
      messages: [{ text: 'a' }, { text: 'b' }],
      user: { user: { _id: peerId } },
    });
  });

  it('không báo ai khi không có tin chưa đọc', async () => {
    const { service, chats, gateway } = createService();
    chats.findMembers.mockResolvedValue([viewerId, peerId]);

    await service.getMessages(chatId.toString(), user);

    expect(gateway.emitMessagesSeen).not.toHaveBeenCalled();
  });

  it('vẫn trả tin với hồ sơ tạm khi User Service lỗi', async () => {
    const { service, chats, messages, userClient, logger } = createService();
    chats.findMembers.mockResolvedValue([viewerId, peerId]);
    messages.listByChat.mockResolvedValue([{ text: 'a' }]);
    userClient.getUser.mockRejectedValue(new Error('user service down'));

    await expect(service.getMessages(chatId.toString(), user)).resolves.toEqual(
      {
        messages: [{ text: 'a' }],
        user: { _id: peerId, name: 'unknown User' },
      },
    );
    expect(logger.warn).toHaveBeenCalledWith(
      'conversation_user_lookup_failed',
      expect.objectContaining({ userId: peerId }),
    );
  });

  it.each([
    ['không đăng nhập', chatId.toString(), { _id: '' }, UnauthorizedException],
    ['thiếu chatId', '', user, BadRequestException],
    ['chatId sai', 'sai', user, BadRequestException],
  ])('từ chối khi %s', async (_label, id, who, error) => {
    const { service } = createService();

    await expect(service.getMessages(id, who)).rejects.toBeInstanceOf(error);
  });

  it('báo 404 khi không còn cuộc trò chuyện và 403 khi không phải thành viên', async () => {
    const { service, chats, messages } = createService();

    chats.findMembers.mockResolvedValue(null);
    await expect(
      service.getMessages(chatId.toString(), user),
    ).rejects.toBeInstanceOf(NotFoundException);

    chats.findMembers.mockResolvedValue([peerId, strangerId]);
    await expect(
      service.getMessages(chatId.toString(), user),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(messages.markSeen).not.toHaveBeenCalled();
  });
});
