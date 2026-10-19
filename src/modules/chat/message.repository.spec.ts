import { type Model, Types } from 'mongoose';

import type { Message } from '../../schemas/message.schema';
import { MessageRepository } from './message.repository';

const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });

function createRepository() {
  const model = {
    distinct: jest.fn(),
    updateMany: jest.fn().mockReturnValue(exec({})),
    aggregate: jest.fn(),
  };
  return {
    repository: new MessageRepository(model as unknown as Model<Message>),
    model,
  };
}

describe('MessageRepository', () => {
  describe('markSeen', () => {
    it('đánh dấu đã đọc tin của người khác và trả về những người gửi', async () => {
      const { repository, model } = createRepository();
      model.distinct.mockReturnValue(exec(['peer-1']));

      await expect(repository.markSeen('chat-1', 'viewer')).resolves.toEqual([
        'peer-1',
      ]);

      const unseen = {
        chatId: 'chat-1',
        sender: { $ne: 'viewer' },
        seen: false,
      };
      expect(model.distinct).toHaveBeenCalledWith('sender', unseen);
      expect(model.updateMany).toHaveBeenCalledWith(unseen, {
        seen: true,
        seenAt: expect.any(Date) as Date,
      });
    });

    it('không ghi gì khi không có tin chưa đọc', async () => {
      const { repository, model } = createRepository();
      model.distinct.mockReturnValue(exec([]));

      await expect(repository.markSeen('chat-1', 'viewer')).resolves.toEqual(
        [],
      );
      expect(model.updateMany).not.toHaveBeenCalled();
    });
  });

  it('countUnseenByChat gom số tin chưa đọc theo chatId', async () => {
    const { repository, model } = createRepository();
    const first = new Types.ObjectId();
    const second = new Types.ObjectId();
    model.aggregate.mockReturnValue(
      exec([
        { _id: first, count: 3 },
        { _id: second, count: 1 },
      ]),
    );

    const counts = await repository.countUnseenByChat([first, second], 'me');

    expect(counts.get(String(first))).toBe(3);
    expect(counts.get(String(second))).toBe(1);
    expect(model.aggregate).toHaveBeenCalledWith([
      {
        $match: {
          chatId: { $in: [first, second] },
          sender: { $ne: 'me' },
          seen: false,
        },
      },
      { $group: { _id: '$chatId', count: { $sum: 1 } } },
    ]);
  });
});
