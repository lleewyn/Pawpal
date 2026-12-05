# Kiểm thử và triển khai chatbot khách hàng

Bản kiểm tra dùng widget PawPal thật, gateway khách hàng cục bộ, phiên hội thoại giả lập, dữ liệu tư vấn công khai của Supabase và Gemini thật. Lượt thử này chỉ đọc dữ liệu công khai cần cho kịch bản. Tìm FAQ dùng một tập giới hạn từ Supabase. Tin nhắn và tài khoản thử nghiệm nằm trong bộ nhớ của máy kiểm thử.

## Phản biện từ màn hình khách hàng

- Câu hỏi nối tiếp về máy sấy từng mở đầu bằng cùng một lời đồng cảm. Chatbot giờ gửi ngữ cảnh đã rút gọn về dịch vụ và nỗi lo, rồi đi thẳng vào phương án khi nhân viên không thể tiếp tục an toàn. Gemini gợi ý nói cụ thể hơn về việc dừng quy trình. Bản sửa giữ đúng phạm vi FAQ đã xác nhận là nhân viên trao đổi với khách về phương án tiếp theo.
- Với câu hỏi thứ ba “Phương án tiếp theo là gì?”, chatbot nhớ bé sợ máy sấy và gợi ý khách hỏi nhân viên xem có thể điều chỉnh bước sấy cho bé. Lượt này dùng FAQ đã xác nhận. Ảnh và nội dung của cả ba lượt nằm trong `artifacts/chatbot-audit-live/phuong-an-tiep-theo`. Chrome chỉ gọi Gemini ở hai lượt đầu.
- Câu vừa đặt lịch tắm vừa hỏi giá cắt tỉa từng hiển thị ba liên kết và dải cân nặng nội bộ. Chatbot giờ tách giá cắt tỉa từ danh mục khỏi phần hướng dẫn đặt lịch tắm. Màn hình chỉ có một liên kết đặt lịch.
- Câu nói tự nhiên “làm gọn bộ lông” được Gemini phân loại trước. Một lượt thử cho thấy Gemini có thể trích đúng cụm “phí bao nhiêu” mà giao diện vẫn hiện bảng giá tắm. Bản sửa dùng cả câu hỏi để chọn gói cắt tỉa sau khi xác thực kết quả phân loại. Màn hình cuối hiển thị đúng gói 380.000 đ, khoảng 120 phút, theo danh mục tại lúc thử.
- Đầu ra lỗi của Gemini được thử riêng bằng dữ liệu giả lập. Trình duyệt giữ nội dung để khách gửi lại, và phần trả lời đang soạn không hiện cho khách khi chưa kiểm tra và lưu thành công.

## Kết quả cục bộ

- 118 kiểm thử Node đạt. Chrome kiểm tra các tình huống sức khỏe, khách yêu cầu gặp nhân viên, tách phiên khách và thành viên, và lỗi đầu ra. Vòng thử bốn kịch bản đọc dữ liệu tư vấn công khai, chạy lần lượt với năm lượt gọi Gemini. Khóa cấu hình cho lượt chạy này trả lời thành công.
- Ảnh trước khi chỉnh câu chữ nằm trong `artifacts/chatbot-audit-live/review`. Ảnh cuối và nội dung lấy từ những tin nhắn đã hiển thị nằm trong `artifacts/chatbot-audit-live/after`. Hai lượt của khách vãng lai vẫn nhắc cùng một chính sách khi hỏi hai biến thể của cùng tình huống. Ở lượt hai, chatbot vào thẳng điều kiện và bước tiếp theo.
- Migration 295 và 296 đã áp dụng và hoàn tác thành công trên PostgreSQL nhúng. Luồng kiểm thử này chưa đo F1 trên tập hội thoại có nhãn rộng, chưa chạy thử tải với nhiều instance và chưa chạy pilot khách thực. Bộ phân loại Gemini trong bản hiện tại chỉ hỗ trợ câu hỏi công khai chưa rõ về giá hoặc đặt lịch dịch vụ.

## Phạm vi so với đề xuất

- Bản sửa xử lý phủ định và ngữ cảnh thời gian trong tín hiệu sức khỏe, tách cảm xúc khỏi mức độ rủi ro, thống nhất yêu cầu gặp nhân viên và giữ quyền theo tài khoản. Nhánh sức khỏe dùng quy tắc an toàn. Phân tích ngữ nghĩa bằng Gemini cho ca sức khỏe phức tạp vẫn thuộc phạm vi đề xuất.
- Đã kiểm thử ngữ cảnh nối tiếp, câu hỏi ghép giá và đặt lịch, lọc đầu ra trước khi hiển thị, và migration lưu ngữ cảnh cùng giới hạn lượt gửi. Ba cờ bật tính năng mới mặc định tắt. Cần hoàn thành benchmark có nhãn và pilot trước khi nghiệm thu toàn bộ đề xuất.

## Chạy kiểm thử

- `npm run test:chat` chạy kiểm thử Node ngoài môi trường Cloud.
- `npm run test:chat:browser` chạy Chrome với dữ liệu an toàn giả lập. `npm run test:chat:browser -- --live` chạy lần lượt các cuộc chat giả lập với Gemini thật và dữ liệu tư vấn công khai. Dùng `PAWPAL_PLAYWRIGHT_MODULE` nếu Playwright được cài ngoài thư mục dự án. Kết quả ảnh và lời đáp hiển thị được lưu vào thư mục `PAWPAL_CHAT_SCREENSHOTS` khi có cấu hình.
- `npm run test:chat:sql` chạy migration và rollback bằng PostgreSQL nhúng. Dùng `PAWPAL_PGLITE_MODULE` khi PGlite được cài ngoài thư mục dự án. Phép thử này kiểm tra logic tuần tự trên một kết nối. Kiểm thử cạnh tranh từ nhiều kết nối vẫn thuộc môi trường staging.

## Bật theo từng bước trong staging

1. Chạy migration `295_public_chat_shared_rate.sql` và `296_public_chat_context.sql` trên cơ sở dữ liệu staging. Chạy phép thử đồng thời từ hai instance và kiểm lại quyền của khách vãng lai, thành viên và phiên đã nhận vào tài khoản.
2. Thử từng cờ, bắt đầu ở `0`. `PAWPAL_PUBLIC_INTENT_AI` bật định tuyến bằng Gemini cho yêu cầu dịch vụ chưa rõ. `PAWPAL_PUBLIC_STORED_CONTEXT` bật lưu ngữ cảnh công khai có thời hạn. `PAWPAL_PUBLIC_SHARED_RATE` bật giới hạn dùng chung cho lượt gửi mới theo IP và hội thoại. Retry cùng mã yêu cầu có đường xử lý riêng.
3. Đo tỷ lệ lỗi trả lời, `429`, độ trễ và số lượt gọi AI trong pilot. Duyệt mẫu có nhãn theo rubric của đề xuất trước khi dùng các chỉ số F1, độ chính xác định tuyến và độ bám nguồn làm điều kiện phát hành.
4. Tắt cờ tương ứng trước khi chạy file `.rollback.sql`. Regression cục bộ, kiểm thử Chrome và pilot lưu lượng khách thực là các bước đánh giá riêng.
