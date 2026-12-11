# Thư viện bên thứ ba

- `fflate.mjs` là bản ESM cho trình duyệt của [fflate 0.8.3](https://github.com/101arrowz/fflate/releases/tag/v0.8.3), lấy từ gói npm chính thức. Giấy phép nằm trong `fflate-LICENSE.txt`.
- `pdf.min.mjs` và `pdf.worker.min.mjs` là bản legacy của [PDF.js 5.4.624](https://github.com/mozilla/pdf.js/releases/tag/v5.4.624), lấy từ `pdfjs-dist` trên npm. Hai tệp phải được cập nhật cùng phiên bản. Giấy phép nằm trong `pdfjs-LICENSE.txt`.
- `pdf-resources.zip` gói nguyên các thư mục `cmaps/` và `standard_fonts/` của cùng phiên bản PDF.js, kèm giấy phép bên trong. `pdf-assets/` chứa tài nguyên giải mã ảnh, profile màu cùng giấy phép tương ứng. Service Worker chỉ lưu mã và tài nguyên tĩnh cần khi đọc ngoại tuyến.
