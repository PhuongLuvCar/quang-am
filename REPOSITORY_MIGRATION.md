# Chuyển tiến độ sang Tủ Đọc Quang Âm mới

Dấu trang gắn với tên miền và hồ sơ trình duyệt hoặc ứng dụng đã dùng để đọc. Khi chuyển sang tên miền mới, dùng chức năng sao lưu có sẵn. Cách này cũng áp dụng cho tiến độ lưu trong ứng dụng đã thêm vào màn hình chính.

1. Mở [Tủ Đọc trên website cũ](https://accountinglms.github.io/quang-am/) bằng đúng trình duyệt, hồ sơ hoặc ứng dụng nơi hiển thị tiến độ bạn muốn giữ.
2. Trong **Sao lưu & chuyển toàn bộ tiến độ**, chọn **Xuất bản sao lưu**. Giữ tệp JSON ở nơi riêng tư. Có thể xuất riêng cho từng thiết bị nếu các thiết bị lưu tiến độ khác nhau.
3. Khi [website mới](https://phuongluvcar.github.io/quang-am/) hoạt động, mở bằng trình duyệt hoặc ứng dụng bạn sẽ dùng để đọc. Nếu đã có tiến độ trên bản mới, xuất thêm bản sao lưu của bản mới trước khi nhập.
4. Chọn **Nhập bản sao lưu**, mở tệp từ bản cũ, đối chiếu nội dung xem trước rồi chọn **Xác nhận khôi phục**.
5. Kiểm tra chương hiện tại, nguồn đã chọn, mốc cao nhất, lịch sử và dấu trang Tiên Hiệp Lâu. Tải lại trang để kiểm tra dữ liệu đã được lưu. Giữ lại tệp gốc và dữ liệu ở website cũ cho đến khi đã kiểm tra xong trên từng thiết bị bạn dùng.

Bản sao lưu phân biệt dấu trang Tiên Hiệp Lâu với dấu trang TruyenHay và Việt Nam Thư Quán. Mốc Tiên Hiệp Lâu được chuyển nếu có trong tệp. Khi nhập vào nơi đã có tiến độ, dấu trang chính lấy từ tệp, mốc cao nhất lấy giá trị lớn hơn và lịch sử được gộp tối đa 12 mục. Nếu chương hiện tại đổi, chương trước khi nhập vẫn có thể khôi phục bằng nút hoàn tác. Trên trình duyệt mới, dấu trang trước trong tệp cũng được khôi phục nếu có.

Chức năng **Sao chép liên kết mang dấu trang sang máy khác** mang theo chương chính và nguồn đang chọn. Dùng tệp JSON để chuyển thêm mốc cao nhất, lịch sử và dấu trang Tiên Hiệp Lâu.

Nếu bản cũ không truy cập được, giữ nguyên dữ liệu trình duyệt và các tệp sao lưu đã có. Khi chỉ còn nhớ số chương, có thể nhập thủ công ở website mới cho từng nhóm nguồn.
