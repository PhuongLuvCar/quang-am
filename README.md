# Tủ Đọc Quang Âm 2.0.0

Thư viện truyện cá nhân và sổ tay nguồn đọc trực tuyến của **PhuongLuvCar**. Mã nguồn ở [PhuongLuvCar/quang-am](https://github.com/PhuongLuvCar/quang-am), nhánh `main`. Website GitHub Pages là [Tủ Đọc Quang Âm](https://phuongluvcar.github.io/quang-am/).

## Thư viện cá nhân

1. Chọn **Thư viện cá nhân → Nhập tài liệu**. Có thể chọn cùng lúc PDF, DOCX, EPUB và TXT. Chỉ nhập tài liệu bạn có quyền sử dụng.
2. Xem tệp nào đọc được, chương trùng, mốc chương hoặc phần còn thiếu và mục lục. Chọn tên sách mới hoặc chọn một sách đã có để bổ sung. Bấm **Xác nhận nhập** để lưu.
3. Mở sách. **Mục lục** có tìm kiếm số chương, tiêu đề và văn bản ngay trong sách. **Kiểu đọc** có nền giấy, sáng hoặc tối, kiểu chữ, cỡ chữ, chiều rộng và giãn dòng. Trình đọc lưu vị trí trong văn bản hoặc số trang và vị trí cuộn của PDF.
4. Dùng **Xuất sao lưu** để lưu tệp ZIP chứa sách, tài liệu gốc, mục lục, dấu trang và tùy chỉnh kiểu đọc. **Nhập sao lưu** xem trước rồi gộp vào dữ liệu hiện có. Mốc đọc mới hơn được giữ. Tùy chọn kiểu đọc từ tệp được dùng nếu thiết bị chưa có tùy chọn riêng.

Hệ thống nhận dạng tiêu đề dạng **Chương 12**, **Hồi IV**, **Chapter 4** và phần đánh số. DOCX giữ thứ tự đoạn, EPUB giữ thứ tự trong spine và TXT hỗ trợ UTF-8, UTF-16 có BOM hoặc Windows-1258 khi thiếu UTF-8 hợp lệ. Văn bản trùng sau khi chuẩn hóa khoảng trắng chỉ gộp khi số chương và số phần cũng khớp. Hai đoạn khác nhau cùng số chương hoặc tiêu đề được giữ để đối chiếu. Khoảng trống chỉ được báo giữa đầu dãy và mốc cao nhất đã nhập.

PDF có thể đọc theo trang nguyên bản bằng nút trong mục lục. Tính năng trích xuất không có OCR. Chất lượng văn bản phụ thuộc lớp chữ của PDF và thứ tự các khối trong tệp. PDF khóa mật khẩu cần được mở khóa trước khi nhập. EPUB và DOCX hiển thị dạng văn bản; định dạng phức tạp và hình minh họa không đi theo phần văn bản đã trích xuất. Trình đọc dùng giao diện tập trung nếu trình duyệt không hỗ trợ toàn màn hình gốc.

## Lưu trữ và ngoại tuyến

- Thư viện cá nhân dùng cơ sở dữ liệu IndexedDB `qa-personal-library` theo từng tên miền và hồ sơ trình duyệt. Một giao dịch lưu đồng thời sách, tài liệu mới và dữ liệu khôi phục. Phiên bản thư viện được đối chiếu trước khi ghi để tránh ghi đè dữ liệu từ tab khác.
- Mỗi tệp tối đa 32 MiB. Thư viện hỗ trợ tối đa 64 MiB tệp gốc và 12 triệu ký tự văn bản. Ứng dụng kiểm tra dung lượng ước tính và yêu cầu lưu trữ bền vững khi trình duyệt hỗ trợ. Quyền này do trình duyệt quyết định. Giữ tệp ZIP riêng tư để khôi phục khi mất hồ sơ trình duyệt hoặc đổi thiết bị.
- Service Worker lưu giao diện, trình đọc, mã xử lý tài liệu và tài nguyên PDF cùng tên miền. Mở online một lần để PWA hoàn tất lưu tài nguyên. Sau đó có thể mở thư viện, nhập và đọc tài liệu cục bộ khi mất mạng. Đổi bộ nhớ đệm ứng dụng không xóa IndexedDB.
- Thư viện chỉ xử lý tệp trên thiết bị. EPUB được đọc từ cây tài liệu tách biệt và chỉ chuyển văn bản thuần vào trình đọc. PDF được vẽ lên canvas qua PDF.js, tắt đánh giá mã và biểu mẫu XFA, không cài môi trường chạy script PDF. Giao diện thư viện dùng phông chữ sẵn có trên thiết bị.

## Nguồn trực tuyến

Chế độ cũ vẫn giữ Tiên Hiệp Lâu, TruyenHay và Việt Nam Thư Quán, cùng dấu trang, lịch sử và sao lưu JSON riêng. Trang truyện bên ngoài cần mạng. Dùng [hướng dẫn chuyển tiến độ](REPOSITORY_MIGRATION.md) cho dấu trang nguồn trực tuyến từ website cũ. Tệp ZIP của thư viện cá nhân dùng riêng cho sách và tiến độ trong thư viện.

## Chạy và kiểm thử cục bộ

Từ `D:\Projects\quang-am`, dùng Node.js 22 để mở bản xem trước và chạy kiểm thử.

```powershell
node tests/preview.cjs
node --check app.js
node --check sw.js
node --test tests/reader.test.cjs tests/library.test.mjs
node tests/library-browser.cjs
```

Mở [bản xem trước thư viện](http://localhost:8002/quang-am/library.html). Kiểm thử trình duyệt dùng Chrome trên Windows theo mặc định. Có thể đặt `QUANG_AM_CHROMIUM` tới tệp thực thi Chromium khác. Các tài liệu kiểm thử đều được sinh từ mã kiểm thử. Dữ liệu cục bộ cổng 8002 tách riêng khỏi website GitHub Pages.

## GitHub Pages và quyền nội dung

GitHub Pages phục vụ trực tiếp từ `main` và `/(root)` với `.nojekyll`. Chỉ triển khai bản nâng cấp sau khi chủ dự án phê duyệt. [Tài liệu GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

Nguồn trực tuyến chỉ chứa liên kết trực tiếp và nhãn **Chương N**. Danh mục tên chương cũ được lưu ngoài Git. Giữ tài liệu và sao lưu cá nhân ngoài kho mã hoặc trong thư mục riêng bị Git bỏ qua. Các bản PDF.js và fflate trong `vendor/` được ghim phiên bản và có giấy phép kèm theo.
