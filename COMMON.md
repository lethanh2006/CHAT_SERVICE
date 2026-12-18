# Common của Chat

Điểm bắt đầu là `src/main.ts`, sau đó đến `src/core/core.module.ts` để xem
cách đăng ký middleware, logger và exception filter dùng chung.

Luồng HTTP: `RequestIdMiddleware` → `ChatAuthGuard` → controller → service.
Lỗi nghiệp vụ ném bằng `new AppException('MÃ')`; `GlobalExceptionFilter` trả
`{ statusCode, code, message, requestId }` và chỉ ghi log lỗi không lường trước (5xx, kèm `errorId`).

| Thư mục trong `src/common` | Trách nhiệm |
| --- | --- |
| `middleware` | Gắn `x-request-id` vào request, response và ngữ cảnh log. |
| `guards` | Xác thực identity từ Gateway hoặc Bearer JWT, gắn `request.user`. |
| `security` | Kiểm tra HMAC từ Gateway, thời hạn và chữ ký đã sử dụng. |
| `interfaces` | Kiểu user và request context dùng trong guard, controller, service. |
| `errors` | `error-codes.ts` khai báo mỗi mã lỗi với HTTP status và câu thông báo; `app.exception.ts` là lớp `AppException` dùng chung. |
| `filters` | Xử lý lỗi HTTP; đổi lỗi 413 tiếng Anh của Multer thành `IMAGE_TOO_LARGE`. |
| `logging` | Khởi tạo logger cho Chat, adapter Nest và flush khi dừng service. |
| `utils` | Hàm nhỏ dùng chung, hiện có chuyển giá trị bắt được thành `Error`. |

Các DTO, upload ảnh và nghiệp vụ hội thoại nằm trong `src/modules/chat`. Chat không gọi
service nào khác: Gateway kiểm tra người còn lại có hồ sơ bên User trước khi tạo hội
thoại, và thêm `partner` (hồ sơ người còn lại, `null` nếu không có) vào từng hội thoại
(theo `users`) và vào lịch sử tin (theo `partnerId`). `ChatService` xử lý tạo hội thoại và tin nhắn; `ChatListService`
dựng danh sách hội thoại (kèm số tin chưa đọc) và giữ bộ nhớ đệm
5 giây (`ReadCache` trong `common/utils/read-cache.ts`), được `ChatService` vô hiệu
hóa sau mỗi thay đổi. Truy vấn MongoDB nằm trong `chat.repository.ts` và
`message.repository.ts`. Socket.IO đi qua
`chat.gateway.ts`, tự xác thực JWT trong handshake; không đi qua middleware và
guard HTTP.

`@nrapp/observability` từ repo Logger cung cấp logger, request ID và xử lý lỗi
chung. Chỉ tạo thư mục khi có code dùng thật; test đặt cạnh file được kiểm tra.
