# PAWPAL – ĐỀ XUẤT TỐI ƯU TỐC ĐỘ TẢI DỮ LIỆU PHÂN HỆ KHÁCH HÀNG

- **Repository:** https://github.com/lleewyn/Pawpal
- **Branch đã rà soát:** `main`
- **Commit tham chiếu:** `78bf93a53ebd2ccab7e0c0a7bedb0ccaf4975e63`
- **Phạm vi:** Customer Portal, cửa hàng, danh mục dịch vụ, hồ sơ thú cưng, đơn hàng, lịch hẹn, nhật ký chăm sóc, wishlist và các API/RPC dùng chung.
- **Mục tiêu:** Giảm thời gian khách phải chờ nhìn thấy và sử dụng dữ liệu; giảm số request, số RPC, kích thước payload và truy vấn lặp.
- **Nguyên tắc bắt buộc:** Không làm yếu xác thực, RLS, kiểm tra quyền sở hữu, kiểm tra giá/tồn kho, transaction, idempotency hoặc tính đúng đắn của dữ liệu.

---

## 1. Kết luận audit

PawPal đã có một số nền tảng tối ưu như SWR cache, deduplicate request, phân trang lịch sử đơn hàng/lịch hẹn, lazy-load một số nội dung và cache HTML module. Không viết lại các phần này.

Các điểm cần xử lý tiếp:

| Mã | Khu vực | Vấn đề quan sát được trong source | Ưu tiên |
|---|---|---|---|
| PERF-01 | Shop | Tải toàn bộ product catalog rồi mới lọc/phân trang ở trình duyệt | P1 |
| PERF-02 | Services | Tải toàn bộ service directory, gồm nhiều dữ liệu chi tiết, rồi mới lọc/phân trang | P1 |
| PERF-03 | Shop/Services | Chờ tải wishlist trước khi render danh mục chính | P0 |
| PERF-04 | User Portal | Router/module chỉ khởi chạy sau khi request xác thực `/me` hoàn tất | P0 |
| PERF-05 | Profile | Đọc snapshot cùng nhiều truy vấn customer/membership/points riêng; một số phần dashboard đọc dữ liệu trùng | P1 |
| PERF-06 | Orders | Việc tải thumbnail và payment method metadata nằm trong critical path của dữ liệu đơn hàng | P1 |
| PERF-07 | Pets | `getPets()` lấy dữ liệu hồ sơ kèm lịch sử cân nặng và chờ resolve ảnh cho tất cả thú cưng | P1 |
| PERF-08 | Diary | Đọc danh sách lịch hẹn và care log không giới hạn; tiếp tục gọi execution RPC theo từng lịch hẹn | P1 |
| PERF-09 | Wishlist | Hydrate wishlist bằng cách tải toàn bộ product/service catalog | P1 |
| PERF-10 | Product detail | Có luồng lấy toàn bộ product catalog để tạo sản phẩm gợi ý | P2 |
| PERF-11 | Database | Các catalog RPC có nhiều correlated subquery/aggregate theo từng sản phẩm hoặc dịch vụ | P1 – cần đo query plan |
| PERF-12 | Đo lường | Chưa có bộ số đo thống nhất về thời gian API, first data render, payload và số request | P0 |

**Lưu ý:** Đây là audit tĩnh từ source code. Chưa có HAR, production metrics, Supabase query logs hoặc `EXPLAIN (ANALYZE, BUFFERS)`, vì vậy không kết luận trước truy vấn nào có P95 cao nhất. Cần đo baseline và kiểm chứng trên staging trước khi tối ưu SQL/index.

---

## 2. Quy tắc kiến trúc cần áp dụng toàn phân hệ khách hàng

### 2.1. Render trước, dữ liệu đến đâu hiển thị đến đó

Mỗi trang cần chia dữ liệu thành ba nhóm:

1. **Critical data:** dữ liệu tối thiểu để trang sử dụng được. Chỉ nhóm này được phép chặn trạng thái “nội dung chính sẵn sàng”.
2. **Secondary data:** wishlist, thumbnail, thống kê phụ, gợi ý, metadata. Tải song song hoặc sau khi nội dung chính đã render.
3. **On-demand data:** chi tiết, lịch sử cũ, ảnh lớn, review, nội dung dưới màn hình. Chỉ tải khi người dùng mở hoặc cuộn đến.

Không được để một API phụ thất bại hoặc chậm làm danh sách chính không xuất hiện.

### 2.2. Server-side pagination, filtering và sorting

- Không tải toàn bộ bảng/catalog về browser chỉ để phân trang 10–20 item.
- Filter/search/sort phải thực hiện ở database khi dữ liệu có thể tăng theo thời gian.
- Dùng `page/page_size` hoặc cursor pagination ổn định.
- Mọi truy vấn phải có giới hạn số dòng.
- Dùng thứ tự ổn định, có tie-breaker duy nhất (ví dụ `created_at DESC, id DESC`).
- Trả `total`/count chỉ khi UI thực sự cần; cân nhắc count chính xác so với estimated count.
- Chỉ trả projection cần thiết cho màn hình hiện tại; không dùng `select('*')` cho danh sách.

### 2.3. Cache có phạm vi và invalidation rõ ràng

- Public catalog: cache theo project, phiên bản catalog và tham số truy vấn.
- Dữ liệu riêng tư: cache phải scope theo customer owner và resource.
- Sau thao tác ghi, invalidate đúng resource.
- Không dùng cache browser làm nguồn xác thực cho giá, tồn kho, trạng thái đơn hàng hoặc quyền.
- Không lưu nội dung nhạy cảm vào localStorage/sessionStorage nếu không có yêu cầu và kiểm soát rõ ràng.
- Giữ request deduplication và stale-while-revalidate hiện có; không tạo thêm nhiều cache trùng lặp.

### 2.4. Tách dữ liệu danh sách và dữ liệu chi tiết

- Card sản phẩm không cần toàn bộ variant, media gallery, thành phần và hướng dẫn.
- Card dịch vụ không cần toàn bộ bảng giá, addon, phòng và điều kiện vận hành.
- Card thú cưng không cần toàn bộ cân nặng, vaccine media và nhật ký.
- Danh sách đơn hàng không cần chờ ảnh thumbnail mới được hiển thị.
- Chi tiết chỉ tải khi mở.

### 2.5. Không tối ưu bằng cách bỏ bảo mật

- Mọi RPC private phải tự xác định owner bằng `auth.uid()` hoặc helper ownership đã được kiểm chứng.
- Không tin customer ID do client truyền lên để quyết định quyền truy cập.
- Giữ RLS, role checks và staff/customer isolation.
- Không trả dữ liệu của khách khác trong cache hoặc response.
- Checkout luôn kiểm tra lại giá, khuyến mãi, tồn kho và reservation tại server/database.
- Không dùng dữ liệu cache để xác nhận đơn hàng/lịch hẹn.

---

## 3. Chi tiết hạng mục cần sửa

## PERF-01 – Chuyển Shop sang tải sản phẩm theo trang từ database

**Ưu tiên: P1**

### File liên quan

- `my-client/pages/shop/shop.js`
- `my-client/scripts/shared/data-loader.js`
- `my-server/scripts/database/v1/099_product_catalog_final.sql`
- `my-server/scripts/database/v1/291_public_shop_product.sql`

### Hiện trạng trong source

- `shop.js` gọi `DataLoader.loadProducts()` rồi chờ toàn bộ kết quả.
- `data-loader.js` gọi `customer_shop_catalog()` để lấy catalog.
- `shop.js` lọc, sắp xếp và chia trang bằng JavaScript sau khi catalog đã tải.
- `customer_shop_catalog()` trả nhiều thông tin cho từng sản phẩm: rating/count, product media, variant, variant media và số lượng khả dụng được tính từ inventory transaction/reservation.

### Yêu cầu sửa

1. Tạo RPC public read mới, đề xuất tên `customer_shop_product_page`.
2. Input:
   - `p_page`, `p_page_size`;
   - `p_query`;
   - `p_category_ids` hoặc category filter phù hợp schema hiện tại;
   - `p_brand_ids`/brand filter phù hợp schema;
   - `p_min_price`, `p_max_price`;
   - `p_in_stock`, `p_on_sale`;
   - `p_sort`.
3. Giới hạn `page_size` ở server, ví dụ tối đa 24.
4. RPC chỉ trả dữ liệu card:
   - product id/code/name;
   - brand/category;
   - giá hiển thị và giá so sánh;
   - thumbnail;
   - rating/review_count nếu có thể lấy hiệu quả;
   - trạng thái hiển thị/còn hàng ở mức phù hợp.
5. Không trả tất cả variant và gallery cho trang danh sách.
6. Trang chi tiết tiếp tục dùng `customer_shop_product(p_product)` hoặc endpoint chi tiết hiện có.
7. Filter, sort và search chuyển thành tham số RPC; reset về page 1 khi thay đổi filter.
8. Dùng cursor/keyset nếu offset sâu gây chậm; nếu dùng offset phải có thứ tự ổn định.
9. Không bỏ kiểm tra tồn kho/giá ở checkout. Số tồn hiển thị trên card chỉ là thông tin tham khảo tại thời điểm đọc.

### UI cần sửa

- Render trang đầu ngay khi response đầu tiên về.
- Wishlist tải độc lập, không chặn danh sách.
- Giữ skeleton cho vùng danh sách nhưng không khóa toàn trang.
- Khi chuyển trang, giữ danh sách cũ hoặc skeleton cục bộ; không làm trắng toàn trang.
- Debounce tìm kiếm 250–350ms và hủy/ignore response cũ khi người dùng nhập tiếp.
- Không render lại toàn bộ trang nếu chỉ thay đổi wishlist button.

### Testcase

- SHOP-01: Mở shop chỉ tải đúng page size, không tải full catalog.
- SHOP-02: Page 2 không trùng item với page 1.
- SHOP-03: Filter category/brand/price/stock/sale trả kết quả đúng.
- SHOP-04: Search có dấu tiếng Việt và không dấu theo quy tắc đã thống nhất.
- SHOP-05: Sort có thứ tự ổn định khi nhiều sản phẩm cùng giá/tên.
- SHOP-06: Wishlist API chậm hoặc lỗi nhưng sản phẩm vẫn hiển thị.
- SHOP-07: Khách sửa filter liên tục, response cũ không ghi đè response mới.
- SHOP-08: Giá/tồn kho thay đổi sau khi hiển thị; checkout vẫn xác minh lại ở server.
- SHOP-09: Guest và Member chỉ đọc dữ liệu public được phép.
- SHOP-10: Catalog rỗng, trang vượt quá total và lỗi RPC có trạng thái UI phù hợp.

---

## PERF-02 – Chuyển Services sang tải dịch vụ theo trang

**Ưu tiên: P1**

### File liên quan

- `my-client/pages/services/services.js`
- `my-client/scripts/shared/data-loader.js`
- `my-server/scripts/database/v1/098_public_service_catalog.sql`

### Hiện trạng trong source

- `services.js` chờ `API.getUserWishlist()` trước khi gọi `DataLoader.loadServices()`.
- `loadServices()` gọi `public_service_directory()`.
- RPC trả danh sách dịch vụ cùng nhiều dữ liệu như hình ảnh, care actions, species, price rows và rating.
- Frontend mới filter và paginate sau khi tải directory.

### Yêu cầu sửa

1. Tạo RPC `public_service_directory_page`.
2. Hỗ trợ page/page_size, category, keyword, pet type, price bucket, rating và sort.
3. Chỉ trả trường dùng cho service card.
4. Bảng giá chi tiết, addon, room options và điều kiện cân nặng chỉ tải ở service detail/booking flow.
5. Không tải toàn bộ gallery khi danh sách chỉ cần thumbnail.
6. Tách wishlist khỏi critical path.
7. Giữ nguyên logic giá chính xác ở bước quote/booking; không dùng giá tham khảo từ card để tạo booking.

### Testcase

- SERVICE-01: Chỉ tải số item của trang hiện tại.
- SERVICE-02: Filter category/pet/price/rating chính xác.
- SERVICE-03: Wishlist chậm không chặn service cards.
- SERVICE-04: Detail vẫn tải đủ bảng giá/addon/điều kiện.
- SERVICE-05: Booking quote vẫn lấy giá từ server.
- SERVICE-06: Search nhanh liên tiếp không bị response cũ ghi đè.

---

## PERF-03 – Không để Wishlist chặn Shop và Services

**Ưu tiên: P0**

### File liên quan

- `my-client/pages/shop/shop.js`
- `my-client/pages/services/services.js`

### Hiện trạng

Cả hai trang tải wishlist trong luồng khởi tạo trước khi render danh mục chính.

### Yêu cầu sửa

- Bắt đầu tải catalog và wishlist song song.
- Render danh sách ngay khi catalog sẵn sàng.
- Wishlist về sau thì cập nhật trạng thái nút yêu thích.
- Nếu wishlist lỗi, giữ trạng thái mặc định và cho phép khách tiếp tục xem sản phẩm/dịch vụ.
- Không để lỗi wishlist biến thành lỗi tải trang.
- Khi user đổi tài khoản, bỏ response wishlist của owner cũ.

### Testcase

- WISH-01: Giả lập wishlist chậm 3–5 giây, danh sách chính vẫn hiển thị trước.
- WISH-02: Wishlist lỗi 401/500, danh mục vẫn dùng được.
- WISH-03: Đổi tài khoản khi wishlist đang pending, không hiển thị dữ liệu owner cũ.
- WISH-04: Wishlist trả về sau khi render, nút yêu thích được cập nhật đúng.

---

## PERF-04 – Khởi tạo User Portal shell trong khi xác thực

**Ưu tiên: P0**

### File liên quan

- `my-client/pages/user/index.html`
- `my-client/pages/user/user.js`
- `my-client/scripts/shared/customer-auth.js`
- `my-client/scripts/api/supabase-client.js`
- `my-client/scripts/shared/data-loader.js`

### Hiện trạng

Trong `user.js`, request `verifyPortalOwner()` được tạo và router chỉ được khởi chạy sau `await verified`. Điều này khiến việc render module mục tiêu phụ thuộc thời gian xác thực.

Trong `index.html`, một số classic scripts được nạp đồng bộ. Cần đánh giá thứ tự phụ thuộc trước khi thay đổi `defer`/module; không đổi thứ tự script một cách máy móc.

### Yêu cầu sửa

1. Cho phép render shell tĩnh, sidebar và skeleton ngay khi DOM sẵn sàng.
2. Preload HTML/CSS/module của route ban đầu trong lúc xác thực.
3. Không gọi API private, không render dữ liệu private và không kích hoạt thao tác tài khoản trước khi xác thực thành công.
4. Sau khi xác thực thành công:
   - xác nhận owner;
   - khởi chạy module;
   - cho phép private data requests.
5. Nếu xác thực thất bại hoặc tài khoản đổi:
   - hủy/ignore request đang chạy;
   - xóa preview và dữ liệu owner cũ;
   - chuyển login như hiện tại.
6. Kiểm tra thứ tự bootstrap giữa Supabase client, customer auth, DataLoader và module scripts trước khi thêm `defer`.
7. Không preload dữ liệu riêng tư trước khi xác thực.

### Testcase

- PORTAL-01: Shell/skeleton xuất hiện trước khi `/me` hoàn tất.
- PORTAL-02: Không có private query trước khi xác thực.
- PORTAL-03: `/me` thành công thì module khởi chạy đúng.
- PORTAL-04: `/me` thất bại thì không hiển thị dữ liệu cũ.
- PORTAL-05: Đổi user khi request cũ pending, response cũ bị bỏ.
- PORTAL-06: Deep link `#orders`, `#bookings`, `#pets?id=...` vẫn hoạt động.
- PORTAL-07: Refresh trang và browser back/forward không lỗi.
- PORTAL-08: Không phát sinh lỗi thứ tự khởi tạo script.

---

## PERF-05 – Gộp dữ liệu Profile thành snapshot phù hợp

**Ưu tiên: P1**

### File liên quan

- `my-client/pages/user/modules/profile/profile.js`
- `my-client/scripts/shared/customer-profile.mjs`
- `my-client/scripts/shared/customer-membership.mjs`
- `my-server/scripts/database/20261010_customer_profile_atomic.sql`

### Hiện trạng

`syncUserProfileFromSupabase()` khởi chạy `customer_profile_snapshot()` đồng thời đọc customer, membership và point balance. Snapshot hiện có customer/profile/address, trong khi membership và point balance vẫn được đọc riêng. Dashboard cũng có các luồng riêng để đọc pets, bookings và orders.

### Yêu cầu sửa

1. Đánh giá và mở rộng snapshot hoặc tạo RPC riêng `customer_dashboard_snapshot()` cho phần dữ liệu thật sự cần trên Profile.
2. Có thể gộp:
   - customer profile;
   - membership tier;
   - point balance;
   - default address;
   - một số count tổng quan nếu có query hiệu quả.
3. Không đưa toàn bộ lịch sử đơn hàng/lịch hẹn/diary vào snapshot.
4. Recent bookings và recent orders có thể là hai query giới hạn nhỏ, chạy song song và render độc lập.
5. Không để avatar editor hoặc dữ liệu ảnh chặn nội dung profile cơ bản.
6. RPC private phải tự xác định customer qua auth session và kiểm tra account/staff isolation.
7. Có fallback tương thích khi migration chưa được áp dụng; fallback phải báo lỗi rõ ràng, không âm thầm trả dữ liệu giả.

### Testcase

- PROFILE-01: Profile text và số liệu cơ bản hiển thị ngay khi snapshot về.
- PROFILE-02: Lịch hẹn chậm không chặn thông tin hồ sơ.
- PROFILE-03: Đơn hàng gần đây chậm không chặn thông tin hồ sơ.
- PROFILE-04: Membership/points hiển thị đúng sau khi gộp.
- PROFILE-05: Không trả profile của customer khác.
- PROFILE-06: Realtime update không ghi đè form chỉnh sửa đang mở.
- PROFILE-07: Snapshot lỗi có retry/error state, không hiển thị số liệu giả.

---

## PERF-06 – Không chờ thumbnail và payment metadata để hiển thị đơn hàng

**Ưu tiên: P1**

### File liên quan

- `my-client/scripts/api/api.js`
- `my-client/pages/user/modules/orders/orders.js`
- `my-client/pages/user/modules/orders/order-detail.js`

### Hiện trạng

`getUserOrders()` đã lấy trang lịch sử qua `own_history_page()` và hydrate các order IDs. Tuy nhiên, trong quá trình tạo kết quả, `readThumbnails()` và truy vấn `customer_shop_options()` đang nằm trong `Promise.all` được await trước khi trả orders. Thumbnail vì thế có thể kéo dài thời gian hiển thị dữ liệu đơn hàng.

### Yêu cầu sửa

1. Trả về order summary và line items tối thiểu trước.
2. Thumbnail là dữ liệu phụ:
   - tải sau khi card đã render;
   - hoặc dùng URL thumbnail cache được;
   - lỗi ảnh không làm lỗi danh sách.
3. Payment method metadata:
   - cache public/configuration metadata phù hợp;
   - chỉ tải khi đơn có phương thức cần mapping;
   - không bắt buộc chờ metadata để render mã đơn, trạng thái và tổng tiền.
4. Không bỏ các trường cần để hiển thị đúng payment status.
5. Giữ page size và owner validation của `own_history_page()`.

### Testcase

- ORDER-01: Thumbnail API chậm nhưng order cards xuất hiện trước.
- ORDER-02: Thumbnail lỗi thì dùng placeholder.
- ORDER-03: Payment metadata lỗi không làm mất danh sách đơn.
- ORDER-04: Tổng tiền/trạng thái vẫn đúng.
- ORDER-05: Đổi tài khoản trong lúc tải thumbnail không hiển thị ảnh/dữ liệu của owner cũ.

---

## PERF-07 – Tách Pet Summary và Pet Detail

**Ưu tiên: P1**

### File liên quan

- `my-client/scripts/api/petService.js`
- `my-client/scripts/shared/customer-pet-media.mjs`
- `my-client/pages/user/modules/profile/profile.js`
- `my-client/pages/user/modules/pets/pets.js`
- `my-client/pages/user/modules/diary/diary.js`

### Hiện trạng

`getPets()` lấy pet profile cùng tối đa ba bản ghi cân nặng cho mỗi pet và chờ `resolveCustomerPetImages()` xử lý avatar/vaccine images. Đây là nhiều dữ liệu hơn nhu cầu của một số màn hình như Profile pet cards.

### Yêu cầu sửa

1. Tạo `getPetSummaries()` cho card/list:
   - id, name, species, breed;
   - avatar URL/thumbnail;
   - archived/status;
   - thông tin ngắn cần hiển thị.
2. Tạo `getPetDetail(id)` cho trang chi tiết:
   - allergy, routine, safety note;
   - weight history;
   - vaccine information;
   - media detail.
3. Không tải vaccine media cho Profile card.
4. Resolve avatar theo batch nếu media service hỗ trợ; giới hạn concurrency, không tạo một request không giới hạn cho mỗi ảnh.
5. Cache theo owner và invalidate sau khi sửa pet/avatar/archive.
6. Diary có thể dùng pet summary để chọn pet trước khi tải diary detail.

### Testcase

- PET-01: Profile chỉ tải summary, không tải vaccine media.
- PET-02: Mở detail mới tải trường chi tiết.
- PET-03: Avatar lỗi có fallback.
- PET-04: Pet archived không xuất hiện trong active list.
- PET-05: Đổi owner thì pet cache và media cache owner cũ bị xóa.
- PET-06: Cập nhật avatar/pet invalidates đúng cache.

---

## PERF-08 – Loại bỏ N+1 trong Diary và phân trang lịch sử

**Ưu tiên: P1**

### File liên quan

- `my-client/pages/user/modules/diary/diary.js`
- `my-client/scripts/api/petService.js`
- `my-server/scripts/database/v1/081_customer_booking_execution.sql`
- `my-server/scripts/database/v1/060_customer_pet_diary_access.sql`

### Hiện trạng

`syncPetDiaryFromSupabase()`:
- đọc danh sách appointment của customer/pet mà chưa có giới hạn trang;
- lấy care logs theo toàn bộ appointment IDs;
- với từng lịch đã check-in, gọi `own_service_booking_execution()` theo batch tối đa ba lịch một lần.

Khi lịch sử tăng, số lượng dữ liệu và RPC tăng theo.

### Yêu cầu sửa

1. Tạo RPC batch/paged, đề xuất `own_pet_diary_page(p_pet, p_cursor, p_limit)`.
2. RPC tự xác thực owner qua auth UID và xác nhận pet thuộc owner.
3. Trả về một trang timeline đã hợp nhất:
   - appointment summary;
   - care log;
   - các execution records được phép hiển thị;
   - media references.
4. Không trả audit/internal staff-only fields.
5. Mỗi lần tải khoảng 10–20 timeline entries; hỗ trợ load older.
6. Nếu execution data cần logic phức tạp, tạo helper SQL nội bộ/batch function nhận danh sách appointment IDs đã được kiểm tra owner, không gọi RPC tuần tự từ browser.
7. Thứ tự timeline phải ổn định: timestamp DESC và id DESC.
8. Không tải media URL lớn cho toàn bộ lịch sử; tải ảnh khi item/gallery được mở hoặc gần viewport.

### Testcase

- DIARY-01: Pet có 0 lịch sử.
- DIARY-02: Pet có 1 lịch.
- DIARY-03: Pet có nhiều lịch (50–100) vẫn chỉ gọi số RPC cố định cho một trang.
- DIARY-04: Trang tiếp theo không trùng/mất entry.
- DIARY-05: Sắp xếp timeline đúng theo thời gian.
- DIARY-06: Pet không thuộc owner bị từ chối.
- DIARY-07: Media lỗi không làm mất text timeline.
- DIARY-08: Realtime refresh không làm mất trang đang xem hoặc draft hiện có.

---

## PERF-09 – Wishlist chỉ hydrate item được lưu, không tải toàn bộ catalog

**Ưu tiên: P1**

### File liên quan

- `my-client/pages/user/modules/wishlist/wishlist.js`
- `my-client/scripts/api/api.js`
- `my-client/scripts/shared/data-loader.js`

### Hiện trạng

Wishlist lấy danh sách ID đã lưu, sau đó gọi `loadProducts()` và `loadServices()` để tải toàn bộ catalog nhằm tìm các item tương ứng.

### Yêu cầu sửa

1. Tạo RPC/read path trả wishlist cùng product/service summary cho đúng các ID thuộc wishlist owner.
2. Chỉ trả các trường card.
3. Phân trang wishlist nếu số item lớn.
4. Không gọi full product/service catalog từ wishlist page.
5. Giữ mutation `set_own_wishlist_item` và owner checks hiện tại.
6. Realtime update chỉ refresh wishlist resource, không invalidate toàn bộ public catalog.

### Testcase

- WISHLIST-01: Wishlist rỗng không tải product/service catalog.
- WISHLIST-02: Wishlist có sản phẩm chỉ hydrate các sản phẩm đã lưu.
- WISHLIST-03: Wishlist có dịch vụ chỉ hydrate các dịch vụ đã lưu.
- WISHLIST-04: Item đã ngừng kinh doanh vẫn hiển thị trạng thái phù hợp.
- WISHLIST-05: Không đọc wishlist của owner khác.

---

## PERF-10 – Tối ưu gợi ý sản phẩm ở Product Detail

**Ưu tiên: P2**

### File liên quan

- `my-client/pages/shop/product-detail/product-detail.js`
- `my-client/scripts/shared/data-loader.js`

### Hiện trạng

Product detail có luồng lấy toàn bộ product catalog để tìm sản phẩm cùng category và sản phẩm gợi ý.

### Yêu cầu sửa

- Tạo RPC `customer_shop_recommendations(p_product, p_limit)` hoặc dùng query server có giới hạn.
- Trả tối đa 4–8 item summary.
- Có fallback hiển thị “có thể bạn quan tâm” từ cache nếu phù hợp, nhưng không tải full catalog chỉ để lấy 5 sản phẩm.
- Lazy-load recommendations khi gần viewport.
- Không chặn nội dung chi tiết sản phẩm chính.

### Testcase

- DETAIL-01: Product detail render trước recommendations.
- DETAIL-02: Recommendations chỉ trả số item giới hạn.
- DETAIL-03: Product không có recommendation vẫn hiển thị bình thường.
- DETAIL-04: Recommendation API lỗi không làm trang detail lỗi.

---

## PERF-11 – Tối ưu SQL catalog và index dựa trên query plan

**Ưu tiên: P1 – thực hiện sau khi có baseline**

### File liên quan

- `my-server/scripts/database/v1/099_product_catalog_final.sql`
- `my-server/scripts/database/v1/098_public_service_catalog.sql`
- `my-server/scripts/database/v1/291_public_shop_product.sql`
- Các migration/index liên quan product, variant, inventory, reservation, review, media và service.

### Điểm cần đo

Trong `customer_shop_catalog()` có các correlated subquery/aggregate cho:
- rating và review count theo product;
- product media;
- variant list và variant media;
- tổng inventory transaction;
- stock reservation còn hiệu lực.

Trong `public_service_directory()` có các subquery cho:
- service images;
- care actions;
- species;
- pricing rows;
- rating và review count.

Không kết luận những subquery này chắc chắn là nguyên nhân chậm trước khi đo. Cần lấy execution plan trên staging với dữ liệu có kích thước gần thực tế.

### Yêu cầu sửa

1. Thu thập `EXPLAIN (ANALYZE, BUFFERS)` cho các query/RPC catalog.
2. Kiểm tra index hiện có trước khi thêm mới.
3. Nếu plan cho thấy correlated scan lặp:
   - pre-aggregate rating/review count;
   - pre-aggregate inventory/reservation;
   - dùng join/CTE/materialized summary phù hợp;
   - chỉ aggregate các product/service thuộc trang hiện tại.
4. Kiểm tra index theo join/filter/order thực tế:
   - product status/category/brand;
   - variant product/status;
   - media foreign keys;
   - review foreign keys/status;
   - inventory transaction product_variant_id;
   - stock reservation product_variant_id/status/expires_at;
   - service category/status và các bảng pricing.
5. Không thêm index hàng loạt nếu không có query plan chứng minh.
6. Đánh giá chi phí ghi và kích thước index.
7. Nếu dùng materialized view/cache summary, phải có cơ chế refresh/invalidation để không hiển thị tồn kho hoặc giá sai.

### Testcase

- DB-01: So sánh execution time trước/sau trên cùng bộ dữ liệu.
- DB-02: So sánh buffers/read blocks.
- DB-03: Không thay đổi kết quả giá/tồn kho/rating ngoài sai số được chấp nhận.
- DB-04: Catalog vẫn đúng sau insert/update/delete product/media/review.
- DB-05: Query plan không phát sinh sequential scan lớn ngoài dự kiến.
- DB-06: Migration rollback được và không làm mất dữ liệu.

---

## PERF-12 – Bổ sung performance instrumentation

**Ưu tiên: P0**

### File liên quan

- `my-client/scripts/shared/`
- `my-client/scripts/api/api.js`
- `my-client/scripts/shared/data-loader.js`
- `my-client/pages/user/user.js`
- các module Shop/Services/Profile/Diary.

### Yêu cầu sửa

Tạo helper performance dùng chung, ví dụ `performance-monitor.mjs`.

Đo tối thiểu:
- navigation start / TTFB;
- DOMContentLoaded;
- FCP/LCP/CLS/INP khi browser hỗ trợ;
- auth request duration;
- module HTML/CSS/JS load duration;
- mỗi API/RPC duration;
- first data render;
- main content ready;
- response payload size nếu có thể xác định an toàn;
- số request/RPC của mỗi lần mở route.

Quy tắc:
- Không log access token, phone, email, nội dung chat, địa chỉ hoặc dữ liệu cá nhân.
- Dùng route/resource name và request ID không chứa thông tin nhạy cảm.
- Có thể bật debug trong staging; production chỉ gửi aggregate/telemetry đã lọc.
- Không gửi raw customer payload tới analytics.
- Đo trên mobile và desktop, mạng nhanh và mạng chậm.

### Mục tiêu nghiệm thu đề xuất

| Chỉ số | Mục tiêu |
|---|---:|
| LCP | <= 2.5 giây ở p75 |
| INP | <= 200 ms ở p75 |
| CLS | <= 0.1 ở p75 |
| Shop/service initial page | 12–20 item/page |
| Wishlist | Không chặn initial list |
| Diary | 10–20 entries/page |
| Private cache | Luôn owner-scoped |
| API phụ lỗi | Không chặn critical content |

Đây là mục tiêu đề xuất, không phải số liệu hiện tại đã đo của PawPal.

---

## 4. Những phần đã có và cần giữ nguyên

Không viết lại nếu không phát hiện regression:

- `my-client/scripts/shared/customer-cache.mjs`: SWR, pending request deduplication, owner-scoped cache và invalidation.
- `own_history_page()` và `getUserOrderPage()`/`getUserBookingPage()`: phân trang lịch sử đơn hàng/lịch hẹn đã có.
- `getProductById()` và `customer_shop_product()`: đường đọc chi tiết sản phẩm riêng.
- Lazy loading review/recommendation theo viewport ở product detail.
- `customer-realtime.mjs`: debounce/coalesce refresh.
- Route HTML/CSS/module cache trong `user.js`.
- Kiểm tra owner và account isolation hiện có.
- Các kiểm tra giá, tồn kho, quote, reservation và transaction ở server/database.

Không thay SWR bằng cache không có owner scope. Không lưu private data vào shared public cache.

---

## 5. Thứ tự triển khai

Không nên triển khai tất cả cùng lúc. Chia thành các PR/đợt có thể kiểm thử độc lập.

| Đợt | Mã | Công việc | Điều kiện hoàn thành |
|---|---|---|---|
| 0 | PERF-12 | Đo baseline và thêm instrumentation | Có số liệu trước sửa |
| 1 | PERF-03 | Wishlist không chặn Shop/Services | Test slow/failing wishlist pass |
| 1 | PERF-04 | Render User Portal shell trong lúc xác thực | Không private read trước auth |
| 2 | PERF-01 | Shop server-side pagination | Network không tải full catalog |
| 2 | PERF-02 | Services server-side pagination | Network không tải full directory |
| 3 | PERF-05 | Profile snapshot | Giảm round trips, dữ liệu đúng |
| 3 | PERF-06 | Orders render trước thumbnail | Orders không chờ media |
| 3 | PERF-07 | Pet summary/detail | Summary không tải vaccine/weight history |
| 4 | PERF-08 | Diary batch + cursor pagination | Không N+1 RPC |
| 4 | PERF-09 | Wishlist hydrate theo IDs | Không full catalog |
| 5 | PERF-10 | Recommendation query giới hạn | Detail không chờ full catalog |
| 5 | PERF-11 | SQL/index tuning | Có EXPLAIN và benchmark trước/sau |

---

## 6. Quy tắc tạo migration và tương thích

- Không sửa trực tiếp migration đã chạy trên môi trường dùng chung.
- Mỗi thay đổi SQL tạo migration mới theo quy ước repository.
- Có rollback tương ứng.
- `REVOKE`/`GRANT EXECUTE` rõ ràng cho từng RPC.
- RPC public chỉ trả dữ liệu public.
- RPC private kiểm tra `auth.uid()` và ownership.
- Đặt giới hạn input, page size, timeout hợp lý.
- Tránh `SECURITY DEFINER` nếu không cần; nếu dùng phải cố định `search_path` và kiểm soát quyền.
- Sau migration cần reload schema cache khi phù hợp.
- Giữ backward compatibility nếu frontend/backend deploy lệch thời điểm.
- Không tự chạy migration production.

---

## 7. Regression và benchmark bắt buộc

### 7.1. Functional regression

Chạy các test hiện có liên quan:
- customer history API/UI;
- customer profile;
- pet profile;
- booking;
- orders;
- wishlist;
- shop catalog;
- service catalog;
- checkout/cart;
- customer auth/owner isolation;
- realtime.

Thêm test mới cho từng mã PERF ở trên.

### 7.2. Performance benchmark

Dùng cùng bộ dữ liệu và môi trường staging để so sánh trước/sau:

| Kịch bản | Đo |
|---|---|
| Shop cold load | TTFB, first product render, RPC duration, payload bytes |
| Shop warm load | Cache hit, first product render |
| Services cold load | First service render, RPC duration, payload |
| User Profile | Auth duration, first profile render, main content ready |
| Orders | First order card, thumbnail completion |
| Pets | First pet card, image requests |
| Diary 1 pet / 50 bookings | RPC count, payload, first timeline render |
| Wishlist 0 / 20 / 100 items | RPC count, payload, render time |
| Slow network | Không blank page, không chờ API phụ |

Báo cáo tối thiểu:
- p50, p75, p95;
- số request/RPC;
- payload bytes;
- cache hit/miss;
- lỗi và timeout;
- desktop/mobile.

Không chỉ báo “test pass”; phải đưa số liệu trước/sau.

---

## 8. Prompt giao AI lập trình triển khai

```text
Bạn đang sửa dự án PawPal trong repository lleewyn/Pawpal.

Đọc toàn bộ file PAWPAL_Customer_Data_Load_Performance_Proposal.md và source hiện tại trên main trước khi sửa.

Mục tiêu:
Tối ưu tốc độ tải dữ liệu phân hệ khách hàng bằng progressive loading, server-side pagination, query projection, batch RPC và cache có owner scope.

Quy tắc bắt buộc:
1. Không viết lại toàn bộ ứng dụng.
2. Không thay đổi nghiệp vụ nếu không cần cho tối ưu hiệu năng.
3. Không bỏ auth, RLS, ownership checks, staff/customer isolation.
4. Không dùng client-provided customer ID làm căn cứ cấp quyền.
5. Không dùng cache để xác nhận giá, tồn kho, thanh toán, booking hoặc quyền.
6. Không sửa migration đã chạy; tạo migration mới và rollback.
7. Không tạo cache private dùng chung giữa các customer.
8. Không để wishlist, thumbnail, recommendation hoặc dữ liệu phụ chặn nội dung chính.
9. Không tải toàn bộ catalog/lịch sử nếu UI chỉ cần một trang.
10. Không thêm index hàng loạt nếu chưa có EXPLAIN chứng minh.
11. Không deploy production và không tự chạy migration production.

Cách triển khai:
A. Trước tiên, đo baseline và bổ sung performance instrumentation theo PERF-12.
B. Làm PERF-03 và PERF-04 trước để giảm thời gian chờ hiển thị.
C. Làm PERF-01 và PERF-02: server-side pagination cho Shop/Services.
D. Làm PERF-05, PERF-06, PERF-07 cho Profile/Orders/Pets.
E. Làm PERF-08, PERF-09, PERF-10 cho Diary/Wishlist/Recommendations.
F. Chỉ tối ưu SQL/index theo PERF-11 sau khi có query plan.

Với từng hạng mục:
- Đọc source và tìm tất cả caller của hàm/RPC bị thay đổi.
- Viết regression test trước khi sửa.
- Giữ response contract tương thích hoặc cập nhật tất cả caller.
- Đo số request/RPC và payload trước/sau.
- Chạy unit/API/SQL/browser regression liên quan.
- Kiểm tra mobile và desktop.
- Kiểm tra đổi tài khoản khi request đang pending.
- Kiểm tra slow API, API lỗi, empty state và retry.
- Báo rõ file thay đổi, migration mới, test pass/fail/skipped và benchmark.

Không đánh dấu hoàn thành nếu chỉ thêm skeleton hoặc spinner mà không giảm request/payload/thời gian thực tế.
Không đánh dấu performance improved nếu chưa có số liệu trước/sau.
Nếu phát hiện yêu cầu trong tài liệu không còn khớp source hiện tại, giải thích và đề xuất điều chỉnh trước khi sửa, không đoán.
```

---

## 9. Tiêu chí nghiệm thu cuối

Chỉ nghiệm thu khi đáp ứng tất cả:

- [ ] Shop không tải toàn bộ catalog để hiển thị trang đầu.
- [ ] Services không tải toàn bộ directory để hiển thị trang đầu.
- [ ] Filter/search/sort hoạt động ở server và có thứ tự ổn định.
- [ ] Wishlist không chặn danh sách sản phẩm/dịch vụ.
- [ ] User Portal hiển thị shell sớm nhưng private data chỉ tải sau auth.
- [ ] Profile không đọc trùng dữ liệu không cần thiết.
- [ ] Orders render trước khi thumbnail hoàn tất.
- [ ] Pet summary không tải dữ liệu detail/media không cần thiết.
- [ ] Diary không gọi execution RPC riêng cho từng booking và có pagination.
- [ ] Wishlist không tải full catalog.
- [ ] Product detail không tải full catalog để lấy recommendation.
- [ ] Cache private luôn owner-scoped và invalidate đúng.
- [ ] RLS/ownership/auth/checkout checks không suy giảm.
- [ ] Migration có rollback và đã được xác minh trên staging.
- [ ] Có benchmark trước/sau trên mobile và desktop.
- [ ] Không có regression chức năng.

**Kết luận:** Tập trung giảm lượng dữ liệu, số lượt gọi và các dependency đang chặn render. Không chỉ thêm cache hoặc skeleton. Làm theo thứ tự trong tài liệu, đo trước/sau từng đợt và chỉ sau khi staging đạt mới cân nhắc production.
