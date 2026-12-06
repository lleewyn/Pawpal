BEGIN;

WITH revisions(slug, title, summary, content) AS (VALUES
(
 'top-10-cac-loai-thuoc-tri-ve-cho-cho-tot-nhat-hien-nay',
 'Cách chọn sản phẩm phòng và trị ve cho chó',
 'So sánh viên uống, thuốc nhỏ gáy và vòng cổ phòng ve. Xem cách chọn theo cân nặng, tình trạng sức khỏe và môi trường sống của chó.',
 $article$
<p class="lead">Viên uống, thuốc nhỏ gáy và vòng cổ đều có thể là lựa chọn phù hợp. Hãy kiểm tra sản phẩm có chỉ định phòng hoặc trị ve trên chó hay không, vì sản phẩm trị bọ chét có thể không bao phủ cùng các loại ký sinh trùng.</p>
<h2>Ba dạng sản phẩm thường gặp</h2>
<ul>
<li><strong>Viên uống:</strong> Có thể thuận tiện cho chó hay tắm hoặc đi bơi. Kiểm tra xem bé đã nuốt hết viên và hỏi bác sĩ thú y trước khi dùng nếu chó từng có triệu chứng thần kinh như co giật.</li>
<li><strong>Thuốc nhỏ gáy:</strong> Dùng trực tiếp lên da theo nhãn. Kiểm tra thời gian cần chờ trước khi tắm và giữ các thú cưng khác tránh vùng bôi cho đến khi khô.</li>
<li><strong>Vòng cổ phòng ve:</strong> Có thể phù hợp nếu cần thời gian bảo vệ dài hơn. Đọc hướng dẫn về cách đeo, thời điểm thay vòng và việc tiếp xúc với nước.</li>
</ul>
<h2>Kiểm tra nhãn trước khi dùng</h2>
<p>Cân chó trước khi mua và đối chiếu độ tuổi, khoảng cân nặng, loài vật và thời gian nhắc lại trên nhãn. Nếu chó còn quá nhỏ, đang mang thai, có bệnh nền hoặc đang dùng thuốc, hãy hỏi bác sĩ thú y. Nhà có mèo cần đặc biệt cẩn thận với các sản phẩm chỉ dành cho chó. Nếu bé có biểu hiện bất thường sau khi dùng, hãy liên hệ bác sĩ thú y và giữ lại bao bì sản phẩm.</p>
<h2>Phòng ve sau mỗi lần đi dạo</h2>
<p>Kiểm tra quanh tai, cổ, nách và kẽ chân sau khi chó đi qua cỏ rậm. Nếu vẫn thấy nhiều ve dù đã sử dụng sản phẩm đúng hướng dẫn, hãy hỏi bác sĩ thú y về cách xử lý cho chó và môi trường sống trước khi phối hợp thêm sản phẩm.</p>
<p>Tham khảo <a href="https://www.fda.gov/consumers/consumer-updates/safe-use-flea-and-tick-products-pets">hướng dẫn sử dụng an toàn của FDA</a> và <a href="https://www.vet.cornell.edu/departments-centers-and-institutes/riney-canine-health-center/canine-health-topics/flea-and-tick-prevention">hướng dẫn phòng ve của Đại học Cornell</a>.</p>
$article$
),
(
 'cho-cao-o-bao-lau-thi-e', NULL,
 'Cào ổ là một dấu hiệu chuyển dạ sớm ở chó mẹ. Tìm hiểu khoảng thời gian thường gặp và các dấu hiệu cần gọi bác sĩ thú y.',
 $article$
<p class="lead">Chó mẹ có thể đi quanh ổ, cào chỗ nằm, thở hổn hển hoặc bồn chồn trong giai đoạn đầu chuyển dạ. Các dấu hiệu này thường xuất hiện khoảng 6 đến 12 giờ trước khi sinh, song thời gian có thể khác nhau giữa từng bé. Hãy theo dõi thêm các dấu hiệu khác thay vì chỉ đếm thời gian từ lúc cào ổ.</p>
<h2>Chuẩn bị chỗ đẻ và theo dõi</h2>
<p>Đặt ổ ở nơi yên tĩnh, sạch, dễ quan sát. Chuẩn bị khăn sạch và ghi lại thời điểm bắt đầu rặn, xuất hiện dịch hoặc sinh từng chó con. Có sẵn số điện thoại phòng khám và phương án di chuyển nếu cần.</p>
<h2>Khi nào cần gọi bác sĩ thú y?</h2>
<p>Gọi ngay nếu thấy dịch xanh trước khi có chó con và chó con chưa ra, hoặc nếu chó mẹ rặn mạnh hơn 30 phút mà chưa sinh. Hãy hỏi bác sĩ nếu đã hơn hai giờ kể từ chó con trước mà vẫn còn nghi ngờ có con chưa sinh.</p>
<p>Tham khảo <a href="https://www.vet.cornell.edu/departments-centers-and-institutes/riney-canine-health-center/canine-health-information/normal-whelping-process">quá trình sinh bình thường ở chó của Đại học Cornell</a> và <a href="https://vcahospitals.com/know-your-pet/breeding-for-pet-owners-whelping-in-dogs">hướng dẫn của VCA Animal Hospitals</a>.</p>
$article$
),
(
 'cach-lam-pate-cho-meo-ngon-bo-re-tai-nha', 'Cách làm pa-tê gà thưởng cho mèo tại nhà',
 'Dùng thịt gà nấu chín và một ít nước để làm pa-tê không gia vị. Món này phù hợp làm phần thưởng hoặc trộn thêm vào bữa chính.',
 $article$
<p class="lead">Với mèo khỏe mạnh đã quen ăn thịt gà, bạn có thể dùng một ít ức gà và nước luộc không gia vị để làm món pa-tê thưởng. Chia thành nhiều phần nhỏ để tiện sử dụng.</p>
<h2>Chuẩn bị và chế biến</h2>
<ol>
<li>Dùng thịt gà bỏ xương và da. Luộc chín kỹ với nước sạch, không thêm muối, hành, tỏi hoặc nước dùng có nêm sẵn.</li>
<li>Xé nhỏ thịt rồi xay với từng ít nước luộc đến khi được độ mịn vừa ý. Để nguội và dùng muỗng sạch để chia phần.</li>
<li>Cho mèo thử một ít nếu đây là món mới. Cất phần còn lại trong hộp sạch ở tủ lạnh nếu dùng sớm hoặc cấp đông từng phần nhỏ.</li>
</ol>
<h2>Dùng như thức ăn bổ sung</h2>
<p>Pa-tê gà tự làm theo cách này chỉ là món thưởng. Bữa chính vẫn cần khẩu phần đầy đủ và cân đối theo giai đoạn sống. Nếu muốn cho mèo ăn đồ tự nấu hằng ngày, hãy nhờ bác sĩ thú y có chuyên môn dinh dưỡng xây dựng công thức. Với mèo đang ăn chế độ điều trị, hãy hỏi bác sĩ trước khi thêm món mới.</p>
<p>Tham khảo <a href="https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/health-topics/feeding-your-cat">hướng dẫn cho mèo ăn của Đại học Cornell</a>.</p>
$article$
),
(
 'top-10-giong-cho-ep-nhat-the-gioi', '10 giống chó có ngoại hình nổi bật',
 'Làm quen với 10 giống chó dễ nhận ra qua vóc dáng hoặc bộ lông, từ Samoyed lông trắng đến chó Đốm.',
 $article$
<p class="lead">Mỗi người có một gu riêng khi chọn giống chó yêu thích. Danh sách dưới đây giới thiệu 10 giống có ngoại hình dễ nhận biết, cùng những điểm nên chú ý khi tìm hiểu thêm về từng giống.</p>
<h2>10 giống chó và đặc điểm nhận diện</h2>
<ol>
<li><strong>Samoyed:</strong> Lông trắng dày, tai nhỏ dựng và khóe miệng cong.</li>
<li><strong>Siberian Husky:</strong> Tai tam giác, lông hai lớp và nét mặt dễ nhận ra.</li>
<li><strong>Golden Retriever:</strong> Lông vàng, tai rủ và phần lông dài hơn quanh đuôi.</li>
<li><strong>Shiba Inu:</strong> Vóc nhỏ gọn, mặt giống cáo và đuôi cuộn.</li>
<li><strong>Poodle:</strong> Lông xoăn, vóc dáng thanh và có nhiều cỡ.</li>
<li><strong>Border Collie:</strong> Dáng thể thao và nhiều kiểu màu lông.</li>
<li><strong>Dalmatian:</strong> Bộ lông trắng có đốm đen hoặc nâu.</li>
<li><strong>Pembroke Welsh Corgi:</strong> Chân ngắn, thân dài và tai dựng.</li>
<li><strong>Cavalier King Charles Spaniel:</strong> Tai rủ phủ lông dài và mắt tròn.</li>
<li><strong>Pomeranian:</strong> Dáng nhỏ, lông xù dày quanh cổ và đuôi cong trên lưng.</li>
</ol>
<h2>Cân nhắc trước khi đón chó về nhà</h2>
<p>Ngoài dáng vẻ, hãy tìm hiểu mức vận động, lịch chải lông, chi phí chăm sóc và tính cách của từng bé. Gặp chó trực tiếp nếu có thể và hỏi nơi cứu hộ hoặc người chăm sóc về thói quen của bé trước khi quyết định.</p>
<p>Tham khảo <a href="https://www.akc.org/dog-breeds/">danh mục giống chó của American Kennel Club</a>.</p>
$article$
),
(
 'nen-chon-thuc-an-cho-cho-chua-ngu-coc-hay-khong-ngu-coc', NULL,
 'Nhãn có hay không có ngũ cốc chỉ là một thông tin. Hãy xem khẩu phần có đầy đủ dinh dưỡng, phù hợp độ tuổi và sức khỏe của chó hay không.',
 $article$
<p class="lead">Với đa số chó khỏe mạnh, nên ưu tiên thức ăn đầy đủ và cân đối dinh dưỡng, phù hợp với giai đoạn sống và tình trạng của bé. Một sản phẩm có gạo hay yến mạch vẫn có thể phù hợp nếu chó dung nạp tốt.</p>
<h2>Đọc nhãn trước khi chọn</h2>
<p>Tìm thông tin sản phẩm dùng làm thức ăn hoàn chỉnh hay chỉ bổ sung, phù hợp với chó con hay chó trưởng thành, và có hướng dẫn khẩu phần theo cân nặng hay không. Công thức không ngũ cốc có thể dùng đậu, khoai tây hoặc nguồn tinh bột khác.</p>
<h2>Khi nào cần hỏi bác sĩ thú y?</h2>
<p>Nếu chó thường xuyên ngứa, nôn hoặc tiêu chảy, bác sĩ thú y có thể giúp tìm nguyên nhân và hướng dẫn thử khẩu phần loại trừ khi cần. FDA đã xem xét mối liên hệ giữa một số công thức thức ăn và bệnh cơ tim giãn ở chó, với nhiều yếu tố có thể liên quan. Nếu bé có bệnh tim hoặc đang ăn khẩu phần điều trị, hãy trao đổi với bác sĩ trước khi đổi loại.</p>
<p>Tham khảo <a href="https://www.merckvetmanual.com/management-and-nutrition/nutrition-small-animals/dog-and-cat-foods">hướng dẫn dinh dưỡng của Merck Veterinary Manual</a> và <a href="https://www.fda.gov/animal-veterinary/animal-health-literacy/questions-answers-fdas-work-potential-causes-non-hereditary-dcm-dogs">giải đáp của FDA về bệnh cơ tim giãn ở chó</a>.</p>
$article$
),
(
 'cho-shiba-co-phu-hop-voi-ban-khong', NULL,
 'Đánh giá mức vận động, nhu cầu huấn luyện và việc chăm lông trước khi chọn nuôi Shiba Inu.',
 $article$
<p class="lead">Shiba Inu có thể hợp với người muốn một chú chó nhỏ gọn, nhanh nhẹn và có thể dành thời gian đi dạo, chơi và huấn luyện hằng ngày. Mỗi bé có tính cách riêng, nhưng Shiba thường độc lập và có xu hướng đuổi theo vật chuyển động.</p>
<h2>Lịch sinh hoạt và không gian sống</h2>
<p>Nhà có sân hay căn hộ đều cần lịch vận động đều đặn. Dùng dây dắt ở nơi công cộng và kiểm tra cổng, cửa ra vào để phòng chó chạy ra ngoài. Nếu bé thường phải ở một mình nhiều giờ, hãy cân nhắc ai sẽ phụ trách dắt đi dạo và cho bé hoạt động.</p>
<h2>Huấn luyện và chăm lông</h2>
<p>Cho bé làm quen với người, môi trường và thao tác chăm sóc từ từ, kết hợp thưởng để khuyến khích hành vi mong muốn. Shiba có hai lớp lông và có thể rụng nhiều theo mùa, nên chải đều và tăng tần suất khi thay lông.</p>
<p>Tham khảo <a href="https://www.akc.org/expert-advice/dog-breeds/shiba-inu-right-for-you/">hướng dẫn chọn nuôi Shiba Inu của American Kennel Club</a>.</p>
$article$
),
(
 'cho-co-the-nuot-kem-anh-rang-uoc-khong', 'Chó có thể nuốt kem đánh răng được không?',
 'Kem đánh răng dành cho chó có thể dùng theo nhãn khi bé vô tình nuốt một ít lúc chải. Kem của người có thể chứa xylitol, chất độc với chó.',
 $article$
<p class="lead">Chó thường nuốt một ít kem khi chải răng. Hãy dùng loại dành riêng cho chó, với lượng ghi trên nhãn. Kem đánh răng của người có thể chứa xylitol hoặc những thành phần không phù hợp khi chó nuốt.</p>
<h2>Nếu chó vừa ăn kem đánh răng của người</h2>
<p>Giữ tuýp hoặc chụp lại bảng thành phần để cung cấp cho phòng khám. Nếu có xylitol, hoặc chưa biết thành phần hay lượng bé đã ăn, hãy gọi bác sĩ thú y ngay. Cho bác sĩ biết cân nặng, lượng ước tính và thời điểm bé ăn.</p>
<h2>Tập chải răng cho chó</h2>
<p>Để bé làm quen với việc chạm nhẹ quanh mõm trước. Sau đó dùng bàn chải mềm và kem dành cho chó để chải mặt ngoài răng, tập trong những lượt ngắn. Nếu bé có biểu hiện đau, chảy máu lợi hoặc bỏ ăn, hãy cho bé đi khám răng miệng.</p>
<p>Tham khảo <a href="https://vcahospitals.com/roswell/know-your-pet/brushing-teeth-in-dogs">hướng dẫn chải răng của VCA Animal Hospitals</a> và <a href="https://www.fda.gov/consumers/consumer-updates/paws-xylitol-its-dangerous-dogs">thông tin về xylitol của FDA</a>.</p>
$article$
),
(
 'co-nen-tam-cho-cho-thuong-xuyen-vao-mua-he', NULL,
 'Tắm khi lông bẩn hoặc có mùi, dựa trên loại lông và tình trạng da. Biết khi nào chỉ cần lau chân và khi nào nên tắm toàn thân.',
 $article$
<p class="lead">Trời nóng không làm chó cần tắm hằng ngày. Với chó có da khỏe, hãy căn cứ vào lông có bẩn hoặc có mùi, mức hoạt động ngoài trời và khả năng làm khô lông sau khi tắm.</p>
<h2>Chọn giữa lau nhanh và tắm toàn thân</h2>
<p>Nếu chỉ bẩn chân và bụng sau khi đi dạo, lau hoặc rửa riêng vùng bẩn rồi thấm khô. Khi lông bết hoặc bẩn nhiều, chải rối trước, dùng dầu tắm dành cho chó và xả kỹ. Sau đó thấm nước bằng khăn và làm khô đến lớp lông sát da, nhất là với chó lông dày.</p>
<h2>Khi chó có bệnh ngoài da</h2>
<p>Nếu da đỏ, ngứa hoặc có mùi dù đã vệ sinh, hãy hỏi bác sĩ thú y. Chó đang điều trị da có thể cần lịch tắm và sản phẩm riêng theo chỉ định.</p>
<p>Tham khảo <a href="https://vcacanada.com/know-your-pet/grooming-and-coat-care-for-your-dog">hướng dẫn chăm sóc da và lông của VCA Animal Hospitals</a>.</p>
$article$
),
(
 'co-nen-tam-cho-cho-vao-mua-mua', NULL,
 'Chó vẫn có thể tắm vào mùa mưa nếu có chỗ kín gió và làm khô được lông. Lau riêng chân và bụng khi chỉ dính nước hoặc bùn nhẹ.',
 $article$
<p class="lead">Bạn vẫn có thể tắm cho chó vào mùa mưa nếu bé bẩn nhiều và có chỗ ấm, kín gió để làm khô. Nếu chó chỉ ướt chân hoặc dính bùn nhẹ sau khi đi dạo, vệ sinh từng chỗ sẽ nhanh hơn.</p>
<h2>Khi chó vừa đi mưa về</h2>
<p>Dùng khăn thấm nước ở chân và bụng. Rửa phần bùn bám trên bàn chân rồi lau kỹ kẽ ngón. Chải nhẹ các vùng dễ rối như sau tai và dưới chân khi lông đã bớt ẩm.</p>
<h2>Khi cần tắm toàn thân</h2>
<p>Dùng dầu tắm dành cho chó, xả sạch rồi thấm nước bằng khăn. Nếu dùng máy sấy, chọn gió nhẹ không quá nóng và di chuyển đầu sấy liên tục. Kiểm tra lớp lông sát da, nhất là vùng nách, bụng và gốc đuôi. Nếu bé có mùi bất thường kéo dài, gãi nhiều hoặc có vết đỏ, hãy hỏi bác sĩ thú y.</p>
<p>Tham khảo <a href="https://vcacanada.com/know-your-pet/grooming-and-coat-care-for-your-dog">hướng dẫn chăm sóc da và lông của VCA Animal Hospitals</a>.</p>
$article$
),
(
 'mua-4-pate-catidea-real-va-raw-tang-mut-lot-limited-sieu-cute',
 'Lưu trữ chương trình quà tặng pa-tê Catidea',
 'Thông tin lưu trữ về chương trình quà tặng khi mua pa-tê Catidea Real và Raw. Thể lệ và tình trạng áp dụng chưa được xác nhận.',
 $article$
<p class="lead">Bài viết lưu lại thông tin về chương trình mua bốn sản phẩm pa-tê Catidea Real và Raw kèm quà mút lót. Hồ sơ hiện thiếu danh sách sản phẩm áp dụng, thời gian nhận quà và số lượng quà.</p>
<h2>Trước khi đặt hàng</h2>
<p>Xem mục <a href="/shop">Cửa hàng</a> để kiểm tra sản phẩm đang bán. Nếu muốn biết đơn hàng của bạn có được tặng quà hay không, hãy hỏi PawPal và cung cấp tên sản phẩm, số lượng và thời điểm mua để cửa hàng kiểm tra.</p>
$article$
),
(
 'deal-hot-t12-royal-canin-u-len-ke-pawpal-roi-ne',
 'Lưu trữ thông tin Royal Canin T12 tại PawPal',
 'Bài giới thiệu cũ về dòng sản phẩm Royal Canin T12. Xem giá và tình trạng hàng trên trang sản phẩm khi mua.',
 $article$
<p class="lead">Bài giới thiệu trước đây nhắc đến Royal Canin T12 tại PawPal. Thông tin lưu trữ hiện chưa có đủ mã sản phẩm, quy cách đóng gói hoặc điều kiện của chương trình giá ưu đãi.</p>
<h2>Tìm đúng sản phẩm</h2>
<p>Tra tên và quy cách trên <a href="/shop">Cửa hàng</a>. Đối chiếu thông tin trên trang sản phẩm và trong giỏ hàng trước khi đặt. Nếu không thấy đúng quy cách, gửi tên hoặc ảnh bao bì cho PawPal để được kiểm tra.</p>
$article$
),
(
 'san-deal-khai-truong-va-qua-trai-nghiem-tai-cua-hang-moi-cua-pawpal',
 'Lưu trữ thông báo khai trương và quà trải nghiệm PawPal',
 'Thông tin lưu trữ về chương trình khai trương và quà trải nghiệm tại PawPal. Địa điểm, lịch và số lượng quà chưa được xác nhận.',
 $article$
<p class="lead">Thông báo cũ nhắc đến quà trải nghiệm nhân dịp khai trương cửa hàng PawPal. Hồ sơ lưu trữ hiện thiếu ngày tổ chức, địa chỉ chi nhánh và cách đăng ký nhận quà.</p>
<h2>Kiểm tra lịch và địa điểm trước khi đến</h2>
<p>Liên hệ PawPal để hỏi về chi nhánh bạn muốn ghé, giờ mở cửa và chương trình đang diễn ra. Nếu đã có thông báo hoặc mã nhận quà, hãy gửi lại cho cửa hàng để được kiểm tra theo chương trình tương ứng.</p>
$article$
),
(
 'thong-bao-ieu-chinh-gia-mot-so-san-pham-royal-canin-t12-tu-thang-6',
 'Lưu trữ thông báo điều chỉnh giá Royal Canin T12',
 'Thông báo cũ đề cập điều chỉnh giá từ tháng 6. Hãy đối chiếu mã hàng, quy cách và giá hiện tại khi mua.',
 $article$
<p class="lead">Bài này lưu lại thông báo từng đề cập đến việc điều chỉnh giá một số sản phẩm Royal Canin T12 từ tháng 6. Hồ sơ chưa có năm áp dụng, danh sách sản phẩm cụ thể và bảng giá kèm theo.</p>
<h2>Cách kiểm tra giá</h2>
<p>Xem giá của đúng quy cách trên <a href="/shop">Cửa hàng</a> và đối chiếu số tiền trong giỏ hàng. Với đơn đã đặt, hãy dùng mã đơn để PawPal kiểm tra mức giá tại thời điểm giao dịch.</p>
$article$
),
(
 'soft-opening-cua-hang-moi-voi-uu-ai-8-phan-tram-cho-nhung-ngay-au-tien',
 'Lưu trữ ưu đãi 8% dịp mở cửa thử nghiệm PawPal',
 'Thông báo cũ từng đề cập ưu đãi 8% trong những ngày đầu mở cửa thử nghiệm. Thời gian và phạm vi áp dụng chưa được xác nhận.',
 $article$
<p class="lead">Thông báo trước đây đề cập ưu đãi 8% khi PawPal mở cửa thử nghiệm. Hồ sơ lưu trữ chưa ghi rõ ngày áp dụng, chi nhánh tham gia hoặc nhóm sản phẩm và dịch vụ được giảm.</p>
<h2>Kiểm tra ưu đãi hiện tại</h2>
<p>Xem ưu đãi hiển thị trong giỏ hàng hoặc hỏi PawPal về chi nhánh và thời điểm dự kiến mua. Nếu bạn đang đối chiếu một giao dịch cũ, hãy cung cấp mã đơn và thông báo ưu đãi mà bạn nhận được.</p>
$article$
)
)
UPDATE public.blog_post AS post
SET title = coalesce(revisions.title, post.title),
    summary = revisions.summary,
    content = btrim(revisions.content, E' \r\n'),
    updated_at = now()
FROM revisions
WHERE post.slug = revisions.slug
  AND post.status IN ('published', 'da_xuat_ban')
  AND post.summary = 'Tóm tắt cho bài viết ' || post.title || '.'
  AND (post.content LIKE '%Bức tranh toàn cảnh về vấn đề%'
       OR (post.slug = 'co-nen-tam-cho-cho-thuong-xuyen-vao-mua-he' AND post.content LIKE '%Sinh lý học làn da của loài chó%')
       OR (post.slug = 'co-nen-tam-cho-cho-vao-mua-mua' AND post.content LIKE '%Những hiểm họa tiềm ẩn khi tắm chó vào mùa mưa%'));

COMMIT;
