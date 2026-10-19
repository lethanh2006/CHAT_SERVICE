# Chat Service

NestJS 11 service for one-to-one conversations, image messages and Socket.IO
presence/events. MongoDB continues to use database `nrapp` and collections
`chats` and `messages`, so no data migration is required.

See [Luồng hoạt động tổng quan của chức năng chat](docs/chat-flow.md) for the
frontend-to-backend flow, API examples and realtime events (Vietnamese).
See [COMMON.md](COMMON.md) for the shared HTTP flow and source layout.

## Kho dữ liệu

MongoDB giữ `chats` (cặp người dùng, tin mới nhất nhúng sẵn) và `messages`. Dữ liệu ghi
nối đuôi, đọc theo `chatId`, không join và không cần giao dịch, nên đây là service hợp
kho tài liệu nhất. `messages` là collection tăng nhanh nhất của hệ thống và
`GET /message/:chatId` đang trả toàn bộ lịch sử, chưa phân trang.

Đánh giá đầy đủ và các quyết định đang chờ: [docs/DATA_STORES.md](../docs/DATA_STORES.md).

## HTTP contract

- `GET /health`, `GET /health/ready`, `GET /health/live`
- `POST /api/chat/chat/new`
- `GET /api/chat/chat/all`
- `POST /api/chat/message` (`multipart/form-data`, optional `image`, maximum 5MB)
- `GET /api/chat/message/:chatId`

Chat routes accept the Gateway's base64 `x-user-payload` header. Direct calls
remain compatible with `Authorization: Bearer <jwt>`.

## Socket.IO contract

Connect on the default `/socket.io` path with `auth.token`. The service accepts
`typing` and `typingStop`, and emits `getOnlineUsers`, `userTyping`,
`userTypingStop`, `newMessage` and `messagesSeen`. Multiple tabs/devices are
tracked for each user.

## Commands

```bash
npm install
npm run dev
npm run lint
npm test
npm run build
npm run start:prod
```

Copy `.env.example` to `.env` and use the same `JWT_SECRET` as Auth and Gateway.
Image uploads retain the `chat-images` Cloudinary folder, JPG/JPEG/PNG/GIF
allow-list and 800x800 `limit` transformation.
