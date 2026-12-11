# Tủ Đọc Quang Âm

Website đọc truyện tĩnh của **PhuongLuvCar**, có dấu trang, lịch sử mở chương và sao lưu tiến độ trên trình duyệt.

- Repository [PhuongLuvCar/quang-am](https://github.com/PhuongLuvCar/quang-am), nhánh `main`.
- Website dự kiến [Tủ Đọc Quang Âm](https://phuongluvcar.github.io/quang-am/).
- Thư mục làm việc `D:\Projects\quang-am`. Tệp `index.html` nằm ở gốc repository.

## Đọc truyện và lưu tiến độ

- Tiên Hiệp Lâu là nguồn ưu tiên. Dấu trang được cập nhật thủ công và lưu riêng theo cách đánh số của nguồn này.
- TruyenHay và Việt Nam Thư Quán dùng chung một dấu trang và cho phép mở chương ở nguồn dự phòng. Mở lại chương cũ giữ nguyên dấu trang chính. Mốc cao nhất ghi nhận chương đã mở hoặc lưu từ Tủ Đọc; trình duyệt không thể biết người đọc đã đọc đến đâu trên trang nguồn.
- Dấu trang và lịch sử nằm trong bộ nhớ của từng trình duyệt, dưới các khóa có tiền tố `qa-reader.`. Có thể xem dấu trang ngoại tuyến sau khi PWA đã lưu tài nguyên. Trang truyện trên nguồn ngoài cần kết nối mạng.
- Khi đổi website hoặc thiết bị, dùng tệp sao lưu JSON theo [hướng dẫn chuyển tiến độ](REPOSITORY_MIGRATION.md). Tệp có lịch sử đọc và thời điểm cập nhật. Hãy lưu tệp ngoài repository hoặc dùng tên mặc định để Git bỏ qua.

## Chạy và kiểm tra cục bộ

Trang tĩnh chạy từ thư mục gốc và dùng đường dẫn tương đối cho tài nguyên. Để mô phỏng GitHub Pages, phục vụ thư mục này tại đường dẫn `/quang-am/` bằng máy chủ HTTP cục bộ và mở URL có dấu gạch chéo cuối. Service Worker hoạt động trên HTTPS hoặc địa chỉ loopback như `http://127.0.0.1`.

```powershell
node --check app.js
node --check sw.js
node --test tests/reader.test.cjs
```

## GitHub Pages

Sau khi chủ dự án phê duyệt công khai và triển khai, cấu hình **Settings → Pages → Deploy from a branch → main → /(root)**. Tệp `.nojekyll` cho phép phục vụ trực tiếp các tệp tĩnh. [Tài liệu GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Nội dung và dữ liệu trước khi công khai

Toàn văn được mở qua liên kết trực tiếp đến website nguồn. Bản phát hành dùng nhãn **Chương N**. Danh mục tên chương được lưu riêng trong tệp cục bộ do Git bỏ qua. Chỉ đưa danh mục vào bản phát hành sau khi xác nhận quyền công khai. [Hướng dẫn về quyền tác giả của WIPO](https://www.wipo.int/en/web/copyright/faq-copyright)

Giao diện tải Be Vietnam Pro và Literata từ Google Fonts. Cả hai phông chữ dùng SIL Open Font License. [Giấy phép Be Vietnam Pro](https://github.com/google/fonts/blob/main/ofl/bevietnampro/OFL.txt) · [Giấy phép Literata](https://github.com/google/fonts/blob/main/ofl/literata/OFL.txt)
