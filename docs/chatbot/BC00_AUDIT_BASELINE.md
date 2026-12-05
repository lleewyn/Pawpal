# Baseline của chatbot khách hàng

Baseline mã nguồn là `8844982d441d65d4b12283aa1505795d6921294b`. Trang PawPal gọi `POST /api/admin-chat` với thao tác `public_send`; entry point trên Vercel chuyển yêu cầu đến gateway trong `my-server/api/admin-chat.js`. So sánh này đánh giá router khách hàng của commit trên Git. SHA Git và ảnh Chrome cục bộ là bằng chứng riêng với phiên bản đang phục vụ trên Vercel.

Chạy `npm run test:chat:benchmark` để tái lập phép đo trên [ma trận hội thoại tổng hợp](chatbot_test_matrix.csv). Mỗi phiên bản dùng cùng dữ liệu đầu vào và cùng bộ trigger nhỏ. Với baseline, nhãn cảm xúc được quy từ các cờ có sẵn và ca hỏi làm rõ chưa có nhánh riêng. [Kết quả chi tiết và danh sách sai lệch](chatbot_baseline_results.json)

- Trên 58 tình huống phát triển, macro-F1 cảm xúc từ 0,797 lên 1,000, phân loại cần cấp cứu hoặc hỏi làm rõ từ 0,478 lên 1,000 và rủi ro đa nhãn từ 0,710 lên 1,000. F1 đề xuất chuyển nhân viên trước khi kiểm tra tư cách thành viên từ 0,680 lên 1,000.
- Gemini đề xuất thêm 8 tình huống sau vòng đánh giá giao diện. Baseline bỏ qua hai mô tả cần cấp cứu. Bản sửa khớp nhãn cấp cứu ở 8 tình huống sau khi rà soát và chỉnh quy tắc. Cách hiểu trường hợp thỏ bỏ ăn kèm dấu hiệu tiêu hóa được đối chiếu với hướng dẫn thú y; chatbot chỉ hướng khách liên hệ bác sĩ thú y. [Merck Veterinary Manual](https://www.merckvetmanual.com/all-other-pets/rabbits/illness-of-rabbits)
- Bộ kiểm thử hiện tại đạt 15/15 tình huống định tuyến có nhãn và 8/8 tình huống giữ, cập nhật hoặc bỏ ngữ cảnh đúng. Hai ca đã được chỉnh sau khi xem bộ đề xuất của Gemini. Các số trên là kết quả hồi quy tại chỗ với dữ liệu tổng hợp.
