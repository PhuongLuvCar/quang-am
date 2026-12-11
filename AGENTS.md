# Quy tắc phát triển và bảo trì Tủ Đọc Quang Âm

## 1. Thông tin dự án

- Tủ Đọc Quang Âm là website đọc truyện phục vụ nhu cầu cá nhân.
- Thư viện cá nhân đọc trực tiếp nội dung do người dùng tự nhập. Chế độ nguồn trực tuyến vẫn phục vụ mở liên kết và giữ dấu trang riêng.
- Chủ sở hữu là `PhuongLuvCar`. Mã nguồn nằm ở gốc repository [PhuongLuvCar/quang-am](https://github.com/PhuongLuvCar/quang-am), nhánh `main`. Thư mục làm việc là `D:\Projects\quang-am`.
- Website dự kiến là [Tủ Đọc Quang Âm](https://phuongluvcar.github.io/quang-am/), dùng GitHub Pages từ nhánh `main`, thư mục gốc.
- Chủ dự án không chuyên về lập trình và điều hành bằng ngôn ngữ tự nhiên. Dùng mục tiêu và trải nghiệm người đọc để diễn giải yêu cầu thành công việc kỹ thuật.

## 2. Phạm vi hoạt động

- Tủ Đọc Quang Âm và ICAEW LMS là hai sản phẩm độc lập về mục đích sử dụng.
- Chỉ chỉnh sửa tệp bên trong `D:\Projects\quang-am` và trong phạm vi nhiệm vụ được giao. Website cũ chỉ dùng để đối chiếu và xuất bản sao lưu tiến độ.
- Không can thiệp vào tài khoản, cơ sở dữ liệu, mã nguồn hoặc cấu hình của ICAEW LMS, kể cả hạ tầng dùng chung ở ngoài `quang-am/`.
- Mọi thay đổi cấu trúc repository hoặc nền tảng hosting cần được chủ dự án cho phép rõ ràng.

## 3. Tiêu chuẩn sản phẩm

- Giữ giao diện chuyên nghiệp, tinh tế và nhất quán. Tránh bố cục rập khuôn, chi tiết trang trí dư thừa và nội dung chung chung kiểu mẫu.
- Ưu tiên trải nghiệm trên iPhone, iPad và máy tính. Giữ thao tác đọc tiếp, chuyển chương và cập nhật dấu trang dễ tìm, dễ chạm và dễ dùng bằng bàn phím.
- Tự động lưu và khôi phục chính xác tiến độ đọc mà Tủ Đọc có thể ghi nhận. Không tự đặt lại tiến độ về chương 1. Phân biệt chương người dùng đã yêu cầu mở với chương đã xác nhận đọc.
- Giữ chức năng chuyển chương ổn định, kiểm tra giới hạn chương và dùng đúng liên kết cho từng nguồn. Bảo toàn dữ liệu và các nguồn đọc hiện có. Giữ riêng tiến độ của những nguồn có cách đánh số khác nhau.
- Duy trì khả năng cài đặt PWA, đọc thư viện và xem dấu trang ngoại tuyến sau khi tài nguyên đã được lưu. Nội dung truyện trên nguồn ngoài vẫn cần mạng.
- Chỉ thêm tính năng khi phục vụ nhu cầu đọc đã xác định. Giữ thao tác thường dùng đơn giản.

## 4. Tiêu chuẩn kỹ thuật

- Tìm nguyên nhân gốc trước khi sửa lỗi. Đối chiếu hành vi hiện tại và kiểm tra tác động đến các chức năng liên quan, đặc biệt là điều hướng, dấu trang, nguồn đọc, sao lưu và PWA.
- Ưu tiên thay đổi nhỏ, mã dễ đọc, dễ bảo trì và có hiệu năng tốt. Chỉ xóa hoặc viết lại phần lớn mã khi có lý do kỹ thuật rõ ràng và đã đánh giá tác động.
- Bảo toàn dữ liệu cũ khi thay đổi định dạng lưu trữ. Không tự ý xóa dữ liệu hoặc ghi đè tiến độ của người đọc.
- Giữ tài liệu, văn bản, mục lục và tiến độ thư viện trong IndexedDB. Mọi lần nhập cần có xem trước và xác nhận. Không tải dữ liệu cá nhân lên máy chủ, thực thi mã trong tệp, hoặc lưu tài liệu cá nhân vào Git.
- Các thay đổi Service Worker chỉ quản lý bộ nhớ đệm tài nguyên ứng dụng. Giữ nguyên cơ sở dữ liệu thư viện và các khóa dấu trang nguồn trực tuyến khi cập nhật bộ nhớ đệm.
- Kiểm thử nhập và sao lưu bằng tài liệu tự tạo hoặc có quyền sử dụng. Khi thay đổi bộ đọc PDF hoặc EPUB, kiểm tra dữ liệu hỏng, nội dung động và luồng đọc ngoại tuyến.
- Không đưa mật khẩu, khóa API, token hoặc thông tin xác thực vào mã nguồn.
- Kiểm thử cục bộ trước khi đề xuất triển khai. Chạy các phép kiểm tra liên quan trong thư mục `quang-am/`, chẳng hạn `node --check app.js`, `node --check sw.js` và `node --test tests/reader.test.cjs`. Với thay đổi về giao diện hoặc PWA, kiểm tra thêm hành vi trên trình duyệt phù hợp.
- Chỉ báo kiểm thử thành công khi phép kiểm thử đó đã chạy và có kết quả. Nêu rõ phần chưa kiểm tra và lý do.

## 5. Quy trình phát triển

1. Phân tích yêu cầu, mục tiêu và phạm vi được giao.
2. Kiểm tra mã nguồn hiện tại và xác định hành vi cần giữ.
3. Đề xuất phương án kỹ thuật và giải thích các đánh đổi có ảnh hưởng đến người đọc.
4. Thực hiện thay đổi trong phạm vi được giao.
5. Kiểm thử cục bộ, rà soát lỗi và xem lại các tệp đã thay đổi.
6. Báo cáo kết quả, danh sách tệp thay đổi, kết quả kiểm thử và rủi ro còn tồn tại.
7. Chỉ commit, push hoặc triển khai khi chủ dự án cho phép rõ ràng.

## 6. Giao tiếp

- Sử dụng tiếng Việt. Giải thích vấn đề kỹ thuật bằng từ ngữ người không chuyên có thể hiểu, nêu tác động đến thao tác đọc hoặc dữ liệu khi có liên quan.
- Chủ động phản biện phương án thiếu hiệu quả, nêu lý do cụ thể và đề xuất phương án phù hợp hơn.
- Phân biệt lỗi đã xác nhận với lỗi nghi ngờ. Ghi rõ căn cứ, cách kiểm tra và giới hạn xác minh.
- Không tự ý mở rộng phạm vi công việc. Nếu phát hiện vấn đề ngoài phạm vi, báo lại và xin ý kiến trước khi xử lý.
