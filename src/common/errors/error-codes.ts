import { HttpStatus } from '@nestjs/common';

import type { ErrorDefinition } from './app.exception';

/**
 * Mọi lỗi nghiệp vụ Chat trả cho client. Client rẽ nhánh theo mã; câu thông báo chỉ để hiển thị
 * và đổi được mà không ảnh hưởng client.
 */
export const ERRORS = {
  AUTH_REQUIRED: {
    status: HttpStatus.UNAUTHORIZED,
    message: 'Thiếu thông tin xác thực',
  },
  AUTH_PAYLOAD_INVALID: {
    status: HttpStatus.UNAUTHORIZED,
    message: 'Thông tin người dùng không hợp lệ',
  },
  TOKEN_INVALID: {
    status: HttpStatus.UNAUTHORIZED,
    message: 'Token không hợp lệ hoặc đã hết hạn',
  },

  CHAT_PARTNER_REQUIRED: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Cần cung cấp otherUserId',
  },
  CHAT_WITH_SELF: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Không thể tạo cuộc trò chuyện với chính mình',
  },
  USER_ID_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'ID người dùng không hợp lệ',
  },
  CHAT_ID_REQUIRED: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Cần cung cấp chatId (ID cuộc trò chuyện)',
  },
  CHAT_ID_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'chatId không hợp lệ',
  },
  CHAT_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy cuộc trò chuyện',
  },
  CHAT_NOT_MEMBER: {
    status: HttpStatus.FORBIDDEN,
    message: 'Bạn không tham gia vào cuộc trò chuyện này',
  },
  CHAT_PARTNER_MISSING: {
    status: HttpStatus.CONFLICT,
    message: 'Cuộc trò chuyện không có người nhận',
  },
  MESSAGE_EMPTY: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Cần có văn bản hoặc hình ảnh để gửi tin nhắn',
  },
  IMAGE_TYPE_UNSUPPORTED: {
    status: HttpStatus.BAD_REQUEST,
    message:
      'Định dạng ảnh chưa được hỗ trợ. Chỉ chấp nhận ảnh JPG, PNG hoặc GIF.',
  },
  IMAGE_TOO_LARGE: {
    status: HttpStatus.PAYLOAD_TOO_LARGE,
    message: 'Ảnh không được vượt quá 5MB',
  },
} satisfies Record<string, ErrorDefinition>;

export type ErrorCode = keyof typeof ERRORS;
