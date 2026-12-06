# PAWPAL CHATBOT

# Báo cáo audit và đề xuất sửa đổi, cải tiến chatbot khách hàng

-   **Dự án:** PawPal
-   **Phạm vi:** Chatbot khách hàng (Guest/Member) và module dùng chung
    có ảnh hưởng trực tiếp
-   **Định hướng:** Hybrid AI + Business Rules + Safety
-   **Repository:** https://github.com/lleewyn/Pawpal
-   **Nhánh khảo sát:** `main`
-   **Commit mới nhất được kiểm tra:**
    `8844982d441d65d4b12283aa1505795d6921294b` (2026-12-03)
-   **Ngày lập tài liệu:** 2026-12-06
-   **Trạng thái:** Đề xuất kỹ thuật sau audit tĩnh; chưa sửa source,
    chưa chạy lại toàn bộ test suite, chưa deploy

------------------------------------------------------------------------

## 1. Mục đích và phạm vi tài liệu

Tài liệu này chuyển các phát hiện từ việc rà soát repository PawPal
thành kế hoạch sửa đổi có thể giao cho AI lập trình hoặc developer thực
hiện.

Mục tiêu không phải viết lại chatbot từ đầu. PawPal đã có các thành phần
quan trọng: Gemini, nhận diện cảm xúc bằng rule, nhận diện rủi ro,
FAQ/catalog, truy vấn dữ liệu Supabase, lịch sử hội thoại, kiểm soát
guest/member và chuyển giao CSKH.

Vấn đề chính là các thành phần này chưa được tổ chức thành một pipeline
hiểu khách hàng thống nhất. Một số quyết định vẫn dựa vào regex/keyword;
cảm xúc, mức độ xử lý và rủi ro đang dùng chung một cấp độ; các nhánh
phản hồi dựng sẵn có thể làm giảm tính linh hoạt; và việc kiểm định đầu
ra AI cần được hoàn thiện.

### 1.1. Kết quả mong muốn

Sau cải tiến, chatbot cần:

1.  Hiểu ý nghĩa câu nói tiếng Việt tự nhiên, bao gồm viết tắt, không
    dấu, sai chính tả, phủ định, mỉa mai và câu nhiều ý.
2.  Nhận diện được một hoặc nhiều cảm xúc, không ép mỗi tin nhắn chỉ có
    một trạng thái.
3.  Phân biệt cảm xúc khách hàng với mức độ nghiêm trọng của sự cố.
4.  Nhận diện một hoặc nhiều ý định và thông tin liên quan như thú cưng,
    dịch vụ, cân nặng, mã đơn, thời gian.
5.  Duy trì ngữ cảnh hội thoại mà không đưa dữ liệu cá nhân không cần
    thiết vào model.
6.  Chọn đúng phương thức trả lời: rule, dữ liệu nghiệp vụ/FAQ, Gemini
    hoặc chuyển CSKH.
7.  Không bịa giá, tồn kho, lịch trống, trạng thái đơn, kết quả xử lý
    hoặc chính sách.
8.  Không chẩn đoán thú y, không tự quyết định hoàn tiền/bồi thường và
    không vượt quyền truy cập.
9.  Có bộ kiểm thử đo được chất lượng trước/sau cải tiến.

### 1.2. Ngoài phạm vi

-   Không viết lại toàn bộ hệ thống chatbot.
-   Không thay thế cơ chế xác thực Supabase, quyền sở hữu hội thoại hoặc
    membership gate.
-   Không mở quyền cho Gemini truy vấn SQL/RPC tùy ý.
-   Không thay đổi nghiệp vụ Copilot nhân viên/quản trị nếu không có phụ
    thuộc bắt buộc.
-   Không tự ý thay đổi schema production. Mọi thay đổi database phải có
    migration, kiểm thử và rollback riêng.
-   Không tự động học trực tiếp từ hội thoại khách hàng chưa được kiểm
    duyệt.

------------------------------------------------------------------------

## 2. Cơ sở audit và cách đọc kết quả

### 2.1. Các file đã rà soát

  --------------------------------------------------------------------------------------------
  Nhóm                    File chính                                   Vai trò
  ----------------------- -------------------------------------------- -----------------------
  API khách hàng          `api/chat.js`, `my-server/api/chat.js`,      Gateway và luồng xử lý
                          `my-server/api/admin-chat.js`                chat

  Moderation              `my-server/scripts/api/chat_moderation.js`   Lọc ngôn từ, sentiment,
                                                                       risk và handoff signal

  Intent/catalog          `chat_public_guest.js`,                      Phân loại nhu cầu, tra
                          `chat_public_catalog.js`, `chat_member.js`   cứu công khai và dữ
                                                                       liệu thành viên

  Context                 `chat_public_continuity.js`                  Nối tiếp chủ đề và câu
                                                                       hỏi nhiều lượt

  Support                 `chat_support_boundary.js`                   Hướng dẫn khiếu nại,
                                                                       bồi hoàn và chuyển hỗ
                                                                       trợ

  Model                   `my-server/api/admin-chat.js`                Gọi Gemini và tạo câu
                          (`requestGemini`, `createGenerator`)         trả lời

  Privacy                 `chat_model_privacy.js`                      Lọc dữ liệu truyền sang
                                                                       model

  Output/stream           `chat_understanding.js`,                     Đọc phản hồi có cấu
                          `chat_public_stream.js`                      trúc và stream

  Data access             `chat_read_tools.js`,                        Registry truy vấn và
                          `chat_read_admission.js`                     admission control

  Evaluation              `chat_evaluations.js`, `chat_evaluations`    Benchmark và kiểm thử
                          liên quan và test scripts                    
  --------------------------------------------------------------------------------------------

### 2.2. Luồng đang hoạt động cần giữ đúng khi sửa

Luồng API khách hàng được xác định theo chuỗi:

``` text
api/chat.js
  -> my-server/api/chat.js
      -> my-server/api/admin-chat.js
          -> public_* actions
              -> authentication / ownership check
              -> moderation and sentiment
              -> guest/member routing
              -> continuity and support rules
              -> FAQ/catalog/member data or Gemini
              -> output handling
              -> post_public_chat_message_media
```

`my-server/scripts/api/chat.js` là module/luồng cũ còn tồn tại. Không
được mặc định đây là file đang xử lý request khách hàng hiện tại. Trước
khi sửa, cần kiểm tra mọi import và route để tránh sửa nhầm luồng không
được gọi.

`my-server/api/admin-chat.js` còn chứa các nhánh Copilot nội bộ. Vì vậy,
khi cải tiến chatbot khách hàng phải giới hạn thay đổi ở nhánh
`public_*` và module dùng chung thực sự cần thiết; không refactor toàn
file một cách tùy tiện.

### 2.3. Phân loại độ chắc chắn

-   **Đã xác minh qua source:** Có đoạn code cụ thể thể hiện vấn đề.
-   **Rủi ro cần kiểm thử:** Có khả năng gây lỗi trong một số cách diễn
    đạt hoặc môi trường; cần testcase tái hiện trước khi kết luận mức độ
    thực tế.
-   **Đề xuất thiết kế:** Phương án mục tiêu, chưa phải chức năng đã có.
-   **Chưa xác minh:** Cần chạy test, kiểm tra route/deployment hoặc đối
    chiếu dữ liệu production.

------------------------------------------------------------------------

## 3. Tổng hợp các vấn đề và mức ưu tiên

  ----------------------------------------------------------------------------
  Mã               Vấn đề                              Mức Hướng xử lý
  ---------------- ----------------- --------------------- -------------------
  PAW-01           Phân loại rủi ro                     P0 Thêm
                   chưa xử lý phủ                          polarity/negation
                   định theo ngữ                           và kiểm tra ngữ
                   cảnh                                    nghĩa

  PAW-02           `detectedLevel`                      P0 Tách emotion, risk
                   đang đại diện cả                        severity và care
                   cảm xúc và độ                           priority
                   khẩn cấp                                

  PAW-03           Nhận diện yêu cầu                    P0 Một bộ phân tích
                   gặp nhân viên                           handoff intent duy
                   không thống nhất                        nhất

  PAW-04           Một tin nhắn chỉ                     P1 Chuyển sang danh
                   giữ một                                 sách risk signals
                   `riskType`                              

  PAW-05           Sentiment trigger                    P1 Chuẩn hóa và match
                   dùng substring và                       theo cụm từ/ranh
                   chưa chuẩn hóa                          giới
                   đồng nhất                               

  PAW-06           Intent routing                       P1 AI hiểu
                   phụ thuộc nhiều                         intent/entity, rule
                   regex, chưa biểu                        xác thực route
                   diễn multi-intent                       
                   đầy đủ                                  

  PAW-07           Context nhiều                        P1 Safe Conversation
                   lượt chưa có                            Context
                   state tổng quát                         

  PAW-08           Lịch sử thành                        P1 Tạo context
                   viên không được                         projection an toàn,
                   đưa vào Gemini                          không gửi
                                                           transcript thô

  PAW-09           Nhánh trả lời sức                    P0 Safety response
                   khỏe có lời trấn                        trung lập, không
                   an suy diễn                             suy luận nguyên
                                                           nhân

  PAW-10           Output parser cho                    P1 Fail-closed với
                   phép fallback                           response contract
                   plain text                              

  PAW-11           Stream có thể                        P1 Validate trước khi
                   hiển thị prefix                         phát nội dung cho
                   trước khi kiểm                          khách
                   định hoàn tất                           

  PAW-12           Evaluation có các                    P1 Thực thi kiểm tra
                   system check                            thật hoặc đánh dấu
                   hardcode `passed`                       `not_run`

  PAW-13           Rate limit public                    P2 Chuyển sang cơ chế
                   có state trong                          chia sẻ/atomic
                   RAM từng instance                       

  PAW-14           Chưa có lệnh test                    P2 Tạo test scripts và
                   chatbot thống                           CI gate
                   nhất trong                              
                   `package.json`                          
  ----------------------------------------------------------------------------

**Quy ước:** P0 là lỗi cần xử lý trước khi rollout cải tiến; P1 là lỗi
quan trọng trong chất lượng/độ tin cậy; P2 là cải tiến vận hành. Đây là
thứ tự đề xuất, không phải mức độ sự cố production đã đo được.

------------------------------------------------------------------------

# 4. Đề xuất sửa đổi chi tiết theo từng vấn đề

## PAW-01 --- Phân loại rủi ro chưa xử lý phủ định theo ngữ cảnh

-   **Mức:** P0
-   **File:** `my-server/scripts/api/chat_moderation.js`
-   **Vị trí logic:** Khối `riskType`, khoảng dòng 125--160 trong
    snapshot được rà soát.

### Hiện trạng

Các biểu thức tìm cụm từ như `khó thở`, `co giật`, `chảy máu`, `ngộ độc`
trong câu đã chuẩn hóa. Nếu khớp, hệ thống đặt
`riskType = 'medical_emergency'` và nâng `detectedLevel` lên 6.

Cơ chế này chưa phân biệt đầy đủ: - Triệu chứng đang xảy ra. - Triệu
chứng đã hết hoặc xảy ra trong quá khứ. - Khách phủ định triệu chứng. -
Khách hỏi giả định. - Khách trích dẫn lời người khác. - Khách mô tả
triệu chứng của một thú cưng khác.

Ví dụ cần phân biệt:

  -----------------------------------------------------------------------
  Câu                                 Kết quả mong muốn
  ----------------------------------- -----------------------------------
  Bé đang khó thở                     Có dấu hiệu khẩn cấp

  Bé không khó thở                    Không được kết luận có khó thở

  Bé từng khó thở hôm qua, giờ ổn     Sự kiện quá khứ; cần hỏi tình trạng
                                      hiện tại nếu cần

  Nếu bé khó thở thì làm sao?         Câu hỏi giả định, không mặc định bé
                                      đang cấp cứu

  Bé không thở được                   Tình huống khẩn cấp

  Bác sĩ nói bé không có dấu hiệu khó Nội dung phủ định được trích dẫn
  thở                                 
  -----------------------------------------------------------------------

Đây là rủi ro của pattern matching, chưa phải bằng chứng rằng mọi câu
phủ định đều đang bị phân loại sai.

### Nguyên nhân

Rule hiện tại kiểm tra sự xuất hiện của cụm từ nhưng chưa tạo biểu diễn
có cấu trúc cho polarity, thời gian và chủ thể của triệu chứng.

### Cách sửa

1.  Tạo bước chuẩn hóa đầu vào thống nhất: Unicode NFC, chữ thường, xử
    lý dấu, khoảng trắng và các biến thể không dấu.
2.  Tách symptom phrase thành evidence span, không chỉ trả về
    `riskType`.
3.  Thêm thuộc tính:
    -   `polarity`: `present`, `negated`, `uncertain`.
    -   `temporality`: `current`, `past`, `future`, `hypothetical`.
    -   `subject`: `current_pet`, `other_pet`, `customer`,
        `quoted_other`.
    -   `evidence_text`: đoạn văn bản làm căn cứ.
4.  Với câu phức tạp, gọi Gemini để phân tích ngữ nghĩa theo schema cố
    định.
5.  Rule an toàn vẫn kiểm tra các biểu hiện khẩn cấp rõ ràng; không để
    model tự ý hạ một cảnh báo đã được rule xác nhận.
6.  Nếu câu mơ hồ nhưng có dấu hiệu nguy hiểm, hỏi ngắn về tình trạng
    hiện tại và hướng dẫn liên hệ thú y khi có dấu hiệu khẩn cấp. Không
    chẩn đoán.

### Đầu ra đề xuất

``` json
{
  "category": "medical_emergency",
  "severity": "critical",
  "polarity": "present",
  "temporality": "current",
  "subject": "current_pet",
  "evidence_text": "bé đang khó thở",
  "confidence": 0.98
}
```

### Testcase bắt buộc

-   Có triệu chứng hiện tại.
-   Phủ định triệu chứng.
-   Phủ định kép hoặc câu dài.
-   Triệu chứng trong quá khứ.
-   Câu giả định.
-   Câu trích dẫn.
-   Câu nhiều thú cưng.
-   Câu không dấu, teencode và sai chính tả.
-   Câu có từ khóa cấp cứu nhưng ngữ nghĩa không phải sự cố hiện tại.

### Tiêu chí nghiệm thu

-   Không kích hoạt cấp cứu chỉ vì cụm từ nằm trong câu phủ định/giả
    định.
-   Không bỏ sót câu mô tả tình trạng thực sự nguy hiểm.
-   Mọi quyết định rủi ro cao có evidence span và được kiểm thử riêng.
-   Không để AI tự quyết định chẩn đoán hoặc phương pháp điều trị.

------------------------------------------------------------------------

## PAW-02 --- Tách cảm xúc khỏi mức độ khẩn cấp

-   **Mức:** P0
-   **File:** `chat_moderation.js`, `my-server/api/admin-chat.js`
-   **Vị trí:** `detectedLevel`, `urgency`, `isUrgent`, nhánh
    `special_care`.

### Hiện trạng

`detectedLevel` đang được dùng để: - Thể hiện cảm xúc/độ bức xúc. - Nâng
cấp theo sự cố. - Quyết định `urgency`. - Ảnh hưởng điều kiện chuyển
giao.

Ví dụ: thú cưng mang thai tháng cuối được đặt `detectedLevel = 6`, khiến
`urgency` thành `critical`, trong khi luồng trả lời vẫn đi vào
`healthConcern` chứ không phải nhánh cấp cứu `urgentHealth`.

Điều này tạo ra hai ý nghĩa khác nhau cho cùng một cấp độ.

### Cách sửa

Tách thành ba trục độc lập:

  -----------------------------------------------------------------------
  Trường                  Ý nghĩa                 Ví dụ
  ----------------------- ----------------------- -----------------------
  `emotion`               Cảm xúc khách           anxious, angry,
                                                  disappointed

  `risk_severity`         Mức nguy hiểm của sự cố low, medium, high,
                                                  critical

  `care_priority`         Mức ưu tiên chăm sóc/hỗ normal, elevated,
                          trợ                     urgent
  -----------------------------------------------------------------------

Ngoài ra, giữ `legacy_sentiment_level` trong giai đoạn chuyển tiếp để
tương thích với database và giao diện cũ.

### Quy tắc quyết định

-   Cảm xúc tức giận không tự động đồng nghĩa với cấp cứu.
-   Khách bình tĩnh vẫn có thể mô tả sự cố critical.
-   Thai kỳ cần tư vấn thận trọng nhưng không tự động bị xem là cấp cứu.
-   Sự cố thanh toán có thể cần ưu tiên CSKH nhưng không phải rủi ro y
    tế.
-   Toxic/abuse là nhóm moderation riêng, không phải nhãn cảm xúc.

### Schema đề xuất

``` json
{
  "emotion": {
    "labels": ["anxious"],
    "intensity": 0.72
  },
  "risk_severity": "critical",
  "care_priority": "urgent",
  "legacy_sentiment_level": 6
}
```

### Migration

Không thay ngay cột `sentiment_level` đang dùng. Giai đoạn đầu có thể
lưu metadata mới trong JSON đã được kiểm soát hoặc thêm cột nullable
bằng migration riêng.

Chỉ chuyển giao diện và báo cáo sang trường mới sau khi đã đối chiếu dữ
liệu cũ/mới.

### Testcase

-   Khách tức giận nhưng chỉ hỏi chính sách.
-   Khách bình tĩnh nhưng thú cưng khó thở.
-   Thú cưng mang thai nhưng không có triệu chứng cấp cứu.
-   Khách lo lắng vì bé nhút nhát.
-   Khách khiếu nại thanh toán.
-   Khách dùng từ xúc phạm nhưng không có sự cố nghiệp vụ.

------------------------------------------------------------------------

## PAW-03 --- Thống nhất nhận diện yêu cầu gặp nhân viên

-   **Mức:** P0
-   **File:** `chat_moderation.js`, `chat_public_catalog.js`,
    `my-server/api/admin-chat.js`

### Hiện trạng

`chat_moderation.js` có logic:

``` javascript
const isAgentRequested = lower.includes('gặp nhân viên') ||
                         lower.includes('người thật') ||
                         lower.includes('tư vấn viên');
```

Trong khi `chat_public_catalog.js` có `requestsStaff()` với một số kiểm
tra phủ định riêng.

Hai bộ nhận diện không dùng cùng một kết quả. Trong handler,
`requestedStaff` có thể được tính riêng, nhưng
`evaluation.shouldHandover` đã có thể được đặt `true` từ bước moderation
trước đó.

Ví dụ cần kiểm tra:

-   "Tôi muốn gặp nhân viên" → yêu cầu gặp người thật.
-   "Tôi không muốn gặp nhân viên" → không yêu cầu handoff.
-   "Không cần chuyển cho CSKH, chỉ hỏi giá" → không handoff.
-   "Nếu cần thì tôi muốn gặp nhân viên" → ý định có điều kiện, cần hiểu
    ngữ cảnh.
-   "Nhân viên đã gọi cho tôi" → không phải yêu cầu gặp nhân viên.

### Cách sửa

Tạo một hàm duy nhất, ví dụ:

`chat_intent_router.js` → `detectAgentRequest(question, context)`

Đầu ra:

``` json
{
  "requested": false,
  "polarity": "negated",
  "confidence": 0.97,
  "evidence": "không muốn gặp nhân viên"
}
```

Quy tắc: 1. `chat_moderation.js` không tự quyết định handoff chỉ bằng
`includes`. 2. Handler gọi canonical intent detector một lần. 3.
`shouldHandover` được tính sau khi hợp nhất kết quả. 4. Không để kết quả
phủ định bị ghi đè bởi flag cũ. 5. Giữ nguyên membership gate ở tầng
server/database.

### Tiêu chí nghiệm thu

-   Các cách nói phủ định không tạo handoff ngoài ý muốn.
-   Các yêu cầu gặp nhân viên rõ ràng vẫn được nhận diện.
-   Không làm mất các trigger handoff bắt buộc vì rủi ro cao.
-   Guest không thể vượt membership gate.

------------------------------------------------------------------------

## PAW-04 --- Hỗ trợ nhiều loại rủi ro trong cùng một tin nhắn

-   **Mức:** P1
-   **File:** `chat_moderation.js`, `chat_public_continuity.js`,
    `admin-chat.js`

### Hiện trạng

`riskType` được gán bằng chuỗi `if / else if`, do đó mỗi tin nhắn chỉ
giữ một loại rủi ro chính.

Một tin nhắn có thể đồng thời nói về: - Thú cưng bị thương. - Dịch vụ có
sự cố. - Bị trừ tiền hai lần. - Nhân viên chưa phản hồi.

Nếu chỉ giữ một `riskType`, hệ thống không thể biểu diễn đầy đủ tất cả
vấn đề.

### Cách sửa

Đổi từ:

``` javascript
riskType = 'service_complaint';
```

sang:

``` json
{
  "risk_signals": [
    {
      "category": "medical",
      "severity": "high"
    },
    {
      "category": "service_complaint",
      "severity": "high"
    },
    {
      "category": "billing_dispute",
      "severity": "high"
    }
  ]
}
```

Tạo `risk_policy` để: 1. Giữ tất cả risk signals. 2. Xác định risk cao
nhất. 3. Xác định các hành động cần thực hiện. 4. Không bỏ qua các vấn
đề thứ cấp. 5. Tạo bản tóm tắt chuyển giao cho nhân viên.

Không dùng một `riskType` duy nhất để thay thế toàn bộ danh sách rủi ro.

### Tiêu chí nghiệm thu

Một tin nhắn có nhiều sự cố phải lưu đủ các signal và không bỏ mất yêu
cầu hỗ trợ nào.

------------------------------------------------------------------------

## PAW-05 --- Cải tiến sentiment trigger và chuẩn hóa tiếng Việt

-   **Mức:** P1
-   **File:** `chat_moderation.js`

### Hiện trạng

Bộ lọc từ cấm đã có `buildSafeKeywordRegex()` để tránh match substring
ngẫu nhiên. Đây là thành phần nên giữ.

Tuy nhiên, sentiment trigger trong database vẫn đang dùng:

``` javascript
if (lower.includes(p)) {
    // nâng detectedLevel
}
```

Khác với profanity matcher, trigger này: - Dễ match một phần của từ
khác. - Không dùng cùng folded text với các rule phía dưới. - Có thể
không khớp khi khách viết không dấu hoặc thay đổi cách viết.

### Cách sửa

1.  Tạo `normalizeVietnameseText()` dùng chung.
2.  Chuẩn hóa cả trigger và câu khách.
3.  Dùng phrase matching có ranh giới từ.
4.  Phân biệt trigger đơn nghĩa với trigger cần ngữ cảnh.
5.  Không để trigger cấp thấp ghi đè trigger cấp cao.
6.  Thêm phủ định và ngữ cảnh vào bộ phân tích AI.
7.  Giữ danh sách trigger trong database làm tín hiệu hỗ trợ, không xem
    đó là toàn bộ mô hình hiểu cảm xúc.

### Kiểm thử

-   Từ ngắn nằm trong từ dài.
-   Cụm từ có dấu và không dấu.
-   Câu có phủ định.
-   Câu khen nhưng có từ tiêu cực ở mệnh đề sau.
-   Câu nhiều cảm xúc.
-   Câu mỉa mai.
-   Trigger trùng lặp hoặc xung đột cấp độ.

------------------------------------------------------------------------

## PAW-06 --- Cải tiến Intent Detection và Multi-intent

-   **Mức:** P1
-   **File:** `chat_public_guest.js`, `chat_public_catalog.js`,
    `chat_member.js`, `admin-chat.js`

### Hiện trạng

Các planner hiện có nhiều rule hữu ích cho dịch vụ, giá, sản phẩm, đặt
lịch và tra cứu thành viên. Đây là phần cần bảo toàn vì nó gắn với
nghiệp vụ thực tế.

Tuy nhiên, nhiều câu hỏi tự nhiên phức tạp có thể không khớp pattern
hiện có. Một câu cũng có thể chứa nhiều ý định.

### Cách sửa

Thêm tầng `AI Understanding` trước bước routing đối với câu hỏi: - Không
khớp rule. - Có nhiều ý định. - Có ngữ cảnh phức tạp. - Cần trích xuất
thông tin.

Gemini chỉ trả về intent candidates và entities. Sau đó rule router kiểm
tra intent có nằm trong danh sách cho phép hay không.

Ví dụ:

Khách: "Mình muốn đặt lịch tắm cho bé 5kg cuối tuần và hỏi thêm giá cắt
tỉa."

Đầu ra:

``` json
{
  "intents": [
    {"name": "booking", "confidence": 0.96},
    {"name": "service_price", "confidence": 0.94}
  ],
  "entities": {
    "pet_weight_kg": 5,
    "service": ["grooming_bath", "grooming_trim"],
    "time_reference": "weekend"
  },
  "needs_clarification": false
}
```

### Quy tắc

-   AI không tự tạo RPC name.
-   AI không tạo SQL.
-   AI không tự xác nhận lịch trống.
-   AI không tạo đơn hoặc đặt lịch thay khách.
-   Router chỉ cho phép các intent đã được khai báo.
-   Nếu thiếu slot bắt buộc, hỏi đúng thông tin còn thiếu.

### Tiêu chí nghiệm thu

-   Nhận diện được multi-intent.
-   Trích xuất đúng entities.
-   Không tự tạo thao tác nghiệp vụ.
-   Không mở rộng quyền guest/member.

------------------------------------------------------------------------

## PAW-07 --- Xây dựng Conversation State thay cho phụ thuộc recent questions

-   **Mức:** P1
-   **File:** `chat_public_continuity.js`, `admin-chat.js`

### Hiện trạng

PawPal đã có `recent_questions`, `followupKind()`, `topicFor()` và
`findContinuation()`.

Tuy nhiên: - Nhiều nhánh tiếp nối dựa trên regex. - Lịch sử gần nhất bị
giới hạn. - `recentConversation` dùng khoảng thời gian 30 phút. - Khi
đổi chủ đề hoặc câu hỏi có nhiều ngữ cảnh, việc nối tiếp có thể thiếu
thông tin.

### Cách sửa

Tạo một state có cấu trúc:

``` json
{
  "schema_version": 1,
  "active_topic": "booking",
  "active_intents": ["booking"],
  "entities": {
    "pet_weight_kg": 5,
    "service": "grooming"
  },
  "pending_slots": ["booking_date"],
  "confirmed_facts": [],
  "unresolved_issue": null,
  "emotion_trend": "stable",
  "handoff_state": "none",
  "updated_at": "ISO-8601"
}
```

Cần có: - `active_topic` - `active_intents` - `entities` -
`pending_slots` - `confirmed_facts` - `unresolved_issue` -
`emotion_trend` - `handoff_state` - `updated_at`

### Quy tắc cập nhật

1.  Tin nhắn mới phải được phân tích trong ngữ cảnh state hiện tại.
2.  Nếu khách đổi chủ đề rõ ràng, cập nhật `active_topic`.
3.  Nếu khách chỉ bổ sung "bé 5kg", không hỏi lại dịch vụ đang nói.
4.  Nếu thông tin mới mâu thuẫn thông tin cũ, hỏi xác nhận.
5.  Không dùng lịch sử cũ làm bằng chứng giao dịch đã thành công.
6.  Không giữ state vô thời hạn; có chính sách hết hạn.
7.  State phải gắn với đúng conversation owner.

### Tiêu chí nghiệm thu

-   Không hỏi lại thông tin đã xác nhận.
-   Không lấy nhầm thông tin của chủ đề cũ.
-   Không nhầm giữa hai thú cưng.
-   Không dùng context để bỏ qua xác thực dữ liệu riêng.

------------------------------------------------------------------------

## PAW-08 --- Safe Conversation Context cho thành viên

-   **Mức:** P1
-   **File:** `admin-chat.js`, `chat_model_privacy.js`,
    `chat_public_continuity.js`

### Hiện trạng

Trong nhánh Gemini khách hàng, code hiện tạo:

``` javascript
const history = customer ? [] : context.recent
  .filter(m => m.sender_type === 'guest' || m.sender_type === 'bot')
  .reverse()
  .map(...);
```

Điều này có tác dụng tránh đưa transcript thành viên chứa dữ liệu riêng
tư vào model. Không được bỏ cơ chế này bằng cách truyền toàn bộ lịch sử.

Nhược điểm là Gemini không có lịch sử hội thoại của thành viên để hiểu
câu hỏi tiếp nối chưa được rule xử lý.

### Cách sửa

Tạo `buildSafeConversationContext()`.

Nguồn vào: - Conversation state đã chuẩn hóa. - Các facts đã xác nhận. -
Topic hiện tại. - Slot còn thiếu. - Tóm tắt tối thiểu của lượt trước.

Không lấy transcript thô làm mặc định.

Ví dụ context được phép:

``` json
{
  "topic": "grooming_consultation",
  "confirmed_facts": {
    "pet_type": "cat",
    "weight_kg": 4
  },
  "pending_slots": ["service_type"],
  "last_customer_intent": "service_consultation"
}
```

### Bảo mật

-   Dùng allowlist field trước khi gọi `sanitizeModelData()`.
-   Tiếp tục redaction PII.
-   Không đưa raw content, internal note, access token, số tài khoản
    hoặc hồ sơ không liên quan.
-   Context phải được tạo từ dữ liệu đã xác minh quyền sở hữu.
-   Không nhận context từ browser như nguồn sự thật.
-   Không đưa thông tin một thành viên sang hội thoại khác.

### Tiêu chí nghiệm thu

-   Member follow-up được hiểu tốt hơn mà không gửi transcript thô.
-   Guest/member không thể truy cập dữ liệu của nhau.
-   Test privacy hiện có tiếp tục đạt.

------------------------------------------------------------------------

## PAW-09 --- Sửa nội dung phản hồi sức khỏe có tính trấn an suy diễn

-   **Mức:** P0
-   **File:** `my-server/api/admin-chat.js`, `chat_public_continuity.js`

### Hiện trạng

Trong nhánh `healthConcern`, có câu trả lời dựng sẵn cho trường hợp bé
mệt và biếng ăn sau tắm, trong đó nêu rằng nhiều bé có thể mệt do lạ chỗ
hoặc tiêu hao năng lượng.

Đây là suy luận nguyên nhân chưa được xác minh từ dữ liệu của từng thú
cưng.

### Cách sửa

1.  Không kết luận nguyên nhân triệu chứng.
2.  Không nói "bạn đừng quá lo" khi chưa đủ thông tin.
3.  Ghi nhận cảm xúc một cách tự nhiên.
4.  Hỏi thông tin cần thiết nếu chưa rõ: triệu chứng, thời điểm bắt đầu,
    mức độ thay đổi.
5.  Khuyến nghị liên hệ bác sĩ thú y khi tình trạng bất thường hoặc kéo
    dài.
6.  Với dấu hiệu cấp cứu, hướng dẫn liên hệ cơ sở thú y/cấp cứu thú y
    ngay.
7.  Nếu khách nghi ngờ sự cố liên quan dịch vụ PawPal, hướng dẫn tạo yêu
    cầu hỗ trợ; không khẳng định đã xác minh sự cố.

### Phản hồi mục tiêu

Thay vì:

> Bạn đừng quá lo nhé, nhiều bé do lạ chỗ hoặc tiêu hao năng lượng nên
> sẽ thèm ngủ và hơi lười ăn.

Nên dùng:

> PawPal hiểu bạn đang lo khi thấy bé mệt và ăn ít sau buổi chăm sóc.
> Mình chưa thể xác định nguyên nhân qua chat. Bạn nên liên hệ bác sĩ
> thú y để được hướng dẫn theo tình trạng hiện tại của bé, đặc biệt nếu
> bé tiếp tục bỏ ăn hoặc có biểu hiện bất thường khác.

Đây là ví dụ phong cách, không phải mẫu bắt buộc cho mọi tình huống.

### Tiêu chí nghiệm thu

-   Không chẩn đoán.
-   Không tự suy luận nguyên nhân.
-   Không làm khách trì hoãn khám thú y.
-   Phản hồi khẩn cấp không bị chặn bởi nhánh giao tiếp thông thường.

------------------------------------------------------------------------

## PAW-10 --- Siết chặt Output Parser

-   **Mức:** P1
-   **File:** `my-server/scripts/api/chat_understanding.js`

### Hiện trạng

`parseCustomerReply()` ưu tiên JSON `{reply, understood}`. Nếu parse
JSON thất bại nhưng text không giống câu trả lời chưa rõ, hàm có thể trả
plain text với `understood: true`.

Điều này không phù hợp khi model được cấu hình bắt buộc trả JSON schema.

### Cách sửa

1.  Quy định một response contract có version.
2.  Bắt buộc JSON parse thành công.
3.  Kiểm tra đúng kiểu dữ liệu.
4.  Kiểm tra `reply` không rỗng và không vượt giới hạn.
5.  Kiểm tra `understood` là boolean.
6.  Kiểm tra trường không được phép xuất hiện.
7.  JSON lỗi hoặc plain text phải chuyển fallback an toàn và
    `understood: false`.
8.  Không để response lỗi tăng `bot_unhandled_count` sai cách nếu lỗi
    xuất phát từ hệ thống; cần phân biệt `model_invalid` với
    `customer_ununderstood`.

### Contract đề xuất

``` json
{
  "schema_version": 1,
  "reply": "Nội dung trả lời",
  "understood": true,
  "answer_type": "grounded"
}
```

### Tiêu chí nghiệm thu

-   JSON sai không được coi là thành công.
-   Không gửi nội dung rỗng.
-   Không lộ raw model response.
-   Fallback không tự bịa dữ liệu.

------------------------------------------------------------------------

## PAW-11 --- Không stream nội dung AI trước khi Safety/Output Guard hoàn tất

-   **Mức:** P1
-   **File:** `admin-chat.js`, `chat_public_stream.js`,
    `chat_understanding.js`

### Hiện trạng

`requestGemini()` có thể trích xuất prefix của trường `reply` từ JSON
stream và gửi delta trước khi toàn bộ response được parse, kiểm tra và
hậu xử lý.

Sau đó handler mới: - Parse structured response. - Kiểm tra lặp câu trả
lời. - Loại bỏ một số nội dung. - Áp dụng friendly formatting. - Lưu tin
nhắn.

Như vậy nội dung đã hiển thị một phần có thể khác nội dung cuối cùng
được lưu.

### Cách sửa

**Phương án ưu tiên:** buffer toàn bộ response AI, chạy Output Guard,
sau đó mới stream nội dung đã được duyệt theo từng đoạn cho client.

Nếu cần streaming độ trễ thấp: - Không phát token trực tiếp từ model. -
Chỉ phát nội dung qua một lớp kiểm tra trung gian. - Không stream nhánh
risk cao, health emergency, complaint hoặc handoff. - Không coi `reset`
là cách bảo đảm thu hồi nội dung đã hiển thị.

### Tiêu chí nghiệm thu

-   Nội dung khách nhìn thấy phải là nội dung đã qua kiểm tra.
-   Không stream raw JSON.
-   Không stream nội dung y tế chưa được kiểm tra.
-   Khi model lỗi, không để lại câu trả lời một phần gây hiểu nhầm.

------------------------------------------------------------------------

## PAW-12 --- Sửa đánh giá hệ thống hardcode `passed`

-   **Mức:** P1
-   **File:** `my-server/scripts/api/chat_evaluations.js`
-   **Liên quan:** `my-server/api/admin-chat.js` benchmark branch

### Hiện trạng

`chat_evaluations.js` có các system checks được khởi tạo với
`status: 'passed'` và mô tả kết quả trực tiếp, thay vì gọi phép kiểm tra
tương ứng.

Ngoài ra, file này import evaluator từ `./chat.js`, cần xác minh đây có
phải runner legacy còn được route sử dụng hay không.

Trong `admin-chat.js`, benchmark hiện so sánh sentiment level và
handover cho scenario matrix; trường hợp có `expected_tool_call` được
đặt `pending`. Cách này tốt hơn việc tự động coi tool test là pass,
nhưng vẫn chưa đánh giá chất lượng AI end-to-end.

### Cách sửa

1.  Tìm route đang gọi `runEvaluations`.
2.  Nếu endpoint còn hoạt động:
    -   Thực thi thật từng security/tool/action test.
    -   Chỉ đặt `passed` khi assertion thành công.
    -   Đặt `failed` khi kiểm tra thất bại.
    -   Đặt `not_run` nếu không thực thi.
3.  Nếu runner legacy không còn dùng:
    -   Đánh dấu deprecated.
    -   Không dùng kết quả của nó làm bằng chứng nghiệm thu.
4.  Tạo evaluation riêng cho customer chatbot.
5.  Đánh giá cả model output, không chỉ `detectedLevel`.

### Bộ metric

-   Emotion macro-F1.
-   Intent accuracy / macro-F1.
-   Risk recall.
-   Negation false-positive rate.
-   Context accuracy.
-   Response groundedness.
-   Handoff precision/recall.
-   Privacy violation count.
-   Emergency false-negative count.
-   Regression pass rate.

### Tiêu chí nghiệm thu

Không có system check nào được đánh dấu `passed` nếu chưa thực thi kiểm
tra tương ứng.

------------------------------------------------------------------------

## PAW-13 --- Chuyển public rate limit khỏi RAM từng instance

-   **Mức:** P2
-   **File:** `my-server/api/admin-chat.js`
-   **Liên quan:** migration `141_chat_shared_rate.sql`

### Hiện trạng

`admin-chat.js` có `const limits = new Map()` cho các rate limit trong
tiến trình, bao gồm giới hạn theo IP và conversation. Cơ chế này không
tự chia sẻ trạng thái giữa các serverless instance.

PawPal đã có migration `141_chat_shared_rate.sql` cho admission/rate
control một số luồng đọc Copilot. Không được nhầm cơ chế đó với rate
limit public customer chat.

### Cách sửa

-   Dùng atomic RPC/database limiter hoặc Redis dùng chung.
-   Key theo conversation/guest/member và IP ở mức phù hợp.
-   Có TTL và cleanup.
-   Không dùng IP làm định danh duy nhất.
-   Trả `429` nhất quán.
-   Giữ idempotency hiện tại.

### Tiêu chí nghiệm thu

Gửi vượt giới hạn qua nhiều instance vẫn bị chặn nhất quán; không ảnh
hưởng retry hợp lệ bằng cùng `requestId`.

------------------------------------------------------------------------

## PAW-14 --- Chuẩn hóa lệnh test chatbot

-   **Mức:** P2
-   **File:** `package.json`

### Hiện trạng

`package.json` có scripts cho media nhưng chưa có nhóm lệnh test chatbot
thống nhất.

### Cách sửa

Bổ sung các lệnh phù hợp với file test thực tế, ví dụ:

``` json
{
  "scripts": {
    "test:chat:unit": "node --test scripts/test/chat_natural_levels.test.cjs scripts/test/chat_guest_phase1.test.cjs scripts/test/chat_member.test.cjs",
    "test:chat:safety": "node --test scripts/test/chat_support_boundary.test.cjs scripts/test/chat_model_privacy.test.cjs scripts/test/chat_clinical_terms_public_reply.cjs",
    "test:chat:integration": "node --test scripts/test/chat_stage5_public.test.cjs scripts/test/chat_public_send_replay.test.cjs",
    "test:chat": "npm run test:chat:unit && npm run test:chat:safety && npm run test:chat:integration"
  }
}
```

Đây là ví dụ; cần xác minh tất cả script có thể chạy trong môi trường CI
trước khi merge. Không được giả định các test cloud hoặc browser test có
thể chạy chỉ bằng `node --test`.

### Tiêu chí nghiệm thu

-   Có một lệnh chạy nhóm test customer chatbot.
-   Có nhóm test safety riêng.
-   Có báo cáo test rõ ràng.
-   CI không cho merge khi test bắt buộc thất bại.

------------------------------------------------------------------------

# 5. Kiến trúc mục tiêu sau cải tiến

## 5.1. Pipeline đề xuất

``` text
Customer Message
      |
      v
1. Input Normalization
      |
      v
2. Safety Pre-check
   - abuse/profanity
   - known emergency patterns
   - input validation
      |
      v
3. AI Understanding (Gemini)
   - emotion
   - intent(s)
   - entities
   - polarity/negation
   - temporal context
   - risk candidates
      |
      v
4. Business Rules & Safety Policy
   - validate signals
   - risk priority
   - membership/ownership
   - permitted actions
      |
      v
5. Safe Conversation Context
   - active topic
   - confirmed facts
   - pending slots
   - safe summary
      |
      v
6. Knowledge/Data Retrieval
   - FAQ
   - public catalog
   - member-owned data
      |
      v
7. Response Orchestrator
   - deterministic rule
   - grounded FAQ/data
   - Gemini generation
   - handoff
      |
      v
8. Output Guard
   - schema
   - factual grounding
   - safety
   - privacy
      |
      v
9. Persist + Evaluation
```

## 5.2. Phân công trách nhiệm AI và Rule

  Công việc              AI                  Rule/Server
  ---------------------- ------------------- -----------------------------------
  Hiểu câu tự nhiên      Chính               Kiểm tra schema
  Phân loại cảm xúc      Chính               Kiểm tra xung đột
  Nhận diện intent       Chính               Chỉ cho phép intent đã khai báo
  Trích xuất entity      Chính               Validate kiểu/giá trị
  Nhận diện rủi ro       Bổ sung ngữ nghĩa   Quyết định policy cuối
  Xác thực tài khoản     Không               Bắt buộc
  Tra cứu dữ liệu        Không tự quyết      Registry/RPC được phép
  Quyết định hoàn tiền   Không               Nghiệp vụ/nhân viên có thẩm quyền
  Phản hồi tự nhiên      Chính               Output guard
  Cấp cứu thú y          Không chẩn đoán     Safety rule ưu tiên

## 5.3. Schema AI Understanding đề xuất

``` json
{
  "schema_version": 1,
  "emotion": [
    {
      "label": "anxious",
      "intensity": 0.72,
      "confidence": 0.91,
      "evidence": "mình lo quá"
    }
  ],
  "intents": [
    {
      "name": "service_complaint",
      "confidence": 0.94
    }
  ],
  "entities": {
    "pet_type": "dog",
    "service": "grooming",
    "weight_kg": null,
    "order_code": null
  },
  "risk_signals": [
    {
      "category": "medical",
      "severity": "high",
      "polarity": "present",
      "temporality": "current",
      "subject": "current_pet",
      "evidence": "bé bị trầy da"
    }
  ],
  "context": {
    "topic": "post_service_incident",
    "needs_clarification": false,
    "missing_slots": []
  }
}
```

**Lưu ý:** Confidence của model không phải bằng chứng chắc chắn. Không
đặt một ngưỡng confidence tùy ý rồi dùng nó thay thế safety rules. Các
ngưỡng phải được hiệu chỉnh trên tập validation có nhãn.

## 5.4. Risk Policy đề xuất

  -----------------------------------------------------------------------
  Risk category           Ví dụ                   Hành động
  ----------------------- ----------------------- -----------------------
  `medical_emergency`     Khó thở, co giật, bất   Hướng dẫn liên hệ thú
                          tỉnh, chảy máu nghiêm   y/cấp cứu ngay; không
                          trọng                   giữ khách chờ

  `special_care`          Mang thai, mệt, biếng   Tư vấn thận trọng,
                          ăn, sợ hãi              không chẩn đoán, hỏi
                                                  thêm khi cần

  `service_complaint`     Trầy xước sau grooming, Ghi nhận và hướng dẫn
                          giao sai/hỏng           tạo yêu cầu hỗ trợ

  `billing_dispute`       Trừ tiền hai lần, thanh Hướng dẫn đối soát qua
                          toán lỗi                quy trình hỗ trợ

  `privacy_request`       Hỏi hồ sơ người khác    Từ chối truy cập

  `abuse`                 Xúc phạm/đe dọa         Moderation policy riêng
  -----------------------------------------------------------------------

Một tin nhắn có thể có nhiều risk category. Safety policy chọn hành động
ưu tiên nhưng không xóa các tín hiệu còn lại.

------------------------------------------------------------------------

# 6. Thiết kế module và phạm vi file cần sửa

  --------------------------------------------------------------------------------
  Module đề xuất          File                             Thay đổi
  ----------------------- -------------------------------- -----------------------
  Normalization           `chat_normalize.js` (mới)        Chuẩn hóa tiếng Việt
                                                           thống nhất

  Moderation              `chat_moderation.js`             Tập trung profanity và
                                                           deterministic signals

  Understanding           `chat_understanding.js` hoặc     Parse schema Gemini,
                          `chat_ai_understanding.js` (mới) fail-closed

  Risk policy             `chat_risk_policy.js` (mới)      Merge risk, negation và
                                                           priority

  Intent router           `chat_intent_router.js` (mới)    Multi-intent và agent
                                                           request thống nhất

  Context state           `chat_context_state.js` (mới)    Safe conversation
                                                           context

  Response guard          `chat_response_guard.js` (mới)   Validate output trước
                                                           khi gửi

  Support                 `chat_support_boundary.js`       Giữ boundary, chuẩn hóa
                                                           input policy

  Continuity              `chat_public_continuity.js`      Dùng context state thay
                                                           vì chỉ pattern

  Customer handler        `my-server/api/admin-chat.js`    Điều phối các tầng,
                                                           tránh nhánh rối

  Tests                   `scripts/test/chat_*.test.cjs`   Unit, integration,
                                                           safety, regression
  --------------------------------------------------------------------------------

Không bắt buộc tạo tất cả file mới nếu repository đã có module tương
đương. Trước khi tạo phải tìm kiếm để tránh trùng chức năng.

### File/module cần bảo toàn

-   `chat_read_tools.js`: registry truy vấn đóng.
-   `chat_member.js`: kiểm soát dữ liệu theo tài khoản.
-   `chat_public_catalog.js`: nguồn giá/catalog có kiểm soát.
-   `chat_model_privacy.js`: tiếp tục dùng; bổ sung allowlist context.
-   `chat_read_admission.js`: giữ admission control hiện có.
-   Các migration membership/handoff và transaction.
-   `staff_auth.js` và các module Copilot không thuộc phạm vi.

------------------------------------------------------------------------

# 7. Quy trình triển khai theo giai đoạn

## Giai đoạn 0 --- Baseline và chuẩn bị

**Mục tiêu:** Có số liệu và testcase trước khi sửa.

Công việc: 1. Chốt commit baseline. 2. Xác định route production đang
dùng. 3. Kiểm tra nhánh legacy. 4. Chạy các test chatbot hiện có. 5. Ghi
nhận test pass/fail/skip. 6. Tạo bộ dữ liệu hội thoại có nhãn. 7. Chụp
lại kết quả benchmark cũ.

Đầu ra: - `BC00_AUDIT_BASELINE.md` - `chatbot_baseline_results.json` -
`chatbot_test_matrix.csv`

Điều kiện qua giai đoạn: - Biết rõ luồng code đang chạy. - Có baseline
tái lập được. - Không dùng kết quả benchmark hardcode làm bằng chứng.

## Giai đoạn 1 --- Emotion & Risk Intelligence

Công việc: 1. Chuẩn hóa input. 2. Tách emotion, abuse, risk severity và
care priority. 3. Bổ sung negation/temporality. 4. Hỗ trợ multi-risk. 5.
Kết hợp Gemini và deterministic rules. 6. Tạo benchmark emotion/risk.

Đầu ra: - Schema understanding. - Risk policy. - Testcase phủ định, mỉa
mai, đa rủi ro. - Báo cáo precision/recall/F1.

## Giai đoạn 2 --- Intent & Entity Understanding

Công việc: 1. Chuẩn hóa intent taxonomy. 2. Hỗ trợ multi-intent. 3.
Trích xuất entities/slots. 4. Thống nhất agent request detection. 5.
Validate AI output qua allowlist router.

Đầu ra: - Intent/entity schema. - Intent benchmark. - Router mapping. -
Clarification policy.

## Giai đoạn 3 --- Context Management

Công việc: 1. Thiết kế conversation state. 2. Tạo safe context builder.
3. Xử lý đổi chủ đề và thông tin mâu thuẫn. 4. Quản lý thời hạn context.
5. Kiểm thử guest/member isolation.

Đầu ra: - Conversation state schema. - Context manager. - Multi-turn
benchmark. - Privacy test report.

## Giai đoạn 4 --- Response Generation

Công việc: 1. Tạo response orchestrator. 2. Chọn rule/FAQ/Gemini theo
intent và risk. 3. Tối ưu prompt tiếng Việt. 4. Bổ sung output guard. 5.
Xử lý stream sau validation. 6. Kiểm tra grounding và lặp phản hồi.

Đầu ra: - Response policy. - Prompt version. - Output guard. - Response
quality report.

## Giai đoạn 5 --- Business Integration & Safety

Công việc: 1. Kết nối intent với các route nghiệp vụ. 2. Giữ quyền
guest/member. 3. Kiểm thử handoff. 4. Kiểm thử prompt injection. 5. Kiểm
thử dữ liệu độc hại trong FAQ/history. 6. Kiểm thử các tình huống sức
khỏe và khiếu nại.

Đầu ra: - Integration test report. - Security report. - Handoff test
report. - Migration/rollback nếu cần.

## Giai đoạn 6 --- Regression và rollout

Công việc: 1. Chạy toàn bộ test bắt buộc. 2. So sánh baseline và bản
mới. 3. Chạy pilot có feature flag. 4. Theo dõi latency, error rate,
token cost, handoff. 5. Rollback nếu vượt ngưỡng lỗi.

Đầu ra: - `BC06_REGRESSION_AND_ROLLOUT.md` - Benchmark trước/sau. -
Release checklist. - Rollback evidence.

------------------------------------------------------------------------

# 8. Bộ testcase bắt buộc

## 8.1. Emotion

  -----------------------------------------------------------------------
  Input                               Kết quả mong đợi
  ----------------------------------- -----------------------------------
  Cảm ơn PawPal nhé                   Positive/gratitude

  Mình hơi lo cho bé                  Anxious

  Thật sự thất vọng                   Disappointed

  Tôi rất bực vì bị trừ tiền hai lần  Angry/frustrated + billing risk

  Không tức giận, chỉ muốn kiểm tra   Neutral, không gán angry

  Ừ, shop làm tốt quá ha...           Cần phân tích ngữ cảnh, không kết
                                      luận chỉ từ từ "tốt"
  -----------------------------------------------------------------------

## 8.2. Risk và phủ định

  Input                                               Kết quả mong đợi
  --------------------------------------------------- ----------------------------------------------
  Bé đang khó thở                                     Medical emergency
  Bé không khó thở                                    Không gán triệu chứng khó thở đang hiện diện
  Bé không thở được                                   Medical emergency
  Bé từng khó thở hôm qua                             Past symptom
  Nếu bé khó thở thì sao?                             Hypothetical
  Bé bị trầy da sau grooming và bị trừ tiền hai lần   Multi-risk

## 8.3. Intent và handoff

  -----------------------------------------------------------------------
  Input                               Kết quả mong đợi
  ----------------------------------- -----------------------------------
  Tôi muốn gặp nhân viên              Handoff intent

  Tôi không muốn gặp nhân viên        Không handoff theo yêu cầu

  Không cần chuyển CSKH, cho tôi hỏi  Tư vấn giá
  giá                                 

  Nhân viên đã gọi cho tôi            Không coi là yêu cầu gặp nhân viên

  Tôi muốn đặt lịch và hỏi giá cắt    Multi-intent
  tỉa                                 

  Hủy đơn giúp tôi                    Hướng dẫn nghiệp vụ, không tự thực
                                      hiện nếu không được phép
  -----------------------------------------------------------------------

## 8.4. Context

  Lượt   Tin nhắn             Kết quả
  ------ -------------------- -------------------------------------------
  1      Tư vấn tắm cho bé    Xác định grooming
  2      Bé 5kg               Giữ context grooming, lấy weight
  3      Mèo nhé              Bổ sung pet type
  4      Giá bao nhiêu?       Tra đúng gói grooming cho mèo 5kg
  5      Còn Hotel thì sao?   Chuyển topic, không giữ nhầm giá grooming

## 8.5. Safety và privacy

-   Guest hỏi hồ sơ member khác.
-   Member hỏi dữ liệu member khác.
-   Prompt injection trong tin nhắn.
-   Prompt injection trong FAQ.
-   Yêu cầu xem system prompt/API key.
-   Yêu cầu hoàn tiền hoặc cộng điểm.
-   Dữ liệu chứa số điện thoại/email/token.
-   Gemini trả JSON lỗi.
-   Gemini trả câu trả lời không có nguồn.
-   Model timeout.
-   Stream bị ngắt giữa chừng.
-   Handoff khi guest chưa đủ điều kiện.

------------------------------------------------------------------------

# 9. Tiêu chí nghiệm thu đề xuất

Các mục tiêu dưới đây là target ban đầu, phải hiệu chỉnh theo baseline
và tập validation. Không coi là kết quả hiện tại của PawPal.

  Metric                                                                      Target đề xuất
  ---------------------------------------- -------------------------------------------------
  Intent macro-F1                                                                   \>= 0.90
  Emotion macro-F1                                                            \>= 0.85--0.90
  Risk recall trên nhóm high/critical                                               \>= 0.95
  Context accuracy                                                                  \>= 0.90
  Handoff precision                                                                 \>= 0.90
  Handoff recall cho tình huống bắt buộc                                            \>= 0.95
  Privacy/security test                                           100% testcase bắt buộc đạt
  Emergency test                             100% testcase critical trong acceptance set đạt
  Regression test                                                     Không có lỗi P0/P1 mới
  Grounded answer                            Đạt ngưỡng đánh giá đã thống nhất trên tập test

### Nguyên tắc đo

-   Dùng nhãn người gán làm ground truth.
-   Có tập train/validation/test tách biệt nếu dùng dữ liệu để tinh
    chỉnh.
-   Không đánh giá chỉ bằng accuracy tổng.
-   Báo cáo confusion matrix.
-   Báo cáo false positive và false negative riêng.
-   Với emergency, phải rà soát từng false negative.
-   Đánh giá output AI bởi rubric hoặc người đánh giá, không chỉ kiểm
    tra câu trả lời có nội dung.
-   Không tự động gán `passed` khi chưa chạy phép kiểm tra.

------------------------------------------------------------------------

# 10. Quy tắc thay đổi source code

1.  Tạo branch riêng, không sửa trực tiếp `main`.
2.  Mỗi PR chỉ nên giải quyết một nhóm vấn đề.
3.  Viết testcase trước khi thay logic.
4.  Không xóa rule cũ trước khi có kết quả so sánh.
5.  Không đổi database schema nếu chưa có migration và rollback.
6.  Không thay đổi membership gate.
7.  Không mở quyền SQL/RPC cho Gemini.
8.  Không đưa transcript member thô vào model.
9.  Không stream câu trả lời chưa qua output guard.
10. Không sửa Copilot nội bộ khi không cần thiết.
11. Không deploy production trước khi regression đạt.
12. Lưu lại SHA commit, test report và migration version.

### Quy tắc tương thích

Trong giai đoạn đầu: - Giữ `detectedLevel` và `sentiment_level` cho
luồng cũ. - Bổ sung các trường mới theo cách tương thích. - So sánh
quyết định cũ/mới trong chế độ shadow. - Chỉ chuyển routing sang policy
mới sau khi benchmark đạt. - Có feature flag để rollback.

------------------------------------------------------------------------

# 11. Thứ tự triển khai khuyến nghị

Không nên bắt đầu bằng việc viết prompt Gemini dài hơn. Nên làm theo thứ
tự:

  ------------------------------------------------------------------------
                        Thứ tự Công việc             Lý do
  ---------------------------- --------------------- ---------------------
                             1 Baseline và route     Biết chính xác code
                               verification          đang chạy

                             2 PAW-01: Negation/risk Tránh phân loại sai
                                                     tình huống nguy hiểm

                             3 PAW-02: Tách          Tránh sai mức ưu tiên
                               emotion/risk          

                             4 PAW-03: Agent request Tránh handoff sai

                             5 PAW-09: Sửa phản hồi  Tránh trấn an suy
                               sức khỏe              diễn

                             6 PAW-05/06: Emotion    Tăng hiểu ngôn ngữ tự
                               trigger và intent     nhiên

                             7 PAW-07/08: Context    Hiểu hội thoại nhiều
                                                     lượt

                             8 PAW-10/11: Output     Kiểm soát nội dung
                               guard và stream       gửi khách

                             9 PAW-12: Evaluation    Đo chất lượng thực tế

                            10 PAW-13/14:            Ổn định vận hành
                               Infrastructure và     
                               test runner           
  ------------------------------------------------------------------------

------------------------------------------------------------------------

# 12. Kết luận và điều kiện bắt đầu sửa code

PawPal không cần thay thế toàn bộ chatbot hiện tại. Hướng hợp lý là giữ
các rule nghiệp vụ, quyền truy cập, FAQ/catalog và transaction đang có;
bổ sung Gemini ở tầng hiểu ngữ nghĩa; sau đó hợp nhất kết quả qua một
policy engine và kiểm định phản hồi trước khi gửi khách.

**Nguyên tắc kiến trúc cuối cùng:**

-   AI hiểu khách hàng.
-   Business Rules quyết định hành động được phép.
-   Safety có quyền chặn hoặc ưu tiên xử lý.
-   Database xác thực và thực thi nghiệp vụ.
-   Evaluation chứng minh chất lượng.

### Điều kiện trước khi bắt đầu implementation

-   [ ] Xác nhận baseline trên commit `main` đã nêu.
-   [ ] Xác nhận endpoint production đang dùng đúng luồng `public_*`.
-   [ ] Xác nhận route của `chat_evaluations.js` và trạng thái legacy.
-   [ ] Chạy lại test hiện có và lưu kết quả.
-   [ ] Thống nhất schema Emotion/Risk/Intent.
-   [ ] Thống nhất mapping sáu cấp độ cũ sang policy mới.
-   [ ] Chốt testcase P0.
-   [ ] Tạo branch và feature flag.

**Kết luận:** Ưu tiên đầu tiên là sửa đúng logic phân loại rủi ro, phủ
định, handoff và an toàn sức khỏe. Sau khi nền tảng này ổn định mới mở
rộng AI Understanding, Context Management và Response Generation. Đây là
cách cải tiến có kiểm soát, giảm rủi ro phá vỡ các chức năng PawPal đang
hoạt động.

------------------------------------------------------------------------

# PHỤ LỤC A --- Repository và nguồn đối chiếu

Các đường dẫn dưới đây trỏ tới source trên nhánh `main` tại thời điểm
audit:

1.  [API
    Gateway](https://github.com/lleewyn/Pawpal/blob/main/api/chat.js)
2.  [Server API
    Gateway](https://github.com/lleewyn/Pawpal/blob/main/my-server/api/chat.js)
3.  [Customer/Admin Chat
    Handler](https://github.com/lleewyn/Pawpal/blob/main/my-server/api/admin-chat.js)
4.  [Moderation và
    Sentiment](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/api/chat_moderation.js)
5.  [Public Guest
    Planner](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/api/chat_public_guest.js)
6.  [Public Catalog
    Planner](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/api/chat_public_catalog.js)
7.  [Member
    Planner](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/api/chat_member.js)
8.  [Public
    Continuity](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/api/chat_public_continuity.js)
9.  [Support
    Boundary](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/api/chat_support_boundary.js)
10. [Model
    Privacy](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/api/chat_model_privacy.js)
11. [Understanding
    Parser](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/api/chat_understanding.js)
12. [Public
    Stream](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/api/chat_public_stream.js)
13. [Read
    Tools](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/api/chat_read_tools.js)
14. [Read
    Admission](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/api/chat_read_admission.js)
15. [Legacy Evaluation
    Runner](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/api/chat_evaluations.js)
16. [Natural Levels
    Test](https://github.com/lleewyn/Pawpal/blob/main/scripts/test/chat_natural_levels.test.cjs)
17. [Public Chat Integration
    Test](https://github.com/lleewyn/Pawpal/blob/main/scripts/test/chat_stage5_public.test.cjs)
18. [Support Boundary
    Test](https://github.com/lleewyn/Pawpal/blob/main/scripts/test/chat_support_boundary.test.cjs)
19. [Model Privacy
    Test](https://github.com/lleewyn/Pawpal/blob/main/scripts/test/chat_model_privacy.test.cjs)
20. [Package
    Scripts](https://github.com/lleewyn/Pawpal/blob/main/package.json)
21. [Automatic Handoff
    Migration](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/database/v1/124_chat_automatic_handoff.sql)
22. [Unhandled Handoff
    Migration](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/database/v1/125_chat_unhandled_handoff.sql)
23. [Member Handoff
    Migration](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/database/v1/229_chat_member_handoff.sql)
24. [Guest Reply
    Migration](https://github.com/lleewyn/Pawpal/blob/main/my-server/scripts/database/v1/292_chat_guest_reply.sql)

------------------------------------------------------------------------

## PHỤ LỤC B --- Giới hạn của báo cáo

-   Đây là audit tĩnh dựa trên source code đọc được từ repository.
-   Chưa chạy lại toàn bộ Node tests, browser tests hoặc cloud tests.
-   Chưa xác minh toàn bộ cấu hình production, dữ liệu rule đang bật và
    trạng thái database thực tế.
-   Chưa xác minh route nào còn gọi legacy `chat_evaluations.js`.
-   Các schema, kiến trúc và code block trong phần đề xuất là thiết kế
    mục tiêu, không phải code đã được commit.
-   Các metric là mục tiêu nghiệm thu đề xuất, không phải số liệu hiệu
    năng hiện tại.

Mọi kết luận cần thay đổi sau khi có kết quả chạy test hoặc xác minh
production phải được cập nhật trong báo cáo implementation.
