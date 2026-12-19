# Chat: giải thích từng file

Tài liệu này đi qua từng file trong repo `chat`: file đó làm gì, ai gọi nó và vì sao nó có mặt. `COMMON.md` tóm tắt luồng request, `README.md` liệt kê API và sự kiện Socket.IO, `docs/chat-flow.md` kể luồng từ giao diện tới backend kèm ví dụ; đây là bản chi tiết theo file.

Các file khung Nest (`main.ts`, `core/`, `database/`, phần lớn `common/`, `modules/health/`) là bản sao của `todo`. Phần giải thích đầy đủ, kèm thuật ngữ, nằm ở [`todo/FILES.md`](../todo/FILES.md); ở đây chỉ ghi điểm khác.

## 1. Service này làm gì

- Trò chuyện 1-1: tạo hoặc mở cuộc trò chuyện giữa hai người, liệt kê cuộc trò chuyện kèm số tin chưa đọc, gửi tin chữ hoặc ảnh, đọc lịch sử tin và đánh dấu đã đọc.
- Thời gian thực qua Socket.IO: ai đang online, đang gõ, tin mới, tin đã được đọc.
- Ảnh lưu trên Cloudinary; tin nhắn chỉ giữ đường dẫn và mã ảnh.
- Chạy ở cổng 5002. Dữ liệu: MongoDB, database `nrapp`, collection `chats` và `messages`.
- Chat không gọi service nào. Gateway làm phần liên quan tới người:
  - Trước khi tạo cuộc trò chuyện, Gateway kiểm tra người kia có hồ sơ bên User (không có thì 404 `CHAT_PARTNER_NOT_FOUND`).
  - Gateway thêm `partner` (hồ sơ người còn lại, `null` nếu không có) vào mỗi cuộc trò chuyện của danh sách và vào lịch sử tin.
  - Gateway chuyển tiếp `/socket.io`, kể cả kết nối WebSocket.

## 2. Hai cách xác thực

Chat là service duy nhất nhận cả hai cách:

1. Qua Gateway (đường chính): header `x-user-payload` có chữ ký HMAC, như các service khác. `ChatAuthGuard` kiểm tra chữ ký và chặn phát lại.
2. Gọi thẳng bằng `Authorization: Bearer <JWT>`: Chat tự kiểm tra JWT bằng `JWT_SECRET` dùng chung với Auth và Gateway. Đường này giữ để tương thích, không gọi introspect nên không biết tài khoản đã bị xoá hay đổi vai trò.

Socket.IO xác thực riêng trong handshake bằng `auth.token` (JWT), không đi qua middleware hay guard HTTP.

## 3. Thuật ngữ riêng

| Từ | Nghĩa |
| --- | --- |
| Socket.IO | Thư viện giữ kết nối hai chiều giữa trình duyệt và server, để server chủ động đẩy sự kiện (tin mới, đang gõ). |
| Handshake | Bước bắt tay khi client mở kết nối Socket.IO; Chat kiểm tra token ở bước này. |
| Socket id | Mỗi tab hoặc thiết bị đang kết nối có một id riêng; một người có thể có nhiều socket. |
| Multer | Thư viện đọc body `multipart/form-data` (form có file) cho Express; Nest dùng qua `FileInterceptor`. |
| Cloudinary | Dịch vụ lưu và biến đổi ảnh. Mỗi ảnh có `secure_url` để hiển thị và `public_id` để xoá. |
| `$all`, `$size` | Toán tử Mongo: mảng chứa đủ các phần tử, và mảng có đúng số phần tử. |
| `distinct` | Lấy các giá trị khác nhau của một trường trong những document khớp điều kiện. |

## 4. Cây thư mục

```text
chat/
├── .github/, eslint.config.mjs, .prettierrc, nest-cli.json, tsconfig*.json   giống todo
├── .env.example, .gitignore, package.json, package-lock.json
├── COMMON.md, README.md, FILES.md, docs/chat-flow.md
└── src/
    ├── main.ts, app.module.ts, core/, database/          giống todo
    ├── schemas/chat.schema.ts, schemas/message.schema.ts
    ├── common/
    │   ├── guards/chat-auth.guard.ts                     xác thực Gateway hoặc Bearer
    │   └── errors/ filters/ interfaces/ logging/ middleware/ security/ utils/
    └── modules/
        ├── health/                                     giống todo
        └── chat/                                       cuộc trò chuyện, tin nhắn, ảnh, Socket.IO
```

## 5. File ở gốc repo

`.github/`, `eslint.config.mjs`, `.prettierrc`, `nest-cli.json`, `tsconfig.json`, `tsconfig.build.json` giống hệt todo. `.gitignore` như todo (chỉ khác ký tự xuống dòng ở một dòng).

- `package.json`: `npm test` chạy `jest --runInBand` (từng file một). Thêm:

| Gói | Vì sao cần |
| --- | --- |
| `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io` | Socket.IO trong Nest. |
| `@nestjs/jwt` | Kiểm tra JWT ở đường Bearer và ở handshake Socket.IO. |
| `multer`, `@types/multer` (dev) | Đọc file ảnh trong form gửi tin. |
| `cloudinary` | Tải ảnh lên và xoá ảnh. |

- `.env.example`:

| Biến | Ý nghĩa |
| --- | --- |
| `PORT` | Cổng HTTP và Socket.IO, mặc định 5002. |
| `MONGO_URL` | Chuỗi kết nối MongoDB, bắt buộc. Thêm `MONGO_DB_NAME` nếu muốn đổi database (mặc định `nrapp`). |
| `JWT_SECRET` | Phải giống Auth và Gateway; dùng cho đường Bearer và Socket.IO. |
| `CHAT_INTERNAL_SECRET` | Khoá HMAC dùng chung với Gateway, tối thiểu 32 byte, bắt buộc (không dùng `JWT_SECRET` thay thế). |
| `CHAT_SIGNATURE_MAX_AGE_MS` | Tuổi tối đa của chữ ký Gateway, mặc định 5 phút. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Tài khoản Cloudinary để lưu ảnh. |
| `LOG_LEVEL`, `LOG_FORMAT`, `DEPLOYMENT_ENVIRONMENT` | Như todo. |

Biến tuỳ chọn không có trong file mẫu: `CHAT_LIST_PERF_LOG_MIN_MS`, xem `ChatListService`.

- `README.md`: mô tả ngắn, lý do dùng MongoDB, danh sách route HTTP, sự kiện Socket.IO, lệnh chạy.
- `COMMON.md`: luồng HTTP và trách nhiệm từng thư mục của `common/`.
- `docs/chat-flow.md`: phân biệt các loại id, luồng từ danh sách người dùng tới mở cuộc trò chuyện, Gateway và Chat xử lý `chat/new` thế nào, Socket.IO tham gia ở đâu, các trường hợp giao diện cần xử lý.

## 6. Khởi động và `common/`: điểm khác todo

- `src/main.ts`: như todo (có `dns.setServers` và CORS), cổng mặc định 5002.
- `src/app.module.ts`: như todo, module nghiệp vụ là `ChatModule`.
- Giống hệt todo: `core/core.module.ts`, `database/database.module.ts`, `common/errors/app.exception.ts`, `common/interfaces/*`, `common/logging/structured-logger.service.ts`, `common/middleware/request-id.middleware.ts`, `common/security/replay-window.ts`, `common/utils/authenticated-user.util.ts`, `common/utils/error.util.ts` (hiện không file nào dùng), `common/utils/read-cache.ts`. `common/logging/logger.ts` chỉ khác tên service.
- `common/security/gateway-signature.service.ts`: như todo (chặn phát lại, chuỗi ký có `METHOD:path`), đọc `CHAT_INTERNAL_SECRET` và `CHAT_SIGNATURE_MAX_AGE_MS`.
- Chat không có `decorators/`, `enums/` và `roles.guard.ts`: không route nào phân quyền theo vai trò, mọi route chỉ cần đăng nhập.
- `StructuredLoggerService` được `ChatService`, `ChatListService` và `ChatGateway` dùng.

### `common/guards/chat-auth.guard.ts`

`ChatAuthGuard` gắn cho cả `ChatController`, đặt `request.user` cho mọi route:

- Có header `x-user-payload` thì đi đường Gateway (`fromGateway`): `GatewaySignatureService.assertTrusted` với ngữ cảnh `METHOD:path`, rồi giải mã payload; hỏng thì `AUTH_PAYLOAD_INVALID`.
- Không có thì đi đường Bearer (`fromBearerToken`): thiếu `Authorization: Bearer` thì `AUTH_REQUIRED`; JWT sai hoặc hết hạn thì `TOKEN_INVALID`; JWT không có người dùng hợp lệ (đọc `user` trong token, hoặc chính token) thì `AUTH_PAYLOAD_INVALID`.

### `common/errors/error-codes.ts`

| Mã | HTTP | Khi nào |
| --- | --- | --- |
| `AUTH_REQUIRED` | 401 | Không có `x-user-payload` cũng không có `Bearer`. |
| `AUTH_PAYLOAD_INVALID` | 401 | Payload hoặc JWT không chứa người dùng hợp lệ. |
| `TOKEN_INVALID` | 401 | JWT ở đường Bearer sai chữ ký hoặc hết hạn. |
| `CHAT_PARTNER_REQUIRED` | 400 | Tạo cuộc trò chuyện mà thiếu `otherUserId`. |
| `CHAT_WITH_SELF` | 400 | Tạo cuộc trò chuyện với chính mình. |
| `USER_ID_INVALID` | 400 | Id người gọi hoặc người kia không phải ObjectId. |
| `CHAT_ID_REQUIRED` | 400 | Gửi tin mà thiếu `chatId`. |
| `CHAT_ID_INVALID` | 400 | `chatId` không phải ObjectId. |
| `CHAT_NOT_FOUND` | 404 | Không có cuộc trò chuyện đó. |
| `CHAT_NOT_MEMBER` | 403 | Người gọi không thuộc cuộc trò chuyện. |
| `CHAT_PARTNER_MISSING` | 409 | Cuộc trò chuyện không có người thứ hai để nhận tin. |
| `MESSAGE_EMPTY` | 400 | Tin không có chữ và không có ảnh. |
| `IMAGE_TYPE_UNSUPPORTED` | 400 | Ảnh không phải JPG, PNG hoặc GIF. |
| `IMAGE_TOO_LARGE` | 413 | Ảnh lớn hơn 5 MB. |

### `common/filters/global-exception.filter.ts`

Như todo, thêm một bước: `PayloadTooLargeException` (Multer báo file quá lớn bằng câu tiếng Anh "File too large") được đổi thành `AppException('IMAGE_TOO_LARGE')` trước khi xử lý. Ở Chat, file duy nhất được tải lên là ảnh nên đổi như vậy luôn đúng.

## 7. `src/schemas/`

Hai schema viết bằng `new Schema(...)` của Mongoose (không dùng decorator `@Schema` như todo); class `Chat`, `Message` chỉ dùng làm kiểu và làm tên model.

### `chat.schema.ts`

- Collection `chats`, có `createdAt`, `updatedAt`.
- `users`: mảng hai id người dùng (chuỗi). `latestMessage`: `{ text, sender }` của tin mới nhất, nhúng sẵn để danh sách không phải đọc `messages`.
- Index `{ users: 1, updatedAt: -1 }`: lấy các cuộc trò chuyện của một người, mới cập nhật trước.

### `message.schema.ts`

- Collection `messages`, có `createdAt`, `updatedAt`.

| Trường | Kiểu | Ghi chú |
| --- | --- | --- |
| `chatId` | ObjectId | Bắt buộc; cuộc trò chuyện chứa tin. |
| `sender` | string | Bắt buộc; id người gửi. |
| `text` | string | Tuỳ chọn. |
| `image` | `{ url, publicId }` | Có khi tin là ảnh. |
| `messageType` | `text` hoặc `image` | Mặc định `text`. |
| `seen`, `seenAt` | boolean, Date | Mặc định `false`, `null`; đặt khi người nhận mở cuộc trò chuyện. |

- Index `{ chatId: 1, createdAt: 1 }`: đọc lịch sử theo thứ tự thời gian. Index `{ chatId: 1, seen: 1, sender: 1 }`: đếm và đánh dấu tin chưa đọc.

## 8. `src/modules/health/`

Như todo: `/health`, `/health/live` là liveness; `/health/ready` kiểm tra kết nối MongoDB (Compose dùng route này). Chỉ khác tên service `chat`.

## 9. `src/modules/chat/`

### `chat.module.ts`

- `JwtModule.register({})`: cung cấp `JwtService`; khoá được truyền ở từng lần kiểm tra.
- Đăng ký model `Chat` và `Message`.
- Provider: `ChatAuthGuard`, `ChatGateway`, `ChatImageService`, `ChatListService`, `ChatRepository`, `MessageRepository`, `ChatService`.

### `chat.controller.ts`

`@Controller('api/chat')` và `@UseGuards(ChatAuthGuard)`: mọi route cần đăng nhập.

| Route | Gọi | Việc |
| --- | --- | --- |
| `POST /api/chat/chat/new` | `ChatService.createChat` | Tạo hoặc mở cuộc trò chuyện với `otherUserId`; trả 201 khi tạo mới, 200 khi đã có. |
| `GET /api/chat/chat/all` | `ChatListService.getAllChats` | Danh sách cuộc trò chuyện của mình kèm `latestMessage` và `unseenCount`. |
| `POST /api/chat/message` | `ChatService.sendMessage` | Gửi tin; form `multipart/form-data` có `chatId`, `text` và tuỳ chọn file `image`. |
| `GET /api/chat/message/:chatId` | `ChatService.getMessages` | Lịch sử tin, đồng thời đánh dấu đã đọc. |

- `createChat` dùng `@Res({ passthrough: true })` để tự đặt status 200 hoặc 201 mà Nest vẫn gửi body như bình thường.
- `FileInterceptor('image', ...)` đọc file vào bộ nhớ (`memoryStorage`, không ghi ra đĩa), giới hạn 5 MB, lọc loại ảnh bằng `filterSupportedChatImage`. Gateway cũng có bộ lọc và giới hạn giống vậy trước khi chuyển tiếp.

### `chat.service.ts`: `ChatService`

Tạo cuộc trò chuyện, gửi tin, đọc tin.

- `createChat(dto, user)`: kiểm tra có `otherUserId` (`CHAT_PARTNER_REQUIRED`), khác chính mình (`CHAT_WITH_SELF`), hai id đều là ObjectId (`USER_ID_INVALID`). Đã có cuộc trò chuyện giữa hai người thì trả id cũ (200); chưa có thì tạo, xoá cache danh sách và trả 201.
- `sendMessage(dto, image, user)`:
  1. `chatId` phải có và đúng dạng; phải có chữ hoặc ảnh (`MESSAGE_EMPTY`).
  2. Người gửi phải là thành viên (`CHAT_NOT_FOUND`, `CHAT_NOT_MEMBER`); phải có người nhận (`CHAT_PARTNER_MISSING`).
  3. Có ảnh thì tải lên Cloudinary trước.
  4. Lưu tin; tin ảnh có `messageType: 'image'`.
  5. Cập nhật `latestMessage` của cuộc trò chuyện (tin ảnh ghi chữ `Sent an image`) và xoá cache danh sách.
  6. Bước 3–5 lỗi thì `rollbackFailedMessage` xoá tin đã lưu và ảnh đã tải lên, lỗi khi dọn chỉ ghi log `message_rollback_failed`, rồi ném lại lỗi gốc.
  7. Báo `newMessage` qua Socket.IO cho người nhận. Trả `{ message, sender }`.
- `getMessages(chatId, user)`: kiểm tra `chatId` và quyền thành viên; đánh dấu đã đọc mọi tin chưa đọc do người khác gửi; xoá cache danh sách; đọc toàn bộ tin (cũ trước, chưa phân trang); báo `messagesSeen` cho từng người gửi có tin vừa được đọc. Trả `{ messages, partnerId }`; Gateway thêm `partner`.
- `membersOf(chatId, userId)`: danh sách thành viên, kèm hai lỗi `CHAT_NOT_FOUND` và `CHAT_NOT_MEMBER`.

Không có index unique cho cặp người dùng, nên hai request tạo cùng một cặp chạy song song có thể tạo hai cuộc trò chuyện.

### `chat-list.service.ts`: `ChatListService`

- `lists`: `ReadCache` 5 giây cho `GET chat/all`, khoá theo generation và id người dùng. `invalidate()` được `ChatService` gọi sau khi tạo cuộc trò chuyện, gửi tin và đánh dấu đã đọc.
- `loadAllChats(userId)`: đọc các cuộc trò chuyện của người dùng (mới cập nhật trước), rồi đếm tin chưa đọc của tất cả trong một truy vấn aggregate; không có cuộc trò chuyện nào thì bỏ bước đếm. Mỗi mục là cuộc trò chuyện cộng `latestMessage` (`null` nếu chưa có tin) và `unseenCount`.
- Ghi log thời gian (`chat_list.perf`) khi đặt `CHAT_LIST_PERF_LOG_MIN_MS` lớn hơn 0 và lượt tải chậm hơn mức đó.

### `chat.repository.ts`: `ChatRepository`

Mọi truy vấn collection `chats`.

- `findIdBetween(a, b)`: cuộc trò chuyện có `users` chứa đủ hai người và đúng hai phần tử (`$all`, `$size: 2`).
- `create(users)`: tạo cuộc trò chuyện, trả id.
- `findMembers(chatId)`: chỉ lấy `users`; không có thì `null`.
- `setLatestMessage(chatId, latest)`: ghi tin mới nhất và đặt `updatedAt` để cuộc trò chuyện lên đầu danh sách.
- `listForUser(userId)`: mọi cuộc trò chuyện của người dùng, sắp theo `updatedAt` giảm dần, không giới hạn số lượng.

### `message.repository.ts`: `MessageRepository`

Mọi truy vấn collection `messages`.

- `create(data)`, `deleteById(id)`.
- `markSeen(chatId, viewerId)`: lấy những người gửi có tin chưa đọc (khác người xem) bằng `distinct`; có thì `updateMany` đặt `seen: true`, `seenAt`; trả danh sách người gửi để báo `messagesSeen`. Không có tin chưa đọc thì không ghi gì.
- `listByChat(chatId)`: mọi tin của cuộc trò chuyện, cũ trước.
- `countUnseenByChat(chatIds, viewerId)`: aggregate `$match` rồi `$group` theo `chatId`, trả `Map` từ id cuộc trò chuyện sang số tin chưa đọc.

### `chat.gateway.ts`: `ChatGateway` (Socket.IO)

Tên "gateway" ở đây là khái niệm WebSocket gateway của Nest, không phải service Gateway của hệ thống.

- `@WebSocketGateway({ cors: { origin: '*' } })`: dùng đường mặc định `/socket.io` trên cùng cổng HTTP.
- `afterInit`: gắn bước kiểm tra handshake. Token lấy từ `socket.handshake.auth.token`, kiểm tra bằng `JWT_SECRET`; id người dùng là `_id` (hoặc `userId`, `id`) của object `user` trong token, token không có `user` thì đọc các trường đó ở gốc token. Sai thì từ chối kết nối với lỗi `Unauthorized` và ghi log `socket_handshake_rejected` kèm lý do.
- `userSocketMap`: `Map` từ id người dùng sang tập socket id, nên một người mở nhiều tab vẫn nhận đủ sự kiện. Nằm trong bộ nhớ process: chạy nhiều bản Chat thì mỗi bản chỉ biết socket của mình.
- `handleConnection`, `handleDisconnect`: thêm, bớt socket rồi phát `getOnlineUsers` (danh sách id đang online) cho mọi người.
- Sự kiện client gửi lên:

| Sự kiện | Dữ liệu | Server làm gì |
| --- | --- | --- |
| `typing` | `{ chatId, targetUserId }` | Gửi `userTyping { chatId, userId }` tới các socket của `targetUserId`. |
| `typingStop` | `{ chatId, targetUserId }` | Gửi `userTypingStop { chatId }` tới các socket của `targetUserId`. |

- Sự kiện server phát: `getOnlineUsers`, `userTyping`, `userTypingStop`, `newMessage { message }` (từ `emitNewMessage`), `messagesSeen { chatId, seenBy }` (từ `emitMessagesSeen`).
- `typing` và `typingStop` không kiểm tra hai người có chung cuộc trò chuyện không; chỉ cần kết nối hợp lệ.

### `chat-image-upload.ts`

- `isSupportedChatImageMimeType(mime)`: bỏ tham số sau dấu `;`, đổi chữ thường, chỉ nhận `image/jpeg`, `image/png`, `image/gif`.
- `filterSupportedChatImage(file, callback)`: bộ lọc cho Multer; loại ảnh khác thì báo `IMAGE_TYPE_UNSUPPORTED`.

### `chat-image.service.ts`: `ChatImageService`

- Constructor cấu hình Cloudinary từ ba biến `CLOUDINARY_*`.
- `upload(buffer)`: tải ảnh lên thư mục `chat-images`, chỉ nhận định dạng jpg, jpeg, png, gif, thu nhỏ để không vượt 800×800 (`crop: 'limit'` giữ ảnh nhỏ nguyên kích thước). Trả `{ url, publicId }`, ưu tiên đường dẫn `https`.
- `remove(publicId)`: xoá ảnh và yêu cầu CDN bỏ bản đã lưu tạm; dùng khi lưu tin thất bại.

### `dto/`

| File, class | Dùng cho | Trường |
| --- | --- | --- |
| `create-chat.dto.ts`, `CreateChatDto` | `POST chat/new` | `otherUserId?` chuỗi. Có hay không và đúng dạng hay không do `ChatService` kiểm tra; Gateway đã kiểm tra là ObjectId. |
| `send-message.dto.ts`, `SendMessageDto` | `POST message` | `chatId?`, `text?` chuỗi; là trường văn bản trong form multipart. |

## 10. Test

Chạy `npm test` (chạy tuần tự từng file). Không có bài nào cần MongoDB thật.

| File | Kiểm tra |
| --- | --- |
| `common/errors/app.exception.spec.ts`, `common/middleware/request-id.middleware.spec.ts`, `common/security/gateway-signature.service.spec.ts`, `common/security/replay-window.spec.ts`, `common/utils/authenticated-user.util.spec.ts`, `common/utils/read-cache.spec.ts`, `modules/health/health.service.spec.ts` | Như todo. |
| `common/filters/global-exception.filter.spec.ts` | Như todo, thêm: lỗi 413 của Multer trả `IMAGE_TOO_LARGE` bằng tiếng Việt. |
| `modules/chat/chat-image-upload.spec.ts` | Nhận ba loại ảnh; chuẩn hoá chữ hoa và tham số MIME; chuyển file hợp lệ cho Multer. |
| `modules/chat/chat-list.service.spec.ts` | Chỉ trả cuộc trò chuyện và đếm tin chưa đọc trong một truy vấn; gộp lượt đọc và cache 5 giây; không đếm khi chưa có cuộc trò chuyện. |
| `modules/chat/chat.service.spec.ts` | Tạo mới hoặc trả cuộc trò chuyện cũ; danh sách đọc lại sau khi tạo; gửi tin chữ và ảnh; dọn tin và ảnh khi bước sau lỗi; 404/403; đánh dấu đã đọc và báo người gửi. |
| `modules/chat/message.repository.spec.ts` | `markSeen` ghi đúng điều kiện và không ghi khi không có gì; `countUnseenByChat` gom theo `chatId`. |
