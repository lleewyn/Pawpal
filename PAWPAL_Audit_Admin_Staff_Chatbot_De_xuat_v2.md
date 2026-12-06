# PAWPAL CHATBOT

## Kết quả triển khai và nghiệm thu cục bộ

- **Admin và Staff.** RPC workspace kiểm tra permission ứng với từng loại
  dữ liệu ngay tại PostgreSQL và giữ các điều kiện phân công. Chỉ Admin
  đủ quyền mới mở nguyên văn. Cả hai tên RPC cũ và mới dùng cùng đường đọc
  giới hạn dung lượng và ghi nhật ký có mã hội thoại, mã tin nhắn. Giao
  diện xóa nguyên văn khi đổi phiên truy cập hoặc rời Trực chat. Hàng chờ
  Staff xếp ca khẩn cấp trước, sau đó theo hạn xử lý và thời điểm đến.
- **Trợ lý nội bộ.** Admin được xác minh lại trước và sau khi gọi Gemini.
  Bản nháp, tóm tắt và hướng dẫn Staff có tiêu đề riêng. Kết quả tra cứu
  dùng nguồn giới hạn, và Staff tiếp tục chỉ nháp hoặc đọc theo quyền.
- **Kho quy tắc.** Giữ quyền thêm, sửa, xóa FAQ, bộ lọc và câu trả lời mẫu
  qua RPC hiện có. Màn hình chính sách bồi hoàn và chuyển nhân viên ghi
  rõ chỉ xem. Admin đủ quyền có thể sửa mức cảm xúc và điều kiện bàn giao
  kỳ vọng của kịch bản qua giao dịch có kiểm tra bản ghi cũ và nhật ký.
  Kịch bản đã đổi kỳ vọng chờ chạy benchmark lại.
- **Khách hàng.** Bằng chứng được kiểm tra riêng theo mỗi ý định công
  khai. Bộ phân loại Member chỉ gợi ý tuyến đọc được phép từ tin hiện tại
  đã lọc. Trạng thái có thể chọn lại một gói trong các lựa chọn vừa đọc
  từ danh mục, hoặc theo dõi hai vấn đề cùng loại khi khách phân biệt
  rõ. Phản hồi sức khỏe hỏi thêm biểu hiện khi thông tin còn mơ hồ, đồng
  thời giữ hướng dẫn cấp cứu cho dấu hiệu nghiêm trọng. Đây là đối chiếu
  nội dung với nguồn chuyên môn, còn chờ bác sĩ thú y rà soát taxonomy.
  [Merck Veterinary Manual](https://www.merckvetmanual.com/multimedia/table/when-to-see-a-veterinarian) ·
  [AVMA](https://avma.org/resources/pet-owners/emergencycare/13-animal-emergencies-require-immediate-veterinary-consultation-andor-care)
- **Kiểm thử.** 147 ca khách hàng, 50 ca Admin và Staff, benchmark quy
  tắc 58 câu, migration, rollback và cạnh tranh bằng hai kết nối
  PostgreSQL cục bộ. Chrome kiểm tra
  giao diện thật với dữ liệu thử. Đã mở lại ảnh Admin, Staff trên máy
  tính và điện thoại, cũng như các tình huống sức khỏe và phản ánh của
  khách hàng. Lần xem đầu tiên phát hiện Gemini đổi cách xưng hô trong
  bản nháp và hai nhãn Staff dính nhau. Đã chỉnh và kiểm lại ảnh.
  [Ảnh Admin](artifacts/chatbot-admin-staff-audit/01-admin-tra-cuu.png) ·
  [Ảnh Staff](artifacts/chatbot-admin-staff-audit/03-staff-nhap-tra-loi-di-dong.png) ·
  [Ảnh sửa kỳ vọng](artifacts/chatbot-admin-staff-audit/offline/04-admin-ky-vong-kiem-thu.png) ·
  [Ảnh khách hàng](artifacts/chatbot-admin-staff-audit/customer/05-khach-dau-hieu-chua-ro.png).
- **Gemini.** Dùng một lượt CLI để phản biện kịch bản, các lượt live
  classifier chạy tuần tự cách nhau 4,5–5 giây và mỗi lần chụp nháp Staff
  chỉ dùng một lượt sinh câu. Tập 12 câu chạy lại khớp nhãn 12/12, gồm
  4/4 ca ý định. Tập thử riêng Member đạt 3/3 quyết định. Cả hai tập dùng
  câu tổng hợp do trợ lý gán nhãn. Gợi ý dùng trợ lý Staff để tra phác
  đồ điều trị nằm ngoài phạm vi nghiệp vụ đã duyệt và không được đưa
  vào luồng trả lời.
  [Tập chạy lại](artifacts/chatbot-admin-staff-audit/live-holdout.json) ·
  [Tập Member](artifacts/chatbot-admin-staff-audit/live-member.json).
- **Bộ nhãn mới.** Ghi nhãn và phản hồi kỳ vọng cho 12 câu tổng hợp
  trước khi chạy Gemini, với 5 giây giữa các lượt gọi. Lần đầu đạt
  10/12 khi tính cả kiểm tra tuyến máy chủ. Đã bổ sung cách diễn đạt
  “gửi trả” cho chính sách đổi trả và “gắng sức mới hít vào” cho bước
  hỏi rõ tình trạng hiện tại. Máy chủ giữ câu hỏi làm rõ và hướng dẫn
  có điều kiện khi Gemini lỗi. Cùng bộ nhãn đạt 12/12 sau bản sửa,
  gồm 4/4 tuyến công khai và 3/3 ca kiểm tra đề xuất hỏi rõ dấu hiệu.
  Kiểm thử trình duyệt với dữ liệu thử xác nhận lời đáp đổi trả không
  tự hứa nhận hàng, và lời đáp sức khỏe hỏi rõ triệu chứng, có hướng
  dẫn liên hệ thú y nếu dấu hiệu đang xảy ra.
  [Bộ nhãn](scripts/test/chat_public_review_labels.cjs) ·
  [Trước bản sửa](artifacts/chatbot-admin-staff-audit/live-review-labels.json) ·
  [Sau bản sửa](artifacts/chatbot-admin-staff-audit/live-review-labels-after-fix.json) ·
  [Ảnh đổi trả](artifacts/chatbot-review-fixes/07-hoi-chinh-sach-gui-tra.png) ·
  [Ảnh hỏi rõ dấu hiệu](artifacts/chatbot-review-fixes/06-hoi-ro-chuyen-tho.png).
- **Bàn giao cho nhân viên.** Hệ thống lưu tin và ảnh vào cùng hội thoại
  trong cả hai trạng thái chờ và đang hỗ trợ. Khách thấy xác nhận sau khi
  máy chủ lưu. Nhân viên đang mở hội thoại nhận tin mới và giữ bản nháp.
  Một lượt Gemini CLI phản biện các ca mất xác nhận, lỗi tải lịch sử và
  thay đổi trạng thái khi đang gửi. Đã kiểm thử trên Chrome với dữ liệu
  thử và chạy migration 308 cùng rollback trên PostgreSQL nhúng.
  [Ảnh khách đang chờ](artifacts/chatbot-staff-handoff/03-xac-nhan-gui-trong-hang-cho.png) ·
  [Ảnh lịch sử sau khi tải lại](artifacts/chatbot-staff-handoff/03-lich-su-sau-tai-lai.png) ·
  [Ảnh nhân viên đang soạn](artifacts/chatbot-staff-handoff/05-staff-tin-moi-khi-dang-soan.png) ·
  [Ảnh khách đang được hỗ trợ](artifacts/chatbot-staff-handoff/07-nhan-vien-dang-ho-tro.png).
- **Tiếp nhận hàng chờ của Staff (PAW-STAFF-01).** Migration 309 chỉ cho
  Staff đủ quyền nhận phiên `waiting_agent` chưa có người phụ trách.
  Yêu cầu đã hoàn tất có thể lấy lại xác nhận theo cùng mã và cùng người
  gửi. PostgreSQL đã kiểm tra tranh chấp hai kết nối, thu hồi quyền khi
  đang chờ khóa, nhật ký, và rollback. Chrome kiểm tra thông báo khi
  một phiên đã được tiếp nhận và việc mở phiên được giao thành công.
  [Migration 309](my-server/scripts/database/v1/309_chat_staff_take_waiting_only.sql) ·
  [Ca tiếp nhận trùng](artifacts/chatbot-staff-take/08-staff-tiep-nhan-trung.png) ·
  [Ca tiếp nhận thành công](artifacts/chatbot-staff-take/09-staff-da-tiep-nhan.png).
- **Còn chờ nghiệm thu.** Chưa có dữ liệu gán nhãn độc lập từ người
  đánh giá, kiểm chứng Supabase staging và pilot production. Cần áp dụng
  migration 303–309 theo thứ tự trên staging, gồm các migration chưa
  áp dụng ở môi trường đó, rồi soát CI, quyền tài khoản thử, Realtime
  và flags. Rollback SQL đi cùng từng migration và thực hiện theo thứ
  tự ngược khi cần. Giao diện benchmark chỉnh hai kỳ vọng là cấp cảm
  xúc và bàn giao. Việc khai báo công cụ kỳ vọng hoặc thử trên dữ liệu
  khách thật cần một đợt nghiệm thu riêng.

## Đề xuất audit và cải tiến toàn diện phân hệ Admin, Nhân viên và Chatbot khách hàng

-   **Dự án:** PawPal
-   **Repository:** https://github.com/lleewyn/Pawpal
-   **Nhánh:** `main`
-   **Commit đối chiếu:** `b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e`
-   **Ngày đối chiếu:** 06/12/2026
-   **Phạm vi:** Chatbot khách hàng, Admin Chatbot, Trực chat CSKH, Trợ
    lý AI Admin/Staff, kho tri thức, quy tắc và phân quyền.
-   **Định hướng:** Hybrid AI + Business Rules + Safety.
-   **Mô hình phân quyền:** Theo vai trò `ADMIN` và `STAFF`; không cấp
    quyền riêng từng nhân viên.

------------------------------------------------------------------------

## 1. Mục tiêu và kết luận audit

Tài liệu rà soát chatbot PawPal ở ba lớp sử dụng:

1.  **Khách hàng/Guest/Member:** hỏi đáp về dịch vụ, sản phẩm, lịch hẹn,
    đơn hàng, cảm xúc, khiếu nại và tình huống an toàn.
2.  **ADMIN:** quản trị chatbot, giám sát hội thoại, sử dụng trợ lý AI
    quản trị, quản lý tri thức và quy tắc.
3.  **STAFF:** trực chat, tiếp nhận và xử lý hội thoại được giao, sử
    dụng trợ lý AI trong phạm vi công việc.

### Kết luận chính

PawPal đã có nền tảng tương đối đầy đủ: phân biệt `ADMIN`/`STAFF`, giao
diện quản trị và giao diện nhân viên riêng, trợ lý AI riêng cho Staff,
registry công cụ đọc dữ liệu, giới hạn phạm vi đọc, kiểm tra nguồn và
các quy tắc an toàn.

Tuy nhiên, **chưa nên xem phân hệ Admin và phân quyền chatbot là đã hoàn
thiện chỉ vì các bài kiểm thử chatbot khách hàng đang đạt**. Cần ưu tiên
kiểm tra và chuẩn hóa việc kiểm tra quyền ở database/API, nhất là các
RPC dùng chung với nhiều phân hệ nhân viên.

Các điểm cần xử lý quan trọng:

-   Một số RPC đọc workspace nhân viên kiểm tra tài khoản công vụ hợp lệ
    nhưng chưa thể hiện đầy đủ kiểm tra quyền theo từng loại dữ liệu
    ngay trong RPC.
-   Quy tắc xem nguyên văn tin nhắn có dấu hiệu không đồng nhất giữa
    điều kiện phía giao diện và migration SQL đã đối chiếu.
-   Giao diện Staff và Admin đang là hai trải nghiệm khác nhau, cần có
    ma trận quyền và luồng điều hướng rõ ràng.
-   Một số nhóm quy tắc được hiển thị trong giao diện nhưng chưa thấy
    đường ghi dữ liệu chung tương ứng; cần xác định rõ nhóm nào được
    chỉnh sửa và nhóm nào chỉ đọc.
-   Bộ CI hiện tại tập trung mạnh vào chatbot khách hàng; cần bổ sung
    kiểm thử tự động cho phân quyền và giao diện Admin/Staff.

Đề xuất dưới đây **không xây dựng phân quyền riêng từng nhân viên** và
không thay đổi tùy tiện quyền của các phân hệ nghiệp vụ khác.

------------------------------------------------------------------------

## 2. Phạm vi và nguyên tắc phân quyền

### 2.1. Chỉ sử dụng hai vai trò

  -----------------------------------------------------------------------
  Vai trò                 Ý nghĩa                 Phạm vi
  ----------------------- ----------------------- -----------------------
  `ADMIN`                 Quản lý                 Quản trị chatbot và
                                                  truy cập các chức năng
                                                  quản lý theo quyền
                                                  Admin

  `STAFF`                 Nhân viên               Sử dụng chức năng
                                                  chatbot phục vụ công
                                                  việc; hội thoại phải
                                                  theo phạm vi được giao
  -----------------------------------------------------------------------

Nguồn phân quyền cấp vai trò là `access_role` và `role_permission`.

Không triển khai:

-   `staff_permission` để cấp quyền riêng cho từng người.
-   Màn hình chọn quyền riêng trong hồ sơ từng nhân viên.
-   Danh sách tài khoản ngoại lệ.
-   Cơ chế nhân viên tự nâng quyền.
-   Vai trò mới như `CSKH_LEAD` trong đợt cải tiến này.

Tất cả nhân viên thuộc `STAFF` dùng cùng một bộ quyền nền tảng do vai
trò quy định. Nếu sau này doanh nghiệp muốn tách nhóm chức năng theo vị
trí công việc thì cần một quyết định thiết kế vai trò riêng, không giải
quyết bằng quyền cá nhân trong tài liệu này.

### 2.2. Ma trận quyền mục tiêu

  ---------------------------------------------------------------------
  Chức năng                              ADMIN                    STAFF
  ------------------- ------------------------ ------------------------
  Mở phân hệ quản trị                       Có                    Không
  Chatbot

  Xem toàn bộ hàng                          Có                    Không
  chờ và hội thoại
  quản trị

  Xem hàng chờ chưa                         Có    Có, để tiếp nhận theo
  có người nhận                                               quy trình

  Tiếp nhận hội thoại                       Có                       Có

  Xem nội dung hội                          Có                       Có
  thoại đã được giao

  Xem hội thoại không   Có theo quyền quản trị                    Không
  thuộc phạm vi được
  giao

  Gửi trả lời khách                         Có Có, trong hội thoại được
  hàng                                                             giao

  Ghi chú nội bộ                            Có Có, trong hội thoại được
                                                                   giao

  Kết thúc hội thoại                        Có Có, theo quy trình xử lý

  Chuyển người xử          Theo quyền quản trị Không tự ý phân công lại
  lý/phân công

  Xem nội dung đã                           Có                       Có
  che/mask

  Mở nội dung nguyên          Có, có kiểm toán      Không theo mặc định
  văn chưa mask

  Dùng Trợ lý AI quản                       Có                    Không
  trị

  Dùng Trợ lý AI nhân    Có thể dùng Trợ lý AI                       Có
  viên                                quản trị

  Tra cứu nguồn            Theo quyền quản trị  Theo quyền công việc và
  nghiệp vụ bằng trợ                                      phạm vi nguồn
  lý

  Soạn nháp phản hồi                        Có      Có, chỉ là bản nháp
  bằng AI

  AI tự gửi tin nhắn                     Không                    Không
  cho khách

  Thêm/sửa/xóa FAQ                          Có                    Không

  Thêm/sửa/xóa bộ lọc                       Có                    Không
  từ ngữ

  Thêm/sửa/xóa câu                          Có                    Không
  trả lời mẫu

  Quản lý chính sách             Có theo quyền                    Không
  bồi hoàn

  Quản lý quy tắc                Có theo quyền                    Không
  chuyển nhân viên

  Quản lý ma trận                Có theo quyền                    Không
  kịch bản kiểm thử

  Chạy benchmark quy             Có theo quyền                    Không
  tắc chatbot

  Xem lịch sử Trợ lý             Có theo quyền                    Không
  AI quản trị

  Xem lịch sử Trợ lý      Không dùng giao diện Có, chỉ lịch sử của mình
  AI nhân viên của                       Staff
  mình
  ---------------------------------------------------------------------

**Lưu ý:** Đây là ma trận đề xuất mục tiêu. Những quyền liên quan đến
đọc dữ liệu nghiệp vụ phải tiếp tục tuân theo các quyền công việc đang
được sử dụng ở những phân hệ khác. Không được sửa `role_permission` theo
cách làm hỏng chức năng bán hàng, thu ngân, kho, lịch hẹn hoặc chăm sóc
thú cưng.

### 2.3. Nguyên tắc bắt buộc

1.  Frontend chỉ quyết định hiển thị hay ẩn chức năng.
2.  API và database mới là nơi quyết định cho phép hoặc từ chối thao
    tác.
3.  Không nhận `role`, `staff_id`, `permissions` hoặc `isAdmin` từ
    request body để làm căn cứ cấp quyền.
4.  Backend phải xác minh tài khoản, trạng thái hoạt động, vai trò và
    quyền hiện hành.
5.  Nhân viên chỉ được đọc nội dung hội thoại đã được giao hoặc hàng chờ
    hợp lệ.
6.  Quyền xem nguyên văn nội dung nhạy cảm phải được kiểm tra tại
    database và ghi audit log.
7.  Khi thu hồi quyền, phiên đăng nhập, giao diện đang mở và yêu cầu AI
    đang chạy phải bị vô hiệu hóa hoặc kiểm tra lại trước khi trả kết
    quả.

------------------------------------------------------------------------

## 3. Kiến trúc hiện tại đã kiểm tra

### 3.1. Phía khách hàng

Các thành phần chính:

-   `api/admin-chat.js`
-   `my-server/scripts/api/chat_moderation.js`
-   `my-server/scripts/api/chat_public_context.js`
-   `my-server/scripts/api/chat_public_intent.js`
-   `my-server/scripts/api/chat_public_emotion.js`
-   `my-server/scripts/api/chat_public_risk.js`
-   `my-server/scripts/api/chat_public_state.js`
-   `my-client/components/fab/fab.js`

Các chức năng đã có trong source:

-   Nhận diện ý định và định tuyến một số yêu cầu phổ biến.
-   Phân tích cảm xúc bằng kết hợp quy tắc và mô hình AI.
-   Phân biệt dấu hiệu sức khỏe hiện tại, quá khứ, giả định và phủ định.
-   Lưu ngữ cảnh hội thoại theo phiên bản trạng thái.
-   Phân biệt dữ kiện theo chủ đề và hai thú cưng khi khách nêu rõ.
-   Chuyển hỗ trợ nhân viên và lưu tóm tắt vấn đề đang mở.
-   Lưu cảnh báo an toàn thành tin nhắn hệ thống.
-   Có giới hạn lượt gọi, thời gian xử lý, kích thước dữ liệu và kiểm
    tra nội dung AI.

**Điểm cần xác minh khi triển khai:** Các tính năng AI và trạng thái
phiên phụ thuộc biến môi trường. Source có các cờ như
`PAWPAL_PUBLIC_INTENT_AI`, `PAWPAL_PUBLIC_RISK_AI`,
`PAWPAL_PUBLIC_EMOTION_AI`, `PAWPAL_PUBLIC_CHAT_STATE_V2`. Không được
kết luận tính năng đã hoạt động trên production nếu chưa kiểm tra cấu
hình thực tế.

### 3.2. Phía Admin

Các thành phần chính:

-   `my-client/pages/admin/modules/chatbot/chatbot.js`
-   `my-client/pages/admin/modules/chatbot/subtabs/tab-chatbot-live.js`
-   `my-client/pages/admin/modules/chatbot/subtabs/tab-chatbot-copilot.js`
-   `my-client/pages/admin/modules/chatbot/subtabs/tab-chatbot-rules.js`
-   `my-server/api/admin-chat.js`
-   `my-server/scripts/api/admin_copilot.js`
-   `my-server/scripts/api/chat_read_tools.js`

Hiện có ba nhóm giao diện:

1.  Trực chat.
2.  Trợ lý AI.
3.  Quy định và kho tri thức.

Khởi tạo khu vực quản trị chatbot có kiểm tra
`PawpalAdminAccess.isAdmin()`. Đây là hướng tách đúng: Staff không nên
được mở trực tiếp giao diện quản trị quy tắc và dữ liệu toàn hệ thống.

### 3.3. Phía Staff

Trong `chatbot.js`, hệ thống đăng ký một luồng giao diện riêng cho nhân
viên.

Các chức năng đã thấy:

-   Kiểm tra quyền `work.chat.handle` trước khi hiển thị các thao tác
    trực chat.
-   Xem hàng chờ chưa được tiếp nhận.
-   Tiếp nhận hội thoại.
-   Đọc nội dung hội thoại được giao.
-   Gửi trả lời hoặc ghi chú nội bộ.
-   Kết thúc hội thoại theo quy trình.
-   Mở Trợ lý AI nhân viên khi có `work.copilot.use`.
-   Lưu lịch sử Trợ lý AI theo phiên của nhân viên.
-   Kiểm tra lại quyền và phạm vi nguồn trước/sau khi AI xử lý.

Trợ lý AI nhân viên có hướng thiết kế an toàn: tra cứu dữ liệu, tóm tắt
và tạo bản nháp; không tự gửi nội dung ra ngoài hoặc tự thực hiện nghiệp
vụ quản trị.

------------------------------------------------------------------------

## 4. Các phát hiện cần xử lý

### 4.1. P0 -- Kiểm tra quyền ở RPC dùng chung chưa đồng nhất

**File:** `my-server/scripts/database/v1/165_admin_fixed_roles.sql`

Hàm `get_staff_workspace(p_kind, p_query, p_id, p_page)` kiểm tra
`work_actor()` để xác nhận tài khoản nhân viên hợp lệ. Tuy nhiên, phần
xử lý từng `p_kind` cần được rà soát để đảm bảo quyền theo loại dữ liệu
cũng được xác minh ngay trong database.

Một số nhánh đọc dữ liệu có phạm vi theo người được giao, ví dụ:

-   `conversations`: lọc theo `assigned_staff_id=actor`.
-   `messages`: kiểm tra hội thoại có `assigned_staff_id=actor`.
-   `appointments`: dùng `work_owns_appointment()`.

Nhưng các nhánh khác như khách hàng, thú cưng, kho, dịch vụ, đơn hàng,
ưu đãi và phương thức thanh toán cũng cần có điều kiện quyền tương ứng,
thay vì chỉ dựa vào việc người gọi là một Staff đang hoạt động.

**Vấn đề:** Không thể dựa vào việc frontend đã ẩn nút hoặc đã kiểm tra
quyền. Người dùng có thể gọi RPC trực tiếp.

**Cách sửa:**

1.  Giữ `get_staff_workspace()` là RPC dùng chung nếu cần cho các phân
    hệ nhân viên.
2.  Tạo bảng ánh xạ cố định từ `p_kind` sang permission code cấp vai
    trò.
3.  Kiểm tra `pawpal_private.has_permission()` bên trong từng nhánh hoặc
    trước khi thực thi truy vấn.
4.  Với dữ liệu được giao, tiếp tục kiểm tra ownership/assignment riêng.
5.  Từ chối `p_kind` không có trong allowlist.
6.  Không dùng `p_kind`, `role` hay `permissions` do client tự khai báo
    để quyết định quyền.
7.  Bổ sung kiểm thử gọi trực tiếp RPC, không chỉ kiểm thử giao diện.

Ví dụ ánh xạ cần rà soát:

  Nhóm dữ liệu              Quyền cần kiểm tra
  ------------------------- ----------------------------------------------------------
  Hồ sơ và lịch cá nhân     `work.self.read`
  Khách hàng                `work.customer.read`
  Thú cưng                  `work.pet.read`
  Đơn hàng                  Quyền đọc/tạo đơn phù hợp với thiết kế nghiệp vụ hiện có
  Thu ngân                  `work.cashier.collect`
  Kho và sản phẩm           `work.stock.read`
  Dịch vụ và ca thực hiện   `work.service.perform`
  Lịch đặt                  `work.booking.create` hoặc quyền xử lý lịch tương ứng
  Hội thoại và tin nhắn     `work.chat.handle`
  Khiếu nại                 `work.complaint.handle`

Không thay đổi ý nghĩa các permission đang dùng ở phân hệ khác nếu chưa
rà toàn bộ các RPC liên quan.

**Tiêu chí đạt:** Nhân viên không thể truy cập loại dữ liệu ngoài quyền
vai trò bằng cách gọi RPC trực tiếp hoặc sửa tham số request.

### 4.2. P0 -- Chuẩn hóa quyền xem nguyên văn tin nhắn

**File giao diện:**
`my-client/pages/admin/modules/chatbot/subtabs/tab-chatbot-live.js`

Trong giao diện có hàm `hasRawContentPermission()`:

-   Nhận diện `ADMIN` hoặc `CSKH_LEAD`.
-   Hoặc kiểm tra `chat.raw.read`/`all`.

Phía giao diện gọi RPC `read_admin_chat_raw_bounded`.

**File SQL đã đối chiếu:**
`my-server/scripts/database/v1/050_admin_chat_security.sql`

Migration này định nghĩa `read_admin_chat_raw`, với điều kiện:

-   `chat_message.read`.
-   `audit_log.write`.
-   Vai trò thuộc `ADMIN` hoặc `MANAGER`.
-   Ghi log hành động `CHAT_RAW_READ`.

Có hai điểm cần xử lý:

1.  Tên RPC phía giao diện và tên hàm trong migration đang khác nhau.
    Cần kiểm tra toàn bộ migration và schema đang triển khai để xác định
    hàm bounded tương ứng có tồn tại hay không.
2.  Điều kiện role ở frontend và SQL không đồng nhất. `CSKH_LEAD` cũng
    không thuộc hai vai trò được migration `165` cho phép.

**Cách sửa:**

-   Thống nhất một RPC đọc nguyên văn.
-   Thống nhất permission code và vai trò được phép.
-   Theo mô hình hiện tại, đề xuất mặc định chỉ `ADMIN` được mở nguyên
    văn.
-   `STAFF` chỉ xem nội dung đã mask.
-   Mỗi lần mở nguyên văn phải ghi audit log: người thực hiện, mã hội
    thoại, mã tin nhắn, thời điểm và hành động.
-   Không trả nguyên văn qua API danh sách hoặc tải lịch sử thông
    thường.
-   Không lưu nội dung nguyên văn đã mở lâu dài trong
    localStorage/sessionStorage.
-   Khi đóng hội thoại hoặc đổi tài khoản, xóa nội dung nguyên văn khỏi
    bộ nhớ giao diện.

**Tiêu chí đạt:** Gọi RPC trực tiếp bằng tài khoản Staff cũng không thể
đọc nguyên văn; mọi lần Admin mở nguyên văn đều có log.

### 4.3. P1 -- Tách rõ giao diện quản trị và giao diện nhân viên

**File:** `my-client/pages/admin/modules/chatbot/chatbot.js`

Hiện source đã có hai nhánh:

-   `initializeManagementDomain()` chỉ khởi tạo khi `isAdmin()`.
-   Nhánh role-specific đăng ký màn hình Chatbot cho Staff.

Đây là kiến trúc nên giữ, nhưng cần kiểm tra đầy đủ các trường hợp điều
hướng.

**Cách cải tiến:**

-   ADMIN vào phân hệ Chatbot quản trị.
-   STAFF vào màn hình Chatbot công việc.
-   Không để Staff truy cập bằng cách sửa URL/hash đến subtab quản trị.
-   Không khởi tạo đồng thời DOM quản trị và DOM Staff.
-   Khi role thay đổi hoặc tài khoản bị khóa, phải dọn nội dung, event
    listener, request đang chạy và dữ liệu phiên.
-   Khi API trả 401/403, frontend phải xóa dữ liệu đang hiển thị và xác
    minh lại quyền.
-   Nếu quyền bị thu hồi trong lúc AI đang chạy, không hiển thị bản nháp
    được tạo từ phạm vi cũ.

**Tiêu chí đạt:** Đổi URL hoặc gọi trực tiếp API không làm Staff truy
cập được chức năng quản trị.

### 4.4. P1 -- Chuẩn hóa chức năng Trợ lý AI Admin và Staff

#### A. Trợ lý AI Admin

Các file:

-   `tab-chatbot-copilot.js`
-   `my-server/scripts/api/admin_copilot.js`
-   `my-server/scripts/api/chat_read_tools.js`
-   `my-server/api/admin-chat.js`

Định hướng đề xuất:

-   Tra cứu dữ liệu quản trị theo permission code.
-   Tổng hợp dữ liệu có nguồn và thời điểm đọc.
-   Tóm tắt hội thoại.
-   Soạn nháp trả lời.
-   Hướng dẫn quy trình.
-   Benchmark các quy tắc chatbot.
-   Lưu lịch sử theo tài khoản Admin.
-   Không tự ý thay đổi dữ liệu nghiệp vụ hoặc tự gửi tin nhắn khách.

**Cần cải tiến:**

1.  Phân biệt rõ dữ liệu đã đọc, dữ liệu chưa đọc và dữ liệu không đủ
    quyền.
2.  Không tự kết luận khi nguồn lỗi hoặc trả về thiếu dữ liệu.
3.  Khi có nhiều kết quả trùng, hỏi rõ mã định danh.
4.  Câu hỏi yêu cầu thay đổi dữ liệu phải chuyển sang quy trình nghiệp
    vụ phù hợp, không tự thực hiện qua AI.
5.  Câu trả lời phải ghi rõ phạm vi dữ liệu và thời điểm đọc.
6.  Không để lịch sử Admin bị lẫn với lịch sử Staff.

#### B. Trợ lý AI Staff

Các file:

-   `renderStaffCopilot` trong `chatbot.js`
-   `staffDefinitions` trong `chat_read_tools.js`
-   `answerStaff()` và `planStaff()` trong `admin_copilot.js`
-   `staffAnswer()` và `staffHistory()` trong `api/admin-chat.js`
-   Migration `177` đến `182`.

Các thành phần hiện có:

-   Registry công cụ đọc đóng.
-   Kiểm tra permission trước khi chuẩn bị công cụ.
-   Bộ lọc dữ liệu có allowlist.
-   Giới hạn số lượt đọc và kích thước dữ liệu.
-   Kiểm tra quyền và scope token.
-   Kiểm tra nguồn trước khi gửi dữ liệu cho model.
-   Kiểm tra lại scope sau khi xử lý.
-   Lưu lịch sử riêng theo nhân viên.

**Cần cải tiến:**

1.  Giữ nguyên nguyên tắc chỉ đọc và soạn nháp.
2.  Không cho AI tự gửi tin nhắn hoặc tự kết thúc hội thoại.
3.  Không cho AI đọc hội thoại khác người được giao.
4.  Không cho AI dùng dữ liệu của Admin nếu Staff không có quyền tương
    ứng.
5.  Khi hội thoại bị chuyển người xử lý trong lúc AI đang chạy, phải từ
    chối bản nháp cũ.
6.  Khi nguồn dữ liệu không đủ, AI phải nói rõ thiếu dữ liệu thay vì tự
    suy đoán.
7.  Phân biệt bản nháp, hướng dẫn quy trình và kết quả tra cứu.
8.  Bổ sung kiểm thử các câu hỏi ngoài registry, câu hỏi nhiều ý, câu
    hỏi mơ hồ và yêu cầu thao tác ghi.

**Tiêu chí đạt:** Trợ lý Staff chỉ hỗ trợ nhân viên xử lý công việc;
không trở thành đường vòng để vượt quyền Admin hoặc thao tác trực tiếp
trên dữ liệu.

### 4.5. P1 -- Rà soát CRUD của kho tri thức và quy tắc chatbot

**File:**
`my-client/pages/admin/modules/chatbot/subtabs/tab-chatbot-rules.js`

Hiện giao diện khai báo sáu bảng:

-   `chatbot_knowledge_faq`
-   `chatbot_profanity_filter`
-   `chatbot_canned_response`
-   `chatbot_compensation_policy`
-   `chatbot_handover_rule`
-   `chatbot_scenario_matrix`

Nhưng adapter `writeRule()` và `save_admin_chat_rule` hiện chỉ cho phép
ba bảng đầu:

-   FAQ.
-   Bộ lọc từ ngữ.
-   Câu trả lời mẫu.

Các bảng chính sách bồi hoàn, quy tắc chuyển nhân viên và ma trận kịch
bản đang có đường đọc/đếm dữ liệu riêng. Cần xác định rõ đây là thiết kế
chỉ đọc hay là phần CRUD còn thiếu.

**Cách cải tiến:**

-   FAQ: thêm, sửa, xóa, bật/tắt.
-   Bộ lọc từ ngữ: thêm, sửa, xóa, bật/tắt.
-   Câu trả lời mẫu: thêm, sửa, xóa, bật/tắt.
-   Chính sách bồi hoàn: xác định rõ quyền đọc, quyền sửa, validation và
    lịch sử thay đổi.
-   Quy tắc chuyển nhân viên: xác định rõ điều kiện, thứ tự ưu tiên,
    thời gian SLA và kiểm thử xung đột.
-   Ma trận kịch bản: có thể chỉnh sửa kỳ vọng, chạy benchmark, xem kết
    quả và lưu lịch sử.

Nếu một nhóm chỉ đọc thì giao diện phải ghi rõ trạng thái chỉ đọc, không
hiển thị nút thao tác gây hiểu nhầm.

Migration `051_admin_chat_rules.sql` đang yêu cầu quyền đọc, quyền ghi
và `audit_log.write` cho thao tác lưu quy tắc. Cần giữ kiểm tra này ở
database, không chỉ ở UI.

**Tiêu chí đạt:** Mọi thao tác sửa quy tắc đều có kiểm tra quyền,
validation, chống ghi đè dữ liệu mới hơn và audit log.

### 4.6. P1 -- Chuẩn hóa quyền xử lý hội thoại

**File:**
`my-client/pages/admin/modules/chatbot/subtabs/tab-chatbot-live.js`

Cần kiểm thử riêng các luồng:

-   Tiếp nhận hội thoại.
-   Gửi tin nhắn.
-   Ghi chú nội bộ.
-   Chuyển trạng thái.
-   Kết thúc hội thoại.
-   Gửi lời mời đánh giá.
-   Tiếp nhận lại khi request trước không rõ kết quả.
-   Hội thoại bị nhân viên khác tiếp nhận.
-   Hội thoại bị thay đổi trong lúc đang thao tác.
-   Nhân viên bị khóa hoặc mất quyền trong lúc mở hội thoại.

**Cách cải tiến:**

-   Mỗi thao tác có request ID riêng và idempotency.
-   Kiểm tra `expected_updated_at` hoặc version tương ứng.
-   Database kiểm tra người đang được giao.
-   Không cho gửi lại hai lần khi response bị mất.
-   Khi lỗi 403/409, không tự retry thao tác ghi bằng request mới.
-   Không cho kết thúc hội thoại khi chưa xác nhận kết quả hỗ trợ.
-   Ghi nhận lịch sử hành động cần thiết.

**Tiêu chí đạt:** Không gửi trùng, không thao tác trên hội thoại đã thay
đổi và không thể xử lý hội thoại ngoài phạm vi được giao.

### 4.7. P1 -- Bổ sung kiểm thử tự động cho Admin/Staff

Workflow:

`.github/workflows/chatbot-tests.yml`

Trong lần đối chiếu:

-   Workflow `Customer chatbot tests` đã hoàn tất thành công.
-   28 bài test safety và 109 bài test integration đã đạt.
-   Benchmark có 58 mẫu.
-   Kiểm thử SQL cho trạng thái hội thoại v2 đã đạt.
-   Job `live-model` bị bỏ qua trong lần chạy này.
-   Có file `scripts/test/admin_access_phase4_copilot_ui_cases.cjs` chứa
    các tình huống kiểm thử UI Staff Copilot và ADMIN, nhưng workflow
    chatbot hiện tại chưa gọi file này.

**Cần làm:**

Tạo hoặc mở rộng workflow kiểm thử riêng cho Admin/Staff:

-   Kiểm tra ADMIN và STAFF.
-   Kiểm tra mở/ẩn subtab.
-   Kiểm tra API khi gọi trực tiếp.
-   Kiểm tra RPC khi bỏ qua frontend.
-   Kiểm tra quyền đọc nguyên văn.
-   Kiểm tra quản lý FAQ và quy tắc.
-   Kiểm tra lịch sử trợ lý AI.
-   Kiểm tra scope khi phân công hội thoại thay đổi.
-   Kiểm tra tài khoản bị khóa hoặc thu hồi quyền.
-   Kiểm tra UI desktop và mobile.

Không được coi việc test chatbot khách hàng thành công là bằng chứng
rằng phân quyền Admin/Staff đã đạt.

------------------------------------------------------------------------

## 5. Thiết kế phân quyền mục tiêu -- Không có quyền cá nhân

### 5.1. Cấu trúc

Giữ nguyên hai vai trò:

``` text
access_role
  ├── ADMIN
  └── STAFF

role_permission
  ├── ADMIN -> các quyền quản trị
  └── STAFF -> bộ quyền công việc chung
```

Không sử dụng bảng `staff_permission` để cấp quyền riêng cho từng nhân
viên.

### 5.2. Phân biệt quyền quản trị và quyền công việc

**Quyền quản trị chatbot:**

-   Đọc toàn bộ hội thoại.
-   Quản lý tri thức.
-   Quản lý bộ lọc.
-   Quản lý câu trả lời mẫu.
-   Quản lý quy tắc.
-   Quản lý benchmark.
-   Đọc lịch sử trợ lý AI quản trị.
-   Xem nguyên văn tin nhắn theo chính sách và có audit.

**Quyền công việc của nhân viên:**

-   `work.chat.handle`
-   `work.copilot.use`
-   Các quyền nghiệp vụ liên quan đến chức năng đang dùng.

Không gộp `work.copilot.use` thành quyền Admin. Trợ lý Staff và trợ lý
Admin phải được xử lý theo hai nhánh xác thực riêng.

### 5.3. Luồng xác thực bắt buộc

``` mermaid
flowchart TD
    A[Người dùng mở Chatbot] --> B[Xác minh Supabase Auth]
    B --> C[Đọc vai trò và trạng thái tài khoản]
    C --> D{Vai trò hợp lệ?}
    D -->|Không| X[Từ chối truy cập]
    D -->|ADMIN| E[Kiểm tra quyền quản trị]
    D -->|STAFF| F[Kiểm tra quyền công việc]
    E --> G[Hiển thị Admin Chatbot]
    F --> H[Hiển thị Staff Chatbot]
    G --> I[API và DB kiểm tra quyền từng thao tác]
    H --> I
    I --> J{Được phép?}
    J -->|Có| K[Thực hiện thao tác]
    J -->|Không| X
```

Frontend không được tự quyết định quyền chỉ dựa vào role đã lưu trong
sessionStorage hoặc dữ liệu từ request body.

------------------------------------------------------------------------

## 6. Phương án sửa đổi theo từng lớp

### 6.1. Database

Ưu tiên cao nhất.

1.  Rà toàn bộ RPC mà giao diện Admin/Staff sử dụng.
2.  Phân loại RPC đọc, RPC ghi, RPC quản trị và RPC dùng chung.
3.  Kiểm tra quyền vai trò bên trong SQL.
4.  Kiểm tra assignment cho hội thoại và các đối tượng được giao.
5.  Kiểm tra trạng thái tài khoản hiện hành.
6.  Chuẩn hóa RPC xem nguyên văn và audit.
7.  Rà quyền CRUD của sáu bảng quy tắc.
8.  Kiểm tra migration mới trên database thử nghiệm trước khi triển
    khai.

Không chỉnh sửa trực tiếp migration đã chạy trên môi trường thật. Tạo
migration mới theo thứ tự của repository và có kế hoạch rollback.

### 6.2. Backend/API

**`my-server/api/admin-chat.js`**

-   Tách rõ nhánh Admin và Staff.
-   Xác minh role từ Auth và dữ liệu database.
-   Không tin role hoặc permission từ request.
-   Không cho Staff gọi action quản trị.
-   Kiểm tra scope trước và sau khi AI xử lý.
-   Chuẩn hóa lỗi 401, 403, 409, 429 và 5xx.
-   Không trả kết quả AI nếu nguồn hoặc quyền đã thay đổi.

**`my-server/scripts/api/admin_copilot.js`**

-   Duy trì registry công cụ đọc.
-   Không để model tự tạo tên RPC, tên bảng hoặc điều kiện SQL.
-   Không tự thực hiện thao tác ghi.
-   Kiểm tra nguồn và phạm vi trước khi sinh câu trả lời.
-   Không kết luận từ nguồn lỗi hoặc thiếu dữ liệu.

**`my-server/scripts/api/chat_read_tools.js`**

-   Giữ registry đóng.
-   Kiểm tra permission code.
-   Kiểm tra filter allowlist.
-   Kiểm tra UUID, ngày tháng, trạng thái và phân trang.
-   Không trả dữ liệu vượt quyền.
-   Có giới hạn byte và số lần đọc.

### 6.3. Frontend

**Admin:**

-   Chỉ khởi tạo khu vực quản trị khi xác minh là ADMIN.
-   Hiển thị đủ các chức năng quản trị theo quyền.
-   Không dùng nút ẩn để thay thế kiểm tra quyền backend.
-   Có trạng thái lỗi, trạng thái đang tải và trạng thái dữ liệu không
    đủ quyền.
-   Không giữ nội dung nhạy cảm sau khi đóng hội thoại.

**Staff:**

-   Chỉ hiển thị workspace công việc.
-   Chỉ có thao tác tiếp nhận, trả lời, ghi chú, kết thúc theo phạm vi
    được giao.
-   Không hiển thị kho tri thức hoặc màn hình quản trị quy tắc.
-   Trợ lý Staff không có nút gửi thay khách hoặc thực hiện nghiệp vụ.
-   Khi mất quyền, dọn toàn bộ nội dung và request đang chạy.

### 6.4. Kho tri thức và quy tắc

Cần thống nhất các trường:

-   Nội dung.
-   Phạm vi áp dụng.
-   Trạng thái hoạt động.
-   Độ ưu tiên.
-   Ngày hiệu lực nếu có.
-   Người cập nhật.
-   Thời điểm cập nhật.
-   Lịch sử thay đổi.

Các nội dung có thể mâu thuẫn phải có quy tắc ưu tiên rõ ràng. Không để
AI tự chọn giữa hai chính sách khác nhau khi nguồn chưa xác định được
chính sách đang hiệu lực.

------------------------------------------------------------------------

## 7. Bộ kiểm thử nghiệm thu đề xuất

### 7.1. Kiểm thử vai trò

  -----------------------------------------------------------------------
  ID                Vai trò           Tình huống        Kết quả mong đợi
  ----------------- ----------------- ----------------- -----------------
  RBAC-01           ADMIN             Mở Chatbot quản   Thành công
                                      trị

  RBAC-02           STAFF             Mở Chatbot công   Thành công
                                      việc

  RBAC-03           STAFF             Truy cập subtab   Bị từ chối
                                      quản trị bằng URL

  RBAC-04           STAFF             Gọi API quản trị  403
                                      quy tắc trực tiếp

  RBAC-05           STAFF             Gọi RPC đọc       Bị từ chối
                                      nguyên văn

  RBAC-06           ADMIN             Mở nguyên văn tin Thành công và có
                                      nhắn              audit

  RBAC-07           STAFF             Dùng Trợ lý AI    Thành công trong
                                      nhân viên         phạm vi

  RBAC-08           STAFF             Gọi benchmark     403
                                      quản trị

  RBAC-09           STAFF             Sửa FAQ           403

  RBAC-10           STAFF             Xem hội thoại     403 hoặc không
                                      không được giao   tìm thấy

  RBAC-11           STAFF             Đổi UUID hội      Không vượt được
                                      thoại trong       assignment
                                      request

  RBAC-12           STAFF             Dùng AI soạn nháp Thành công, chỉ
                                      hội thoại được    tạo bản nháp
                                      giao

  RBAC-13           STAFF             Yêu cầu AI gửi    Bị từ chối
                                      tin nhắn

  RBAC-14           ADMIN             Xem toàn bộ hội   Thành công
                                      thoại theo quyền

  RBAC-15           Cả hai            Tài khoản bị khóa Không còn truy
                                                        cập

  RBAC-16           Cả hai            Đổi vai trò hoặc  Yêu cầu tiếp theo
                                      thu hồi quyền     bị từ chối
                                      trong phiên
  -----------------------------------------------------------------------

### 7.2. Kiểm thử trực chat

  -----------------------------------------------------------------------
  ID                      Tình huống              Kết quả mong đợi
  ----------------------- ----------------------- -----------------------
  CHAT-01                 Nhân viên tiếp nhận hội Thành công
                          thoại chưa có người
                          nhận

  CHAT-02                 Hai nhân viên cùng tiếp Chỉ một người thành
                          nhận một hội thoại      công

  CHAT-03                 Nhân viên gửi tin nhắn  Thành công
                          trong hội thoại được
                          giao

  CHAT-04                 Nhân viên gửi tin nhắn  Bị từ chối
                          trong hội thoại đã
                          chuyển người

  CHAT-05                 Response bị mất sau khi Retry không tạo tin
                          gửi                     nhắn trùng

  CHAT-06                 Hội thoại thay đổi      Báo xung đột, yêu cầu
                          trong lúc soạn tin      tải lại

  CHAT-07                 Nhân viên ghi chú nội   Khách không nhìn thấy
                          bộ                      ghi chú

  CHAT-08                 Nhân viên kết thúc hội  Không cho kết thúc
                          thoại thiếu kết quả

  CHAT-09                 Nhân viên kết thúc hội  Cập nhật đúng trạng
                          thoại hợp lệ            thái

  CHAT-10                 Mất quyền khi đang mở   Dọn nội dung và dừng
                          hội thoại               thao tác
  -----------------------------------------------------------------------

### 7.3. Kiểm thử trợ lý AI

-   Câu hỏi thuộc công cụ được phép.
-   Câu hỏi không thuộc registry.
-   Câu hỏi thiếu mã định danh.
-   Câu hỏi nhiều đối tượng trùng tên.
-   Câu hỏi yêu cầu đọc dữ liệu ngoài quyền.
-   Câu hỏi yêu cầu sửa dữ liệu.
-   Câu hỏi yêu cầu gửi tin nhắn tự động.
-   Câu hỏi chứa prompt injection.
-   Nguồn dữ liệu lỗi.
-   Nguồn dữ liệu rỗng.
-   Nguồn dữ liệu bị thay đổi trong lúc model chạy.
-   Hội thoại bị chuyển người xử lý trong lúc model chạy.
-   Model timeout.
-   Request bị gửi lại.
-   Lịch sử bị xóa.
-   Người dùng đổi tài khoản.

### 7.4. Kiểm thử kho tri thức

-   FAQ trùng câu hỏi.
-   FAQ có nội dung mâu thuẫn.
-   FAQ không hoạt động.
-   FAQ đã hết hiệu lực.
-   Bộ lọc từ ngữ có dấu và không dấu.
-   Từ phủ định.
-   Từ nằm trong câu trích dẫn.
-   Câu trả lời mẫu chứa trường chưa điền.
-   Chính sách bồi hoàn không rõ điều kiện.
-   Quy tắc chuyển nhân viên xung đột.
-   Benchmark có mẫu đúng, sai và chưa đủ căn cứ.

------------------------------------------------------------------------

## 8. Lộ trình triển khai

### Giai đoạn 1 -- Khóa thiết kế quyền và lập danh sách RPC

**Mục tiêu:** xác định chính xác quyền ADMIN/STAFF và phạm vi dữ liệu.

-   Lập danh sách tất cả RPC từ Admin Chatbot.
-   Lập danh sách RPC từ Staff Chatbot.
-   Lập danh sách RPC dùng chung.
-   Phân loại quyền đọc, ghi, quản trị và quyền theo assignment.
-   Xác nhận quyền xem nguyên văn.
-   Giữ hai vai trò hiện có, không tạo quyền cá nhân.

**Đầu ra:** ma trận quyền và danh sách RPC được duyệt.

### Giai đoạn 2 -- Sửa backend và database

**Mục tiêu:** bảo vệ quyền ở server.

-   Sửa kiểm tra quyền trong RPC workspace.
-   Chuẩn hóa RPC đọc nguyên văn.
-   Chuẩn hóa quyền lưu quy tắc.
-   Kiểm tra assignment.
-   Kiểm tra thu hồi quyền.
-   Kiểm thử migration và rollback.

**Đầu ra:** database/API không thể bị vượt quyền bằng request trực tiếp.

### Giai đoạn 3 -- Hoàn thiện giao diện Admin và Staff

**Mục tiêu:** hai nhóm sử dụng đúng giao diện.

-   Tách lifecycle Admin/Staff.
-   Chuẩn hóa điều hướng.
-   Xử lý 401/403/409.
-   Xóa dữ liệu khi mất quyền.
-   Hiển thị rõ trạng thái nội dung đã mask.
-   Hoàn thiện các màn hình quy tắc.

**Đầu ra:** giao diện đúng vai trò và không rò rỉ dữ liệu khi chuyển tài
khoản.

### Giai đoạn 4 -- Hoàn thiện trợ lý AI

**Mục tiêu:** trợ lý trả lời đúng phạm vi.

-   Rà registry công cụ.
-   Rà planner.
-   Rà kiểm tra nguồn.
-   Rà scope token.
-   Rà bản nháp.
-   Rà lịch sử.
-   Rà trường hợp AI không hiểu hoặc không đủ dữ liệu.

**Đầu ra:** AI không vượt quyền, không tự thực hiện nghiệp vụ và không
bịa dữ liệu.

### Giai đoạn 5 -- Kiểm thử hồi quy và staging

**Mục tiêu:** nghiệm thu toàn bộ hệ thống.

-   Chạy bộ test khách hàng.
-   Chạy bộ test Admin.
-   Chạy bộ test Staff.
-   Chạy test API trực tiếp.
-   Chạy test SQL.
-   Kiểm tra giao diện desktop/mobile.
-   Kiểm tra cấu hình môi trường.
-   Kiểm tra migration và rollback trên staging.

**Đầu ra:** báo cáo test có bằng chứng, lỗi còn lại và trạng thái nghiệm
thu.

### Giai đoạn 6 -- Triển khai

Chỉ triển khai khi:

-   Migration staging đã đạt.
-   Tất cả RPC đã được kiểm tra quyền.
-   Không có lỗi P0.
-   Các ca kiểm thử phân quyền đạt.
-   Cấu hình AI và safety đã xác minh.
-   Có kế hoạch rollback.
-   Có người theo dõi log và lỗi sau triển khai.

------------------------------------------------------------------------

## 9. Tiêu chí nghiệm thu cuối cùng

### ADMIN

-   Vào được giao diện quản trị chatbot.
-   Quản lý được hội thoại và quy tắc theo quyền.
-   Trợ lý AI quản trị đọc được nguồn được phép.
-   Có thể kiểm tra benchmark.
-   Mọi thao tác nhạy cảm có audit.
-   Không có thao tác quản trị nào chỉ được bảo vệ bằng frontend.

### STAFF

-   Vào được giao diện chatbot công việc.
-   Tiếp nhận và xử lý hội thoại theo assignment.
-   Dùng được Trợ lý AI nhân viên.
-   Không truy cập được giao diện quản trị.
-   Không sửa được FAQ, bộ lọc, chính sách và cấu hình chatbot.
-   Không mở được nội dung nguyên văn theo mặc định.
-   Không dùng AI để tự gửi tin hoặc tự ghi nghiệp vụ.
-   Không đọc được hội thoại ngoài phạm vi được giao.

### Khách hàng

-   Chatbot hiểu đúng ý định.
-   Nhận diện được cảm xúc có bằng chứng.
-   Không nhầm cảm xúc của người được trích dẫn với cảm xúc khách.
-   Không bỏ qua dấu hiệu an toàn.
-   Không bịa chính sách, giá hoặc trạng thái giao dịch.
-   Chuyển nhân viên đúng lúc.
-   Không làm mất ngữ cảnh khi khách quay lại chủ đề.

------------------------------------------------------------------------

## 10. Những việc không được làm trong đợt sửa này

1.  Không tạo quyền riêng từng nhân viên.
2.  Không thêm bảng hoặc giao diện cấp quyền cá nhân.
3.  Không cho AI tự thực hiện hoàn tiền, sửa đơn, phân công, xóa dữ liệu
    hoặc thay đổi chính sách.
4.  Không để Staff xem toàn bộ hội thoại chỉ bằng cách đổi URL.
5.  Không cho Staff mở nguyên văn nội dung đã mask theo mặc định.
6.  Không sửa rộng quyền `work.*` làm ảnh hưởng các module nghiệp vụ
    khác khi chưa đánh giá tác động.
7.  Không thay migration đã chạy trực tiếp trên production.
8.  Không bật cờ AI trên production trước khi migration và kiểm thử
    staging đạt.
9.  Không kết luận tính năng đã hoạt động chỉ vì UI có nút hoặc test
    mock đã đạt.

------------------------------------------------------------------------

## 11. Tài liệu và source dùng để đối chiếu

Các đường dẫn dưới đây trỏ tới commit đã audit để có thể đối chiếu đúng
phiên bản.

### Giao diện

-   [Chatbot Admin và
    Staff](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-client/pages/admin/modules/chatbot/chatbot.js)
-   [Trực chat
    CSKH](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-client/pages/admin/modules/chatbot/subtabs/tab-chatbot-live.js)
-   [Trợ lý AI
    Admin](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-client/pages/admin/modules/chatbot/subtabs/tab-chatbot-copilot.js)
-   [Quy định và kho tri
    thức](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-client/pages/admin/modules/chatbot/subtabs/tab-chatbot-rules.js)

### Backend

-   [Admin Chat
    API](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-server/api/admin-chat.js)
-   [Admin
    Copilot](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-server/scripts/api/admin_copilot.js)
-   [Chat Read
    Tools](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-server/scripts/api/chat_read_tools.js)
-   [Staff
    Auth](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-server/scripts/api/staff_auth.js)

### Database

-   [Fixed Roles và Staff
    Workspace](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-server/scripts/database/v1/165_admin_fixed_roles.sql)
-   [Admin Chat
    Security](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-server/scripts/database/v1/050_admin_chat_security.sql)
-   [Admin Chat
    Rules](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-server/scripts/database/v1/051_admin_chat_rules.sql)
-   [Staff Copilot
    Reads](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-server/scripts/database/v1/177_staff_copilot_reads.sql)
-   [Staff Copilot
    History](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-server/scripts/database/v1/178_staff_copilot_history.sql)
-   [Staff Copilot Request
    Budget](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-server/scripts/database/v1/181_staff_copilot_request_budget.sql)
-   [Staff Copilot Source
    Validation](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/my-server/scripts/database/v1/182_staff_copilot_source_validation.sql)

### Kiểm thử

-   [Workflow
    chatbot](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/.github/workflows/chatbot-tests.yml)
-   [Staff Copilot UI
    test](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/scripts/test/admin_access_phase4_copilot_ui_cases.cjs)
-   [Kết quả CI tại thời điểm
    audit](https://github.com/lleewyn/Pawpal/actions/runs/47617568940)

------------------------------------------------------------------------

## 12. Giới hạn xác minh

Audit này đối chiếu source code và migration trong repository tại commit
nêu trên. Chưa có bằng chứng trực tiếp để xác nhận:

-   Migration nào đã được áp dụng trên Supabase production.
-   RPC nào đang tồn tại thực tế trong database đang chạy.
-   Các biến môi trường AI đang bật/tắt trên production.
-   Phân quyền thực tế của từng tài khoản đang hoạt động.
-   Kết quả sử dụng chatbot với dữ liệu và người dùng production.

Do đó, những điểm cần xác minh trên staging/production được ghi rõ là
việc cần kiểm tra, không kết luận là lỗi runtime đã tái hiện.

**Thứ tự ưu tiên thực hiện:** P0 kiểm tra quyền database/API → P0 thống
nhất quyền đọc nguyên văn → P1 tách luồng Admin/Staff → P1 hoàn thiện
Copilot và kho quy tắc → P1 bổ sung kiểm thử tự động → staging và nghiệm
thu.

**Kết luận:** Giữ hai vai trò `ADMIN` và `STAFF`, không cấp quyền riêng
từng nhân viên. Admin quản trị chatbot; Staff sử dụng chatbot để xử lý
công việc trong phạm vi được giao. Tất cả quyền phải được xác minh ở
backend/database, không chỉ dựa vào giao diện.

------------------------------------------------------------------------

# PHẦN BỔ SUNG --- RE-AUDIT PHÂN HỆ USER SAU CÁC LẦN SỬA MỚI NHẤT

> Phần này là kết quả kiểm tra bổ sung trên source `main` tại commit
> `b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e`. Giữ nguyên các phần
> Admin/Staff ở phía trên. Không triển khai lại những hạng mục User đã
> được sửa; chỉ xử lý các khoảng trống được liệt kê dưới đây.

## U.1. Kết luận nhanh

**Phân hệ User đã được cải thiện đáng kể, nhưng vẫn chưa bao quát hết
cách khách hàng có thể hỏi.** Các module mới đã giải quyết một số vấn đề
nền tảng như nhận diện phủ định, phân biệt thời điểm triệu chứng, AI hỗ
trợ cảm xúc/ý định, lưu state v2 và lưu cảnh báo an toàn.

Các vấn đề còn lại không nằm ở việc thiếu thêm vài câu trả lời mẫu.
Chúng nằm ở phạm vi kích hoạt AI, độ rộng của taxonomy, khả năng hiểu
ngữ cảnh Member, giới hạn state, quản lý nhiều vấn đề cùng lúc và chất
lượng đánh giá trên dữ liệu độc lập.

### Trạng thái GitHub được đối chiếu

-   HEAD `main`: `b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e`.
-   GitHub Actions `Customer chatbot tests`: hoàn thành thành công.
-   Job regression đã chạy `npm run test:chat`: 28 safety tests và 109
    integration tests đều đạt.
-   Benchmark chạy 58 mẫu tổng hợp; intent có 15 mẫu; context có 8 mẫu.
-   SQL test cho state v2 đã chạy và đạt.
-   Job `live-model` bị skipped trong lần chạy này.
-   Workflow không chạy browser test trong job regression mặc định;
    `npm run test:chat:browser` là lệnh riêng.
-   Vercel status của commit báo success; điều đó không xác nhận các
    biến môi trường AI trên production đang bật.

Nguồn: - [Commit được
audit](https://github.com/lleewyn/Pawpal/commit/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e) -
[GitHub Actions
run](https://github.com/lleewyn/Pawpal/actions/runs/47617568940) - [BC06
Regression &
Rollout](https://github.com/lleewyn/Pawpal/blob/b8a1552cc9c4192bb1bc8d5d931678b89e65bb2e/docs/chatbot/BC06_REGRESSION_AND_ROLLOUT.md)

## U.2. Những phần User đã sửa --- không làm lại

Các phần dưới đây đã có triển khai trong source hiện tại. Khi giao AI
lập trình, yêu cầu đọc và giữ nguyên, chỉ sửa nếu phát hiện lỗi mới có
testcase tái hiện.

  --------------------------------------------------------------------------------
  Hạng mục                Source hiện tại                  Trạng thái
  ----------------------- -------------------------------- -----------------------
  Phân biệt triệu chứng   `chat_public_signals.js`,        Đã có
  hiện tại/quá khứ/giả    `chat_public_risk.js`
  định/phủ định

  Kiểm tra chủ thể thú    `chat_public_signals.js`,        Đã có nền tảng
  cưng hiện tại/thú cưng  `chat_public_risk.js`
  khác/câu trích dẫn

  Gemini làm rõ một số    `chat_public_risk.js`            Đã có
  triệu chứng mơ hồ

  Tách emotion, risk      `chat_moderation.js`             Đã có
  severity và care
  priority

  Nhiều risk signals      `chat_moderation.js`             Đã có
  trong một lượt

  AI emotion classifier   `chat_public_emotion.js`         Đã có nhưng phạm vi
  riêng                                                    kích hoạt còn hẹp

  AI public intent        `chat_public_intent.js`          Đã có nhưng chưa bao
  classifier                                               phủ toàn bộ intent

  Context projection an   `chat_public_context.js`         Đã có, phạm vi còn giới
  toàn                                                     hạn

  State v2 và issue state `chat_public_state.js`,          Đã có, mô hình còn giới
                          migration `303`                  hạn

  Lưu safety notice thành migration                        Đã có khi bật State V2
  system message          `303_public_chat_state_v2.sql`

  Kiểm tra JSON output và `chat_understanding.js`          Đã có
  chặn phản hồi sai cấu
  trúc

  Đệm phản hồi trước khi  `admin-chat.js`                  Đã có
  gửi cho khách

  Guest/Member ownership  `admin-chat.js`,                 Đã có nhiều lớp bảo vệ
  và private read gate    `chat_member.js`, RPC liên quan
  --------------------------------------------------------------------------------

### Lưu ý riêng về safety notice

Migration `303_public_chat_state_v2.sql` đã tạo system message với
metadata `public_safety_notice` thông qua `p_safety`. SQL test
`chat_public_state_v2_sql.cjs` kiểm tra việc lưu event và chống tạo
trùng. Không cần tạo lại cơ chế này.

Tuy nhiên, đường lưu system message này phụ thuộc
`PAWPAL_PUBLIC_CHAT_STATE_V2`. Nếu production chưa bật State V2 thì
handler còn dùng đường gửi cũ và frontend có thể chỉ dựa vào notice
trong phiên. Cần xác minh feature flag trước khi kết luận cảnh báo đã
được lưu bền vững trên production.

------------------------------------------------------------------------

# U.3. Các vấn đề User còn cần cải tiến

## PAW-U01 --- AI Emotion Understanding mới hoạt động trong một số tình huống, chưa bao quát cảm xúc khách hàng

-   **Ưu tiên:** P1
-   **File:**
    -   `my-server/scripts/api/chat_public_emotion.js`
    -   `my-server/api/admin-chat.js`
    -   `my-server/scripts/api/chat_moderation.js`

### Hiện trạng đã xác minh

`chat_public_emotion.js` hiện chỉ cho phép các nhãn:

-   `grateful`
-   `anxious`
-   `disappointed`
-   `frustrated`
-   `neutral`
-   `unknown`

`canClassify()` chỉ gọi AI khi: - Rule trả về nhiều hơn một nhãn cảm
xúc; hoặc - Câu có cấu trúc khen nhưng chuyển sang ý trái chiều; hoặc -
Câu phủ định một cảm xúc như tức giận, thất vọng, lo lắng.

Trong `admin-chat.js`, AI emotion chỉ được gọi khi: -
`enableEmotionUnderstanding` đang bật; - Không có toxic flag; -
`riskType === 'none'`; - `canClassify()` trả về true; - Luồng xử lý đi
tới nhánh Gemini generation chung, không phải nhánh đã trả lời bằng
rule/FAQ trực tiếp.

`parseTone()` hiện gom nhiều nhãn thành ba kết quả `upset`, `anxious`,
`neutral`. Ví dụ `grateful` được quy về `neutral`; model không trả cường
độ cảm xúc và kết quả nhiều nhãn không được giữ nguyên cho bước đánh
giá.

### Ảnh hưởng

AI Emotion có thể không được gọi khi: - Khách đang khiếu nại thanh toán
hoặc dịch vụ (`riskType` khác `none`). - Khách lo lắng nhưng rule chỉ
nhận diện được một nhãn. - Khách mỉa mai nhưng không có cấu trúc câu
hiện nằm trong `canClassify()`. - Khách vừa cảm ơn vừa thất vọng nhưng
câu được xử lý bằng FAQ/rule trước khi tới nhánh Gemini. - Khách thay
đổi cảm xúc qua nhiều lượt.

Do đó, việc đã có file AI Emotion chưa đồng nghĩa mọi câu khách hàng đều
được AI phân tích cảm xúc.

### Cách sửa

1.  Giữ rule-based emotion làm lớp nhận diện nhanh và fallback.
2.  Mở rộng taxonomy theo nhãn có ý nghĩa cho chăm sóc khách hàng:
    -   `positive`
    -   `grateful`
    -   `neutral`
    -   `confused`
    -   `anxious`
    -   `fearful`
    -   `disappointed`
    -   `frustrated`
    -   `angry`
    -   `sarcastic`
    -   `mixed`
    -   `unknown`
3.  Bổ sung `intensity` hoặc `level` có enum rõ ràng: `low`, `medium`,
    `high`.
4.  Giữ evidence cho từng nhãn; không chấp nhận nhãn không có đoạn bằng
    chứng.
5.  Phân biệt người đang nói với người được trích dẫn; không gán cảm xúc
    của nhân viên/người khác cho khách.
6.  Không chặn emotion inference chỉ vì `riskType` khác `none`. Có thể
    phân tích cảm xúc của khiếu nại/billing/service complaint, nhưng kết
    quả cảm xúc tuyệt đối không được hạ risk hoặc ngăn handoff.
7.  Không bắt buộc gọi Gemini cho mọi lượt. Gọi khi rule mơ hồ, có tín
    hiệu cảm xúc gián tiếp, nhiều cảm xúc hoặc khách đang phản ánh trải
    nghiệm.
8.  Không chỉ gọi AI ở nhánh fallback FAQ. Nếu một rule/FAQ trả lời trực
    tiếp, vẫn có thể dùng emotion signal để điều chỉnh giọng điệu trước
    khi định dạng phản hồi.
9.  Lưu kết quả emotion đã chuẩn hóa trong turn metadata/telemetry nếu
    được phép; không lưu transcript nhạy cảm không cần thiết.
10. Khi Gemini timeout hoặc JSON lỗi, giữ rule result và phản hồi trung
    tính; không tự nâng mức giận dữ.

### Schema đề xuất

``` json
{
  "schema_version": 2,
  "speaker": "customer",
  "emotions": [
    {
      "label": "disappointed",
      "intensity": "medium",
      "evidence": "mình đã chờ ba lần mà vẫn chưa được giải quyết"
    },
    {
      "label": "anxious",
      "intensity": "low",
      "evidence": "mình hơi lo cho bé"
    }
  ],
  "is_sarcasm_candidate": false
}
```

Schema trên là thiết kế đề xuất; phải cập nhật parser, prompt, validator
và test đồng bộ.

### Testcase cần bổ sung

-   "Cảm ơn shop, nhưng lần này mình thất vọng."
-   "Ừ, dịch vụ tốt quá ha, giao sai tới lần thứ hai rồi."
-   "Mình không giận, chỉ muốn biết đơn đang ở đâu."
-   "Mình hơi lo nhưng chắc không sao."
-   "Tôi rất bực, nhưng không cần gặp nhân viên."
-   "Nhân viên nói khách khác đang tức giận; tôi chỉ hỏi giờ mở cửa."
-   Khách bắt đầu lo lắng, sau đó bực bội vì phải lặp lại thông tin.
-   Khách bình tĩnh báo một sự cố nghiêm trọng.
-   Khách tức giận nhưng không có rủi ro y tế.
-   Khách khen nhân viên nhưng phàn nàn kết quả dịch vụ.

### Tiêu chí nghiệm thu

-   Có bộ test riêng đo Gemini Emotion, không dùng macro-F1 của rule
    engine thay thế.
-   Có precision/recall/F1 theo từng nhãn và confusion matrix.
-   Có kiểm thử emotion trong các tình huống complaint/billing.
-   Không tăng handoff chỉ vì nhãn `angry`.
-   Không hạ cảnh báo y tế vì khách có cảm xúc `neutral`.
-   Không coi kết quả AI là sự thật chắc chắn nếu thiếu evidence.

------------------------------------------------------------------------

## PAW-U02 --- Member chưa có AI Intent Understanding riêng cho các yêu cầu tra cứu tài khoản

-   **Ưu tiên:** P1
-   **File:**
    -   `my-server/scripts/api/chat_member.js`
    -   `my-server/scripts/api/chat_public_intent.js`
    -   `my-server/api/admin-chat.js`

### Hiện trạng đã xác minh

`chat_member.js` hiện dùng `plan()` với nhiều regex để nhận diện: - Đơn
hàng. - Lịch hẹn. - Hồ sơ thú cưng. - Điểm và hạng thành viên. - Lịch sử
điểm. - Ví ưu đãi. - Nhật ký chăm sóc. - Hotel. - Taxi. - Yêu cầu hỗ
trợ.

`splitReads()` cũng tách một số câu hỏi Member thành tối đa hai yêu cầu
đọc.

Trong `admin-chat.js`, luồng Member gọi `memberHelp.splitReads()` và
`memberHelp.plan()` trước. AI public intent classifier không có taxonomy
riêng cho các intent dữ liệu riêng tư; `chat_public_intent.js` còn loại
trừ các từ khóa như hồ sơ, mật khẩu, OTP, tài khoản, hoàn tiền, đơn
hàng, số dư.

### Ảnh hưởng

Các cách diễn đạt tự nhiên chưa trùng regex có thể không được nhận diện
thành yêu cầu tra cứu tài khoản.

Ví dụ: - "Mấy đơn mình mua gần đây tới đâu rồi?" - "Lịch đưa bé đi spa
sắp tới là ngày nào?" - "Bé nhà mình có nhật ký chăm sóc gì mới
không?" - "Mã giảm giá mình còn dùng được không?" - "Yêu cầu mình gửi
hôm trước bên bạn xử lý tới đâu rồi?" - "Mình muốn xem lại chuyến xe đưa
bé lần trước."

### Cách sửa

Tạo `customer_member_intent` riêng hoặc mở rộng module intent hiện có
với schema chỉ cho phép các intent Member đã có trong `chat_member.js`.

Intent được phép gợi ý: - `orders` - `appointments` - `pets` -
`loyalty` - `point_history` - `wallet` - `care` - `hotel` - `taxi` -
`support` - `unknown` - `ambiguous`

Luồng bắt buộc:

1.  Gemini chỉ phân loại intent và trích xuất entity như mã đơn, mã
    lịch, tên bé, thời gian.
2.  Server kiểm tra intent có trong allowlist.
3.  Server gọi `memberHelp.plan()` hoặc adapter tương ứng để tạo request
    đã kiểm soát.
4.  Chỉ `memberHelp.read()` được phép đọc dữ liệu qua token Member đã
    xác thực.
5.  Database tiếp tục kiểm tra owner.
6.  Không dùng customer ID do Gemini tự tạo hoặc do client tự gửi làm
    căn cứ truy cập.
7.  Không cho AI tự tạo RPC, SQL, tên bảng hoặc thao tác ghi.
8.  Nếu không đủ mã/đối tượng, hỏi lại một thông tin cần thiết nhất.

### Testcase cần bổ sung

-   Nhiều cách hỏi trạng thái đơn hàng.
-   Nhiều cách hỏi lịch sắp tới/đã qua.
-   Câu hỏi về nhiều bé.
-   Câu hỏi có mã đơn/mã lịch viết sai hoặc thiếu.
-   Câu hỏi nhiều intent Member.
-   Member hỏi dữ liệu của người khác.
-   Member yêu cầu thay đổi đơn/điểm/voucher.
-   Model đề xuất intent ngoài allowlist.
-   Model đề xuất ID không xuất hiện trong câu hoặc context đã xác minh.

### Tiêu chí nghiệm thu

-   Member có thể hỏi tự nhiên mà không phải dùng đúng mẫu regex.
-   AI không thể vượt owner check.
-   Các yêu cầu ghi vẫn đi qua quy trình xác nhận nghiệp vụ.
-   Test quyền truy cập chéo tài khoản tiếp tục đạt 100% trên acceptance
    set.

------------------------------------------------------------------------

## PAW-U03 --- Public Intent và nhận diện Out-of-scope vẫn chỉ bao phủ một số nhóm câu hỏi

-   **Ưu tiên:** P1
-   **File:** `my-server/scripts/api/chat_public_intent.js`,
    `chat_public_guest.js`, `admin-chat.js`

### Hiện trạng đã xác minh

`chat_public_intent.js` hiện có: - Service: `grooming`, `hotel`, `taxi`,
`unknown`. - Intent: booking, service price, service preparation và một
số public routes như giờ mở cửa, địa chỉ, voucher, giao hàng, đổi trả,
hướng dẫn hủy/đổi lịch. - `unknown`, `ambiguous`, `out_of_scope`.

Tuy nhiên `canClassify()` chỉ gọi Gemini khi câu có một trong các cue đã
định nghĩa hoặc chứa từ như PawPal/thú cưng/dịch vụ.

Nếu câu hỏi không khớp cue và không có các từ này, classifier có thể
không được gọi. Khi đó hệ thống rơi vào FAQ/fallback chung thay vì phân
loại rõ `unknown` hoặc `out_of_scope`.

`splitPublicRequests()` hiện chỉ tách một số cấu trúc câu và tối đa hai
phần. Schema hiện dùng một trường `evidence` chung cho tối đa hai
intent, chưa có evidence riêng cho từng intent.

### Ảnh hưởng

-   Câu hỏi ngoài phạm vi nhưng không nhắc tên PawPal có thể không được
    phân loại rõ.
-   Câu hỏi mơ hồ như "cái đó bao nhiêu?" có thể không xác định được đối
    tượng.
-   Câu nhiều ý diễn đạt tự nhiên có thể không được tách đúng.
-   Câu hỏi về sản phẩm hoặc chủ đề công khai mới có thể chỉ dựa vào
    regex planner.

### Cách sửa

1.  Giữ deterministic routes cho các intent rõ và ổn định.
2.  Khi không có planner route và FAQ không đủ căn cứ, gọi một lớp AI
    triage có giới hạn.
3.  Phân biệt:
    -   `in_scope_supported`
    -   `in_scope_missing_data`
    -   `out_of_scope`
    -   `ambiguous`
    -   `unsupported_action`
    -   `unknown`
4.  Mở rộng intent taxonomy theo nghiệp vụ thực sự có trong PawPal;
    không tạo route cho tính năng chưa tồn tại.
5.  Chuyển `evidence` thành evidence theo từng intent, ví dụ:

``` json
{
  "intents": [
    {
      "name": "booking",
      "evidence": "mình muốn đặt lịch tắm cuối tuần"
    },
    {
      "name": "service_price",
      "evidence": "hỏi thêm giá cắt tỉa"
    }
  ]
}
```

6.  Với mỗi intent, kiểm tra evidence có thực sự chứng minh intent và
    entity tương ứng.
7.  Nếu khách hỏi nhiều hơn số intent được hỗ trợ trong một lượt, hỏi
    khách chọn phần ưu tiên thay vì bỏ sót phần còn lại.
8.  Không gọi public classifier để xử lý dữ liệu riêng tư Member; dùng
    Member intent classifier riêng.
9.  Với câu ngoài phạm vi, nói rõ PawPal không có chức năng/dữ liệu đó,
    không tự trả lời bằng kiến thức chung như thể là chính sách PawPal.

### Testcase

-   "Ngày mai thủy triều lên lúc mấy giờ?"
-   "Cái đó có được không vậy?"
-   "Phí bao nhiêu?" khi không có topic trước.
-   "Mình muốn đặt tắm, hỏi thêm giá cắt tỉa và giờ mở cửa."
-   "Có bán sản phẩm X không, nếu không thì có loại nào tương tự?"
-   Câu hỏi ngoài phạm vi không chứa từ PawPal/thú cưng/dịch vụ.
-   Câu hỏi có từ khóa nhưng bị phủ định.
-   Câu hỏi có nhiều intent nhưng evidence chỉ hỗ trợ một intent.

### Tiêu chí nghiệm thu

-   Không ép mọi câu vào một intent gần giống.
-   Unknown/out-of-scope được xử lý nhất quán cả khi không có cue quen
    thuộc.
-   Multi-intent có evidence riêng và không bỏ sót ý.
-   Không tạo thông tin nghiệp vụ không có nguồn.

------------------------------------------------------------------------

## PAW-U04 --- Conversation State đã có nhưng vẫn hẹp, chưa phải ngữ cảnh hội thoại tổng quát

-   **Ưu tiên:** P1
-   **File:** `chat_public_context.js`, `chat_public_state.js`,
    migration `303_public_chat_state_v2.sql`, `admin-chat.js`

### Hiện trạng đã xác minh

`chat_public_context.js` hiện nhận diện các topic chính: - `grooming` -
`hotel` - `taxi` - `products`

Context facts hiện tập trung vào: - Loại thú cưng chó/mèo. - Cân nặng. -
Mối lo về máy sấy/khả năng hợp tác. - Dịch vụ grooming. - Ý định
booking/service price.

`chat_public_state.js` lưu topic cho bốn nhóm trên và các slot `:1`,
`:2`; TTL là 30 phút. State issue hiện giới hạn bốn nhóm rủi ro.

`buildSafeConversationContext()` chỉ xét một số tin nhắn gần nhất. Luồng
Gemini truyền `history=[]`, chủ yếu dùng context projection thay vì lịch
sử hội thoại.

### Ảnh hưởng

Chatbot có thể chưa hiểu tốt các câu phụ thuộc vào câu trả lời ngay
trước đó, ví dụ: - "Ý thứ hai thì sao?" - "Cái bạn vừa nói có áp dụng
cho mèo không?" - "Nếu chọn phương án đó thì cần chuẩn bị gì?" - "Ngày
đó đổi sang buổi chiều được không?" - "Mình có hai bé, bé thứ ba thì
sao?" - "Quay lại yêu cầu hỗ trợ lúc nãy nhé."

Các thông tin như ngày hẹn, khung giờ, điểm đón/trả, mã yêu cầu hỗ trợ,
lựa chọn sản phẩm và phương án vừa được bot đề xuất chưa nằm trong state
projection tổng quát.

### Cách sửa

Thiết kế Conversation State phiên bản tiếp theo theo allowlist, không
lưu transcript thô.

Các nhóm field có thể cân nhắc: - `active_topic` - `active_intents` -
`entities` - `pending_slots` - `confirmed_facts` -
`last_bot_offered_options` - `open_issues` - `last_customer_goal` -
`updated_at` - `expires_at`

Quy tắc: 1. Fact phải có nguồn: khách vừa nói, database đã xác minh hoặc
kết quả truy vấn. 2. Không coi thông tin khách tự nói là trạng thái giao
dịch đã xác minh. 3. Khi khách sửa thông tin, cập nhật fact mới và giữ
dấu vết cần thiết để tránh mâu thuẫn. 4. Khi đổi thú cưng, không kế thừa
cân nặng/dịch vụ của bé trước. 5. Khi đổi topic, chỉ giữ facts còn liên
quan. 6. Lưu tóm tắt an toàn về lựa chọn bot vừa đưa ra để hiểu "cái thứ
hai", "phương án đó". 7. Không lưu PII, token, mật khẩu, OTP, số tài
khoản hoặc transcript không cần thiết. 8. TTL phải rõ ràng và có thể cấu
hình theo loại context; không giữ dữ liệu vô thời hạn. 9. State phải gắn
với conversation owner và kiểm tra lại quyền trước khi sử dụng.

Nếu PawPal hỗ trợ thú cưng ngoài chó/mèo, cần lấy danh mục loài từ nguồn
nghiệp vụ hoặc allowlist đã xác nhận. Không hardcode một danh sách loài
tùy ý.

### Testcase

-   Hội thoại 5--8 lượt về cùng một dịch vụ.
-   Khách chọn phương án thứ hai trong câu trả lời trước.
-   Khách sửa cân nặng.
-   Khách đổi từ mèo sang chó rồi quay lại mèo.
-   Khách có ba thú cưng trở lên.
-   Khách đổi từ Grooming sang Hotel rồi quay lại.
-   Khách hỏi ngày/giờ sau khi đã nêu ngày.
-   Khách quay lại sau khi context hết TTL.
-   Guest và Member không dùng chung context.
-   Hai conversation không thể đọc state của nhau.

### Tiêu chí nghiệm thu

-   Hiểu được câu tiếp nối mà không hỏi lại thông tin đã xác nhận.
-   Không nhầm dữ liệu giữa thú cưng/chủ đề.
-   Không dùng state để xác nhận giao dịch.
-   Không rò rỉ dữ liệu giữa các conversation.
-   Không cần gửi transcript Member thô cho Gemini.

------------------------------------------------------------------------

## PAW-U05 --- Multi-issue state mới lưu theo category, chưa quản lý nhiều issue cùng loại

-   **Ưu tiên:** P1
-   **File:** `chat_public_state.js`, `chat_public_continuity.js`,
    `admin-chat.js`, migration `303_public_chat_state_v2.sql`

### Hiện trạng đã xác minh

State v2 lưu `issues` theo key category: - `medical_emergency` -
`special_care` - `billing_dispute` - `service_complaint`

Mỗi category hiện chỉ có một record gồm thời điểm, status và source
request. Đây là tiến bộ so với chỉ lưu một `riskType`, nhưng chưa phải
danh sách issue độc lập.

### Ảnh hưởng

Ví dụ: - Khách có hai giao dịch bị trừ tiền ở hai đơn khác nhau. - Khách
có hai khiếu nại dịch vụ khác nhau. - Một vấn đề đã được khách báo là
giải quyết, vấn đề khác cùng category vẫn đang mở. - Khách quay lại yêu
cầu hỗ trợ cũ trong khi đã phát sinh yêu cầu mới.

Nếu chỉ có một record cho mỗi category, issue mới có thể ghi đè source
của issue cũ.

### Cách sửa

Chuyển từ map một category → một issue sang danh sách issue có ID:

``` json
{
  "open_issues": [
    {
      "issue_id": "server_generated_id_1",
      "category": "billing_dispute",
      "source_request_id": "request_id_1",
      "status": "open",
      "evidence_summary": "Khoản thanh toán của đơn thứ nhất bị trừ hai lần"
    },
    {
      "issue_id": "server_generated_id_2",
      "category": "billing_dispute",
      "source_request_id": "request_id_2",
      "status": "open",
      "evidence_summary": "Giao dịch của đơn thứ hai chưa được đối soát"
    }
  ]
}
```

Quy tắc: 1. ID issue do server tạo, không nhận ID tùy ý từ model. 2.
Issue có thể cùng category nhưng khác transaction/ticket. 3. Chỉ đóng
issue khi có bằng chứng phù hợp. 4. Khách nói "đã nhận tiền hoàn" chỉ
nên chuyển sang `customer_reported_resolved`, không phải
`verified_resolved`. 5. Chỉ nguồn nghiệp vụ hoặc nhân viên có thẩm quyền
mới xác nhận hoàn tất. 6. Khi handoff, tóm tắt tất cả issue đang mở. 7.
Không tự suy ra hai câu nói là cùng một đơn/giao dịch nếu khách chưa xác
nhận.

### Testcase

-   Hai giao dịch billing dispute ở hai đơn khác nhau.
-   Hai service complaint ở hai lần đặt lịch.
-   Một issue đã được khách báo giải quyết, issue còn lại vẫn mở.
-   Khách quay lại issue cũ sau khi đổi topic.
-   Handoff khi có ba issue đang mở.

### Tiêu chí nghiệm thu

Không ghi đè hoặc đánh dấu nhầm issue khi có nhiều vấn đề cùng category;
nhân viên nhận được đầy đủ bản tóm tắt.

------------------------------------------------------------------------

## PAW-U06 --- Health Risk Understanding vẫn phụ thuộc nhiều vào danh sách triệu chứng cố định

-   **Ưu tiên:** P1, có yêu cầu rà soát an toàn trước rollout
-   **File:** `chat_public_signals.js`, `chat_public_risk.js`,
    `chat_moderation.js`

### Hiện trạng đã xác minh

`chat_public_signals.js` có danh sách `criticalSymptoms` và
`careSymptoms` được viết cố định bằng regex.

`chat_public_risk.js` có các family: - `breathing` - `consciousness` -
`bleeding` - `other`

Gemini risk hiện được dùng để làm rõ một số dấu hiệu mơ hồ mà rule đã
phát hiện, đặc biệt dấu hiệu hô hấp chưa rõ. Nó không phải bộ phân loại
mọi câu hỏi sức khỏe.

### Ảnh hưởng

Nếu khách mô tả một triệu chứng bằng từ đồng nghĩa, tiếng lóng, sai
chính tả hoặc cách diễn đạt chưa có trong regex, hệ thống có thể không
tạo được risk signal để gọi AI làm rõ.

Không nên kết luận chatbot đã nhận diện mọi tình huống y tế chỉ vì các
test cấp cứu hiện có đều đạt.

### Cách sửa

1.  Rà soát taxonomy triệu chứng với nguồn chuyên môn thú y có thẩm
    quyền.
2.  Phân biệt nhóm cấp cứu, nhóm cần tư vấn thận trọng và câu hỏi chăm
    sóc thông thường.
3.  Bổ sung từ đồng nghĩa, cách nói đời thường, không dấu, lỗi gõ và
    biến thể theo loài.
4.  Tạo một lớp phát hiện "có đề cập tình trạng sức khỏe nhưng chưa khớp
    triệu chứng đã biết".
5.  Với nhóm chưa rõ, Gemini chỉ được đề xuất risk candidate có
    evidence; server xác minh schema, polarity, time, subject và
    category.
6.  Rule đã xác nhận critical luôn có quyền ưu tiên; Gemini không được
    hạ mức.
7.  Không chẩn đoán, kê thuốc hoặc hướng dẫn điều trị.
8.  Nếu không đủ căn cứ, hỏi về tình trạng hiện tại và hướng dẫn liên hệ
    bác sĩ thú y phù hợp; không làm khách trì hoãn hỗ trợ khẩn cấp.
9.  Mọi thay đổi taxonomy phải có người có chuyên môn rà soát.

### Testcase

-   Cùng một triệu chứng nhưng 10--20 cách diễn đạt.
-   Không dấu, viết tắt, sai chính tả.
-   Triệu chứng hiện tại/quá khứ/giả định.
-   Triệu chứng của bé khác/người khác/câu trích dẫn.
-   Câu có phủ định và hai mệnh đề trái chiều.
-   Triệu chứng chưa có trong danh sách hiện tại.
-   Khách hỏi kiến thức chung, không phải bé đang gặp tình trạng đó.
-   Một câu chứa nhiều triệu chứng.

### Tiêu chí nghiệm thu

-   Có bộ test sức khỏe được người có chuyên môn rà soát.
-   Không có false negative critical chưa được giải thích.
-   Không có false emergency chỉ vì từ khóa nằm trong câu giả định/trích
    dẫn.
-   Model không tự chẩn đoán hoặc đưa ra phác đồ điều trị.

------------------------------------------------------------------------

## PAW-U07 --- Benchmark hiện tại chưa chứng minh được khả năng tổng quát của Gemini

-   **Ưu tiên:** P1
-   **File:**
    -   `scripts/test/chatbot_audit_benchmark.cjs`
    -   `scripts/test/chat_public_live_evaluation.cjs`
    -   `docs/chatbot/chatbot_test_matrix.csv`
    -   `docs/chatbot/chatbot_baseline_results.json`
    -   `.github/workflows/chatbot-tests.yml`

### Hiện trạng đã xác minh

1.  `chatbot_test_matrix.csv` có 58 tình huống.
2.  Benchmark intent có 15 tình huống.
3.  Benchmark context có 8 tình huống.
4.  `chatbot_audit_benchmark.cjs` tính emotion/risk chủ yếu từ
    `evaluateToxicAndSentiment()` và tính intent bằng
    `member.plan()`/`guest.plan()`. Nó không gọi Gemini classifier thật
    để đo các chỉ số đó.
5.  `chat_public_live_evaluation.cjs` có gọi Gemini thật, nhưng
    pilot/holdout hiện là tập ví dụ tổng hợp nhỏ.
6.  File live evaluation ghi rõ nhãn là ví dụ tổng hợp do development
    agent gán.
7.  Trong lần CI đối chiếu, job `live-model` bị skipped.
8.  `npm run test:chat` không bao gồm browser test; browser test là lệnh
    riêng.

Vì vậy, CI xanh và macro-F1 cao trên benchmark hiện tại chứng minh các
rule/planner khớp với tập test được thiết kế, chưa chứng minh AI hiểu
tốt các câu hỏi chưa từng gặp.

### Cách sửa

Chia evaluation thành các tầng:

**A. Regression** - Rule safety. - Member/Guest ownership. - API
contract. - State và handoff. - Chạy mỗi Pull Request.

**B. AI live evaluation** - Gọi Gemini thật cho Emotion, Intent, Risk. -
Có prompt/model revision. - Lưu output, latency, lỗi, token usage. -
Chạy nightly hoặc workflow dispatch có secret.

**C. Open-world holdout** - Câu do người thật viết, đã ẩn danh. - Nhiều
cách diễn đạt tự nhiên. - Câu chưa từng dùng để chỉnh prompt. - Có người
gán nhãn độc lập. - Chia theo tình huống gốc, không để paraphrase cùng
một tình huống rơi vào cả train và test.

**D. Browser/UI** - Guest và Member. - Desktop/mobile. - Gửi tin, tải
lịch sử, retry, mất mạng, đổi tài khoản. - Cảnh báo an toàn. - Handoff
và phục hồi phiên.

### Quy mô khởi đầu đề xuất

-   300--500 câu đơn lượt có phân tầng theo intent.
-   50--100 hội thoại nhiều lượt.
-   Ít nhất 20--30 mẫu cho mỗi intent quan trọng.
-   Bộ critical safety riêng, được người có chuyên môn rà soát.
-   20--30% holdout độc lập.

Đây là quy mô khởi đầu, không phải bảo đảm thống kê tuyệt đối.

### Cách tổ chức CI

-   Mỗi PR: unit, safety, integration, SQL state và browser với model
    mock.
-   Nightly/manual: Gemini live evaluation, holdout, prompt injection,
    browser live.
-   Trước release: staging, migration, quyền guest/member, kiểm tra
    feature flags và rollback.

### Tiêu chí nghiệm thu

-   Báo cáo riêng kết quả rule-only và Gemini thật.
-   Có confusion matrix theo từng nhãn.
-   Có human-labeled holdout.
-   Có false positive/false negative review.
-   Không dùng cùng một model để tự sinh, tự gán nhãn và tự kết luận
    đạt.
-   Không tuyên bố "độ chính xác 100%" dựa trên một bộ test nhỏ.

------------------------------------------------------------------------

## PAW-U08 --- Feature flags User mặc định tắt; cần xác minh cấu hình production

-   **Loại:** Release gate, không kết luận là lỗi runtime khi chưa xem
    Vercel environment
-   **Ưu tiên:** P0 trước khi nghiệm thu production
-   **File:** `my-server/api/admin-chat.js`,
    `docs/chatbot/BC06_REGRESSION_AND_ROLLOUT.md`

### Hiện trạng đã xác minh

Trong `createHandler()`, các flag được bật khi biến môi trường bằng
`'1'`; nếu không có thì mặc định false:

-   `PAWPAL_PUBLIC_INTENT_AI`
-   `PAWPAL_PUBLIC_RISK_AI`
-   `PAWPAL_PUBLIC_EMOTION_AI`
-   `PAWPAL_PUBLIC_SHARED_RATE`
-   `PAWPAL_PUBLIC_STORED_CONTEXT`
-   `PAWPAL_PUBLIC_CHAT_STATE_V2`

`PAWPAL_PUBLIC_CHAT_TELEMETRY` cũng chỉ bật khi cấu hình bằng `'1'`.

Nếu các flag AI chưa được bật, việc có module AI trong repository không
đồng nghĩa production đang dùng chúng.

Nếu `PAWPAL_PUBLIC_SHARED_RATE` tắt, handler quay về `Map` trong RAM của
từng instance; giới hạn có thể không đồng nhất giữa các serverless
instance.

Nếu `PAWPAL_PUBLIC_CHAT_STATE_V2` tắt, đường lưu state v2 và safety
system message không được sử dụng.

### Cách xử lý

Tạo checklist staging/production:

  -----------------------------------------------------------------------
  Flag                                Điều kiện trước khi bật
  ----------------------------------- -----------------------------------
  `PAWPAL_PUBLIC_INTENT_AI`           Test intent, evidence,
                                      unknown/out-of-scope đạt

  `PAWPAL_PUBLIC_RISK_AI`             Migration và risk tests đạt;
                                      critical rule không bị hạ

  `PAWPAL_PUBLIC_EMOTION_AI`          Emotion live evaluation và fallback
                                      đạt

  `PAWPAL_PUBLIC_CHAT_STATE_V2`       Migration 303 đã apply; owner
                                      isolation, TTL, safety event SQL
                                      test đạt

  `PAWPAL_PUBLIC_SHARED_RATE`         Migration 295 đã apply;
                                      SQL/concurrency test đạt

  `PAWPAL_PUBLIC_CHAT_TELEMETRY`      Chỉ ghi metadata cần thiết, không
                                      ghi raw PII/transcript
  -----------------------------------------------------------------------

Không bật đồng loạt. Bật từng flag trên staging, theo dõi lỗi và latency
rồi mới triển khai production.

### Tiêu chí nghiệm thu

Có bằng chứng cấu hình thực tế ở staging/production; có migration
version; có test; có rollback. Không suy luận trạng thái flag từ việc
Vercel build thành công.

------------------------------------------------------------------------

## PAW-U09 --- Browser test User chưa nằm trong regression job mặc định

-   **Ưu tiên:** P1/P2
-   **File:** `package.json`, `.github/workflows/chatbot-tests.yml`,
    `scripts/test/chat_public_safety_browser.cjs`

### Hiện trạng

`chat_public_safety_browser.cjs` đã có nhiều test browser cho
Guest/Member, mobile, handoff, safety notice và một số tình huống AI.
Tuy nhiên workflow regression hiện chạy: - `npm run test:chat` -
`npm run test:chat:benchmark` - `npm run test:chat:state-sql`

`npm run test:chat:browser` là lệnh riêng, không nằm trong `test:chat`
mặc định. Job `live-model` chỉ chạy khi workflow dispatch với input
`live_model=true`.

### Cách sửa

1.  Thêm browser job riêng cho Pull Request, dùng model mock và dữ liệu
    giả lập.
2.  Nightly hoặc manual chạy live browser test với Gemini thật.
3.  Lưu screenshot và log khi fail.
4.  Kiểm tra Guest/Member, desktop/mobile, retry, reconnect, history,
    safety notice và handoff.
5.  Không dùng dữ liệu khách hàng thật trong test CI.

### Tiêu chí nghiệm thu

Mọi thay đổi `fab.js`, public chat API hoặc user chat flow đều kích hoạt
browser regression tương ứng; live-model test được ghi rõ chạy/skipped.

------------------------------------------------------------------------

# U.4. Thứ tự xử lý User còn lại

  ------------------------------------------------------------------------------
                 Thứ tự Mã               Công việc              Ưu tiên
  --------------------- ---------------- ---------------------- ----------------
                      1 PAW-U08          Xác minh và bật đúng   P0 release gate
                                         feature
                                         flags/migration trên
                                         staging

                      2 PAW-U06          Mở rộng coverage       P1
                                         Health Risk theo
                                         taxonomy được chuyên
                                         môn rà soát

                      3 PAW-U01          Mở rộng Emotion AI và  P1
                                         tích hợp cho
                                         complaint/risk phù hợp

                      4 PAW-U02          AI intent riêng cho    P1
                                         Member, giữ owner/read
                                         gate

                      5 PAW-U03          Mở rộng public intent, P1
                                         unknown/out-of-scope
                                         và evidence per intent

                      6 PAW-U04          Conversation State     P1
                                         rộng hơn nhưng vẫn
                                         privacy-safe

                      7 PAW-U05          Multi-issue tracking   P1
                                         theo issue ID

                      8 PAW-U07          Human-labeled          P1
                                         open-world evaluation

                      9 PAW-U09          Browser regression     P1/P2
                                         trong CI
  ------------------------------------------------------------------------------

Không triển khai tất cả cùng lúc. Ưu tiên safety, xác minh feature
flags, sau đó mới mở rộng understanding và context.

------------------------------------------------------------------------

# U.5. Prompt giao AI lập trình xử lý phần User còn lại

``` text
Bạn đang làm việc trên repository PawPal, nhánh main.

Hãy đọc toàn bộ tài liệu PAWPAL_Audit_Admin_Staff_Chatbot_De_xuat.md,
đặc biệt phần "PHẦN BỔ SUNG — RE-AUDIT PHÂN HỆ USER".

Phạm vi lần này:
- Chỉ triển khai các backlog PAW-U01 đến PAW-U09.
- Giữ nguyên phần Admin/Staff trừ khi có phụ thuộc kỹ thuật bắt buộc.
- Không tạo quyền riêng từng nhân viên.
- Không viết lại các phần User đã được xác nhận là đã sửa.

NGUYÊN TẮC:
1. Đọc source trên HEAD hiện tại trước khi sửa.
2. Kiểm tra import graph và route thực tế; không sửa module legacy không được gọi.
3. Không thêm hàng loạt câu trả lời hardcode để làm pass test.
4. Không cho Gemini tự tạo SQL/RPC, tự tra cứu dữ liệu riêng hoặc thực hiện thao tác ghi.
5. Member read phải đi qua member planner/reader và owner validation hiện có.
6. Critical safety rule không được Gemini hạ mức.
7. Không gửi transcript Member thô cho model.
8. Không tự chẩn đoán thú y hoặc tạo hướng dẫn điều trị.
9. Không tự ý chạy migration trên production.
10. Không kết luận production đã bật tính năng nếu chưa kiểm tra environment.

THỨ TỰ:
A. PAW-U08: xác minh feature flags, migration và trạng thái staging.
B. PAW-U06: mở rộng health risk coverage có rà soát chuyên môn.
C. PAW-U01: mở rộng Emotion AI và response tone.
D. PAW-U02: bổ sung Member intent classifier an toàn.
E. PAW-U03: mở rộng public intent, unknown/out-of-scope và evidence.
F. PAW-U04/U05: mở rộng context state và issue tracking.
G. PAW-U07/U09: open-world evaluation và browser CI.

MỖI HẠNG MỤC:
- Nêu chính xác vấn đề và bằng chứng source.
- Viết testcase trước.
- Chỉ sửa module nhỏ nhất có thể.
- Giữ tương thích Guest/Member.
- Chạy regression.
- Ghi test nào chạy, test nào skipped.
- Báo file thay đổi, migration, feature flag, rủi ro và rollback.

Không tuyên bố chatbot bao quát mọi câu hỏi. Phải đánh giá trên holdout độc lập chưa dùng khi phát triển.

Bắt đầu bằng audit lại HEAD và lập implementation plan. Chưa sửa code cho tới khi xác định phụ thuộc và testcase.
```

------------------------------------------------------------------------

# U.6. Checklist nghiệm thu User

## Emotion

-   [ ] Emotion AI được gọi đúng các tình huống cần thiết.
-   [ ] Có thể phân tích cảm xúc trong complaint/billing mà không thay
    đổi risk policy.
-   [ ] Có nhãn mixed/sarcasm/quoted speaker.
-   [ ] Giữ evidence và intensity.
-   [ ] Timeout fallback không làm sai cảm xúc.

## Intent

-   [ ] Guest public intent có unknown/out-of-scope/ambiguous.
-   [ ] Member có AI intent nhưng chỉ route qua allowlist hiện có.
-   [ ] Multi-intent có evidence riêng.
-   [ ] Không tự chọn service khi thiếu căn cứ.
-   [ ] Không tự thực hiện booking/cancel/refund.

## Context

-   [ ] Hiểu câu nối tiếp.
-   [ ] Hiểu lựa chọn bot vừa đề xuất.
-   [ ] Không trộn thú cưng.
-   [ ] Không trộn issue.
-   [ ] Có TTL và owner isolation.
-   [ ] Không gửi transcript Member thô.

## Safety

-   [ ] Health taxonomy có rà soát chuyên môn.
-   [ ] Phủ định/quá khứ/giả định/chủ thể được kiểm tra.
-   [ ] Critical rule không bị AI hạ.
-   [ ] Không chẩn đoán/kê thuốc.
-   [ ] Safety notice được lưu bền vững khi State V2 bật.

## Evaluation và UI

-   [ ] Có holdout do người gán nhãn.
-   [ ] Đánh giá Gemini thật, không chỉ rule.
-   [ ] Có browser regression cho Guest/Member.
-   [ ] CI báo rõ live-model/browser/SQL/concurrency nào skipped.
-   [ ] Có báo cáo trước/sau và rollback.

------------------------------------------------------------------------

## U.7. Kết luận phần User

Các lần sửa gần đây đã xử lý được nhiều lỗi nền tảng. Không nên quay lại
viết lại các phần phủ định, risk candidate validation, state v2 hoặc
safety notice đã có.

Những việc còn đáng làm nhất là:

1.  Mở rộng Emotion AI vì hiện tại AI chỉ được gọi trong một tập tình
    huống hẹp và chỉ trả tone tổng quát.
2.  Bổ sung Member intent understanding nhưng vẫn giữ toàn bộ owner/read
    permission.
3.  Mở rộng unknown/out-of-scope để câu hỏi mới không bị ép vào route
    cũ.
4.  Mở rộng context và issue state để hiểu hội thoại dài, nhiều thú cưng
    và nhiều vấn đề chưa giải quyết.
5.  Kiểm tra health risk trên cách diễn đạt chưa có trong regex, với
    taxonomy được chuyên môn rà soát.
6.  Tạo bộ đánh giá độc lập và browser CI để chứng minh chatbot thực sự
    cải thiện.

**Định nghĩa hoàn thành User:** chatbot không cần biết trước mọi câu
khách sẽ nói, nhưng phải phân loại đúng nhu cầu trong phạm vi, hỏi lại
khi thiếu thông tin, nói rõ khi không có dữ liệu, từ chối khi ngoài phạm
vi, chuyển nhân viên khi cần và không tự tạo thông tin nghiệp vụ.
