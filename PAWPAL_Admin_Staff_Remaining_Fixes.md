# PAWPAL – CÁC ĐIỂM ADMIN/STAFF CÒN CẦN SỬA

- **Repository:** https://github.com/lleewyn/Pawpal
- **Branch:** `main`
- **Commit đã audit:** `78bf93a53ebd2ccab7e0c0a7bedb0ccaf4975e63`
- **Phạm vi:** Admin Chatbot, Staff trực chat, phân quyền và hàng chờ CSKH
- **Nguyên tắc:** Giữ nguyên hai vai trò `ADMIN` và `STAFF`; không tạo quyền riêng từng nhân viên.

## 1. Kết luận

Không viết lại phân hệ Admin/Staff. Các phần phân quyền nền tảng, Staff Copilot, Admin Copilot, bảo vệ nội dung chat và CI đã được cải thiện. Chỉ xử lý các điểm còn thiếu dưới đây.

## 2. PAW-STAFF-01 – Chỉ cho Staff tiếp nhận hội thoại đang chờ nhân viên

**Ưu tiên: P1 – cần sửa**

### Hiện trạng

- `my-server/scripts/database/v1/165_admin_fixed_roles.sql`: `pawpal_private.work_guard_rpc()` kiểm tra quyền `work.chat.handle` và điều kiện phân công khi Staff gọi `act_admin_chat`. Nhánh `take` hiện cho phép nếu hội thoại chưa có người nhận hoặc đã được giao cho chính Staff đó, nhưng chưa ràng buộc trạng thái phải là `waiting_agent`.
- `my-server/scripts/database/v1/046_admin_chat_operations.sql`: `act_admin_chat()` chỉ loại trừ các trạng thái đã đóng; nhánh `take` chuyển hội thoại sang `agent_handling`.
- `get_staff_workspace('chat_queue')` chỉ trả về hội thoại `waiting_agent`, nhưng RPC vẫn phải tự bảo vệ khi bị gọi trực tiếp.

### Yêu cầu sửa

1. Khi người gọi là `STAFF`, action `take` chỉ thành công nếu đồng thời:
   - `status = 'waiting_agent'`;
   - `assigned_staff_id IS NULL`;
   - nhân viên có quyền `work.chat.handle`;
   - hội thoại chưa bị đóng/khóa.
2. Nếu trạng thái là `bot_handling`, `agent_handling`, `resolved`, `closed`, `completed` hoặc `blocked`, từ chối tiếp nhận.
3. Nếu hội thoại đã được nhân viên khác nhận, từ chối.
4. Giữ nguyên quy trình tiếp nhận hiện tại của Admin theo chính sách quản trị; không áp điều kiện Staff lên Admin.
5. Kiểm tra điều kiện trong PostgreSQL/RPC, không chỉ ẩn hoặc disable nút trên giao diện.
6. Giữ optimistic concurrency (`p_expected_updated_at`), khóa dòng, idempotency và audit log hiện có.

### Testcase bắt buộc

| ID | Vai trò | Trạng thái hội thoại | Người nhận | Kết quả |
|---|---|---|---|---|
| TAKE-01 | STAFF | `waiting_agent` | Chưa có | Cho phép |
| TAKE-02 | STAFF | `bot_handling` | Chưa có | Từ chối |
| TAKE-03 | STAFF | `agent_handling` | Nhân viên khác | Từ chối |
| TAKE-04 | STAFF | `waiting_agent` | Nhân viên khác | Từ chối |
| TAKE-05 | STAFF | `resolved` | Chưa có | Từ chối |
| TAKE-06 | STAFF | `closed` | Chưa có | Từ chối |
| TAKE-07 | STAFF | `blocked` | Chưa có | Từ chối |
| TAKE-08 | STAFF | `waiting_agent` | Chưa có, nhưng thiếu `work.chat.handle` | Từ chối |
| TAKE-09 | ADMIN | Theo chính sách Admin hiện hành | Trường hợp được phép | Không bị thay đổi ngoài chủ đích |
| TAKE-10 | STAFF | Hai nhân viên cùng tiếp nhận một phiên | Chưa có | Chỉ một request thành công |

**Nghiệm thu:** Không thể dùng UUID gọi RPC trực tiếp để nhận hội thoại chưa vào hàng chờ; thao tác hợp lệ từ giao diện Staff vẫn hoạt động.

## 3. PAW-STAFF-02 – Chốt quyền Admin điều chuyển hội thoại đang do Staff khác phụ trách

**Ưu tiên: P1 – cần chốt nghiệp vụ trước khi sửa**

### Hiện trạng

File `my-server/scripts/database/v1/049_admin_chat_transfer.sql`, hàm `transfer_admin_chat()` yêu cầu:
- Hội thoại có trạng thái `agent_handling`;
- `assigned_staff_id` phải bằng chính người thực hiện chuyển.

Do đó Admin không thể điều chuyển trực tiếp phiên đang được giao cho một Staff khác, dù Admin có quyền xem và quản trị tổng thể.

### Yêu cầu quyết định

Nếu chính sách mong muốn là Admin có quyền quản lý toàn bộ hàng chờ:

1. Cho phép **chỉ ADMIN** điều chuyển hội thoại đang do Staff khác phụ trách.
2. STAFF chỉ được điều chuyển phiên mà chính họ đang phụ trách, nếu nghiệp vụ cho phép.
3. Admin phải nhập lý do điều chuyển.
4. Ghi audit log gồm người thao tác, nhân viên cũ, nhân viên mới, hội thoại và lý do.
5. Kiểm tra lại trạng thái, người nhận và `updated_at` trong transaction.
6. Không cho điều chuyển hội thoại đã đóng/hoàn tất.
7. Không cho client tự khai báo vai trò Admin.

Nếu chính sách là Admin chỉ giám sát, không can thiệp phiên đang xử lý, giữ nguyên code hiện tại và ghi rõ đây là chủ đích nghiệp vụ, không phải lỗi.

### Testcase

- Admin chuyển phiên từ Staff A sang Staff B.
- Staff A tự chuyển phiên mình đang phụ trách nếu được phép.
- Staff A không chuyển phiên của Staff B.
- Người không có quyền không thể gọi RPC trực tiếp.
- Phiên đã đóng không thể điều chuyển.
- Hai thao tác đồng thời không làm ghi đè người nhận.

## 4. PAW-STAFF-03 – Bổ sung thông tin hữu ích cho hàng chờ Staff

**Ưu tiên: P2 – cải tiến trải nghiệm**

### Hiện trạng

`get_staff_workspace('chat_queue')` trong `my-server/scripts/database/v1/165_admin_fixed_roles.sql` hiện trả về các trường cơ bản: `id`, `status`, `created_at`. Hàng chờ đã được sắp xếp theo mức khẩn cấp, SLA và thời điểm tạo trong migration 305, nhưng giao diện Staff chưa có đủ thông tin để hiểu mức ưu tiên của từng phiên.

### Yêu cầu cải tiến

Cân nhắc bổ sung vào projection hàng chờ, chỉ ở mức dữ liệu cần thiết:

- Cờ ưu tiên/khẩn cấp;
- `sla_deadline`;
- Thời điểm cập nhật gần nhất;
- Tin nhắn mới nhất đã được che thông tin nhạy cảm hoặc bản tóm tắt an toàn.

Giao diện hiển thị nhãn dễ hiểu như:
- Khẩn cấp;
- Sắp đến hạn;
- Đang chờ lâu.

Không đưa `raw_content`, số điện thoại, email hoặc dữ liệu riêng tư không cần thiết vào danh sách hàng chờ. Nhân viên chỉ xem chi tiết sau khi tiếp nhận theo quyền hiện có.

### Testcase

- Phiên khẩn cấp được ưu tiên trên hàng chờ.
- Phiên gần hết SLA có nhãn phù hợp.
- Không có tin nhắn mới vẫn hiển thị ổn định.
- Tin nhắn preview được che nội dung nhạy cảm.
- Staff không thể xem chi tiết phiên chưa được giao chỉ bằng cách gọi RPC khác.

## 5. Phạm vi cần giữ nguyên – không sửa lại

Không triển khai lại các phần đã có nếu không phát hiện lỗi mới:

- Hai vai trò `ADMIN` và `STAFF`; không cấp quyền riêng từng nhân viên.
- Staff chỉ đọc hội thoại được giao, trừ dữ liệu hàng chờ tối thiểu để tiếp nhận.
- Admin xem nguyên văn chỉ qua RPC có kiểm tra quyền, giới hạn dung lượng và audit log.
- Staff Copilot chỉ tạo bản nháp/tra cứu trong scope; không tự gửi tin cho khách.
- Admin Copilot kiểm tra quyền trước và sau khi gọi model.
- FAQ và các quy tắc có CRUD được hỗ trợ qua RPC; chính sách chỉ xem vẫn giữ chỉ xem cho tới khi có yêu cầu nghiệp vụ khác.
- Giữ idempotency, optimistic concurrency, assignment checks, audit log và các migration hiện có.
- Không thay đổi luồng chatbot khách hàng trong task này.

## 6. File cần đọc trước khi sửa

1. `my-server/scripts/database/v1/165_admin_fixed_roles.sql`
2. `my-server/scripts/database/v1/046_admin_chat_operations.sql`
3. `my-server/scripts/database/v1/049_admin_chat_transfer.sql`
4. `my-server/scripts/database/v1/186_work_assignment_handlers.sql`
5. `my-client/pages/admin/modules/chatbot/chatbot.js`
6. `my-client/pages/admin/modules/chatbot/subtabs/tab-chatbot-live.js`
7. `scripts/test/chat_staff_read_permissions_sql.cjs`
8. `scripts/test/chat_admin_staff_browser.cjs`

## 7. Yêu cầu triển khai cho AI lập trình

```text
Đọc file PAWPAL_Admin_Staff_Remaining_Fixes.md và source hiện tại trên main.

Chỉ xử lý PAW-STAFF-01 trước:
- Viết test trước.
- Sửa kiểm tra take ở backend/database để STAFF chỉ nhận phiên waiting_agent chưa có người nhận.
- Không thay đổi quyền tiếp nhận của ADMIN ngoài yêu cầu đã nêu.
- Giữ nguyên hai role ADMIN/STAFF, không tạo staff_permission hoặc quyền riêng.
- Bảo toàn transaction, row lock, updated_at, idempotency và audit log.
- Thêm migration mới có rollback; không sửa migration đã chạy trên môi trường dùng chung.
- Chạy SQL permission test, API test, browser regression và toàn bộ npm run test:chat.
- Báo chính xác test nào pass/fail/skipped.

Sau đó mới xử lý PAW-STAFF-02 nếu chính sách Admin điều chuyển phiên đã được xác nhận.
PAW-STAFF-03 có thể triển khai riêng sau khi P1 đạt.

Không deploy production và không tự chạy migration production.
```

## 8. Thứ tự thực hiện

| Thứ tự | Mã | Việc cần làm | Mức |
|---:|---|---|---|
| 1 | PAW-STAFF-01 | Chặn Staff nhận phiên chưa vào hàng chờ | P1 |
| 2 | PAW-STAFF-02 | Chốt và triển khai quyền Admin điều chuyển phiên | P1 |
| 3 | PAW-STAFF-03 | Bổ sung thông tin ưu tiên/SLA cho hàng chờ | P2 |

**Kết luận:** Chỉ cần xử lý các điểm trên, không cần viết lại toàn bộ Admin/Staff. Sau khi test đạt và xác minh migration trên staging, mới đánh dấu nghiệm thu.
