# Kiểm thử và triển khai chatbot khách hàng

Bản kiểm tra dùng widget PawPal thật, gateway khách hàng cục bộ, phiên hội thoại giả lập, dữ liệu tư vấn công khai của Supabase và Gemini thật. Lượt thử này chỉ đọc dữ liệu công khai cần cho kịch bản. Tìm FAQ dùng một tập giới hạn từ Supabase. Tin nhắn và tài khoản thử nghiệm nằm trong bộ nhớ của máy kiểm thử.

## Phản biện từ màn hình khách hàng

- Câu hỏi nối tiếp về máy sấy từng mở đầu bằng cùng một lời đồng cảm. Chatbot giờ gửi ngữ cảnh đã rút gọn về dịch vụ và nỗi lo, rồi đi thẳng vào phương án khi nhân viên không thể tiếp tục an toàn. Gemini gợi ý nói cụ thể hơn về việc dừng quy trình. Bản sửa giữ đúng phạm vi FAQ đã xác nhận là nhân viên trao đổi với khách về phương án tiếp theo.
- Với câu hỏi thứ ba “Phương án tiếp theo là gì?”, chatbot nhớ bé sợ máy sấy và gợi ý khách hỏi nhân viên xem có thể điều chỉnh bước sấy cho bé. Lượt này dùng FAQ đã xác nhận. Chrome chỉ gọi Gemini ở hai lượt đầu. Hai ảnh có đoạn chồng nhau để đọc đủ câu hỏi mở đầu và lượt trả lời cuối. [Ảnh từ câu hỏi đầu](audit-evidence/noi-mach-phuong-an-spa-dau.png) · [Ảnh câu hỏi nối tiếp](audit-evidence/noi-mach-phuong-an-spa.png)
- Câu vừa đặt lịch tắm vừa hỏi giá cắt tỉa từng hiển thị ba liên kết và dải cân nặng nội bộ. Chatbot giờ tách giá cắt tỉa từ danh mục khỏi phần hướng dẫn đặt lịch tắm. Màn hình chỉ có một liên kết đặt lịch.
- Câu nói tự nhiên “làm gọn bộ lông” được Gemini phân loại trước. Một lượt thử cho thấy Gemini có thể trích đúng cụm “phí bao nhiêu” mà giao diện vẫn hiện bảng giá tắm. Bản sửa dùng cả câu hỏi để chọn gói cắt tỉa sau khi xác thực kết quả phân loại. Màn hình cuối hiển thị đúng gói 380.000 đ, khoảng 120 phút, theo danh mục tại lúc thử.
- Đầu ra lỗi của Gemini được thử riêng bằng dữ liệu giả lập. Trình duyệt giữ nội dung để khách gửi lại, và phần trả lời đang soạn không hiện cho khách khi chưa kiểm tra và lưu thành công.
- Nếu lời mô tả gián tiếp chưa đủ rõ, Gemini chỉ phân tích dấu hiệu trong tin nhắn đã che dữ liệu nhạy cảm. Khi đầu ra hợp lệ, hệ thống dùng nhóm dấu hiệu để hỏi lại cụ thể. Khi Gemini lỗi hoặc hết thời gian, hệ thống vẫn hiển thị hướng dẫn an toàn theo điều kiện. Ca đang có dấu hiệu cấp cứu đi thẳng vào hướng dẫn. [Ảnh khách vãng lai trên điện thoại](audit-evidence/hoi-lai-khi-chua-ro.png)
- Khi thành viên đang chờ và báo dấu hiệu cấp cứu, khung chat hiển thị “Lưu ý an toàn từ PawPal” ngay dưới tin nhắn đã gửi. Cảnh báo giữ đúng vị trí khi tải lại trong cùng tab. Trạng thái trên đầu khung vẫn là “Đang chờ nhân viên”. [Ảnh cảnh báo trong lúc chờ](audit-evidence/canh-bao-khi-cho-nhan-vien.png)
- Với câu hỏi nối tiếp “Bé 7kg thì sao?”, chatbot giữ loại thú cưng và dịch vụ cắt tỉa, dùng cân nặng mới để tra lại danh mục. Nếu có một gói khớp, bot báo gọn giá, thời lượng và liên kết trên tên gói. Trường hợp một câu đưa hai mức cân nặng, chatbot hỏi khách xác nhận. [Ảnh giá sau khi đổi cân nặng](audit-evidence/noi-mach-doi-can-nang.png)

## Kết quả cục bộ

- 120 kiểm thử Node đạt. Chrome kiểm tra các tình huống sức khỏe, khách yêu cầu gặp nhân viên, tách phiên khách và thành viên, và lỗi đầu ra. Vòng thử bốn kịch bản đọc dữ liệu tư vấn công khai, chạy lần lượt với năm lượt gọi Gemini. Khóa cấu hình cho lượt chạy này trả lời thành công.
- Ảnh trước khi chỉnh câu chữ nằm trong `artifacts/chatbot-audit-live/review`. Ảnh cuối và nội dung lấy từ những tin nhắn đã hiển thị nằm trong `artifacts/chatbot-audit-live/after`. Hai lượt của khách vãng lai vẫn nhắc cùng một chính sách khi hỏi hai biến thể của cùng tình huống. Ở lượt hai, chatbot vào thẳng điều kiện và bước tiếp theo.
- Migration 295 và 296 đã áp dụng và hoàn tác thành công trên PostgreSQL nhúng. PostgreSQL 17 cục bộ với hai kết nối độc lập xác nhận đúng ngưỡng 10 lượt gửi trên hội thoại, 7 lượt bị giới hạn trong ca cạnh tranh, và yêu cầu gửi lại giữ đúng trạng thái. Phép thử này đo kết nối cơ sở dữ liệu cục bộ. Staging phân tán và pilot khách thực vẫn cần kiểm chứng.
- Lượt thử trên Chrome với hội thoại sức khỏe tổng hợp gửi ba tin lần lượt. Ca mơ hồ gọi Gemini một lần. Hai ca rõ ràng dùng quy tắc an toàn và hiển thị ngay sau khi xác nhận tin nhắn. [Nội dung hiển thị, thời gian và token của lượt thử](audit-evidence/pilot-suc-khoe.json)

## Phạm vi so với đề xuất

- Bản sửa xử lý phủ định và ngữ cảnh thời gian trong tín hiệu sức khỏe, tách cảm xúc khỏi mức độ rủi ro, thống nhất yêu cầu gặp nhân viên và giữ quyền theo tài khoản. Ca sức khỏe mơ hồ đủ điều kiện có thể dùng một lượt Gemini để chọn câu hỏi làm rõ. [Kết quả benchmark và cách tái lập](BC00_AUDIT_BASELINE.md)
- Đã kiểm thử ngữ cảnh nối tiếp, câu hỏi ghép giá và đặt lịch, lọc đầu ra trước khi hiển thị, và migration lưu ngữ cảnh cùng giới hạn lượt gửi. Các cờ mới mặc định tắt. Nghiệm thu với khách thực tế cần tập gán nhãn độc lập và pilot trên staging.

## Chạy kiểm thử

- `npm run test:chat` chạy kiểm thử Node ngoài môi trường Cloud.
- `npm run test:chat:browser` chạy Chrome với dữ liệu an toàn giả lập. `npm run test:chat:browser -- --live` chạy lần lượt các cuộc chat giả lập với Gemini thật và dữ liệu tư vấn công khai. Dùng `PAWPAL_PLAYWRIGHT_MODULE` nếu Playwright được cài ngoài thư mục dự án. Kết quả ảnh và lời đáp hiển thị được lưu vào thư mục `PAWPAL_CHAT_SCREENSHOTS` khi có cấu hình.
- `npm run test:chat:sql` chạy migration và rollback bằng PostgreSQL nhúng. Dùng `PAWPAL_PGLITE_MODULE` khi PGlite được cài ngoài thư mục dự án. Phép thử này kiểm tra logic tuần tự trên một kết nối.
- `npm run test:chat:concurrent` chạy cạnh tranh trên PostgreSQL cục bộ bằng hai kết nối. Cài `embedded-postgres@17.12.0-beta.19` ngoài repo, trỏ `PAWPAL_PG_MODULE_ROOT` đến thư mục cài. Tiến trình PostgreSQL chỉ mở ở địa chỉ loopback và được dừng sau khi thử.
- `npm run test:chat:benchmark` chạy lại phép so sánh từ commit baseline. Đặt `PAWPAL_CHAT_BENCHMARK_OUTPUT` để lưu báo cáo chi tiết. `npm run test:chat:browser -- --live --risk-pilot` thử ba tình huống sức khỏe trên Chrome với hạn mức một lượt Gemini.

## Bật theo từng bước trong staging

1. Chạy migration `295_public_chat_shared_rate.sql` và `296_public_chat_context.sql` trên cơ sở dữ liệu staging. Chạy phép thử đồng thời từ hai instance và kiểm lại quyền của khách vãng lai, thành viên và phiên đã nhận vào tài khoản.
2. Thử từng cờ, bắt đầu ở `0`. `PAWPAL_PUBLIC_INTENT_AI` bật định tuyến bằng Gemini cho yêu cầu dịch vụ chưa rõ. `PAWPAL_PUBLIC_RISK_AI` cho phép một lượt phân tích ngắn ở ca y tế mơ hồ đủ điều kiện. `PAWPAL_PUBLIC_STORED_CONTEXT` bật lưu ngữ cảnh công khai có thời hạn. `PAWPAL_PUBLIC_SHARED_RATE` bật giới hạn dùng chung cho lượt gửi mới theo IP và hội thoại. Retry cùng mã yêu cầu có đường xử lý riêng.
3. Đo tỷ lệ lỗi trả lời, `429`, độ trễ và số lượt gọi AI trong pilot. Duyệt mẫu có nhãn theo rubric của đề xuất trước khi dùng các chỉ số F1, độ chính xác định tuyến và độ bám nguồn làm điều kiện phát hành.
4. Tắt cờ tương ứng trước khi chạy file `.rollback.sql`. Regression cục bộ, kiểm thử Chrome và pilot lưu lượng khách thực là các bước đánh giá riêng.
