# Koctavo

App ghi chú markdown cho máy tính, gọn và yên tĩnh. Ghi chú của bạn là các tệp `.md` bình thường, nằm trong thư mục bạn chọn. Không tài khoản, không máy chủ.

[English](README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/dark.png">
  <img src="media/light.png" alt="Một ghi chú trong Koctavo, có liên kết, danh sách việc và bảng">
</picture>

## App làm được gì

- **Viết markdown và thấy ngay kết quả**: tiêu đề, việc cần làm, bảng, ảnh và code được trình bày sẵn, còn tệp vẫn là markdown thuần. Bạn xem được bản gốc bất cứ lúc nào.
- **Liên kết ghi chú** bằng `[[`, tự cập nhật liên kết khi đổi tên ghi chú, và vẽ thành sơ đồ.
- **Tìm** ghi chú theo tên hoặc nội dung.
- **Nhiều tab, và hai ghi chú cạnh nhau.**
- **Giao diện sáng và tối**, tiếng Việt và tiếng Anh, dùng được mọi phông chữ có trên máy.
- **Chạy không cần mạng.** Koctavo không thu thập gì và không gửi ghi chú của bạn đi đâu. Liên kết web chỉ mở trong trình duyệt khi bạn bấm vào.

## Cài đặt

Dành cho Windows 10 và 11, bản 64-bit.

1. Tải `Koctavo-Setup-<phiên bản>.exe` từ trang Releases của repo này, đừng tải ở nơi khác.
2. Chạy tệp vừa tải. App chỉ cài cho riêng bạn, không cần quyền quản trị.
3. Chọn thư mục chứa ghi chú, hoặc tạo thư mục mới.

Bộ cài chưa được ký số nên Windows có thể hiện "Windows protected your PC". Để chắc rằng tệp tải về đúng là bản đã phát hành, hãy so mã SHA-256 của nó với mã trong phần ghi chú phát hành:

```powershell
Get-FileHash .\Koctavo-Setup-0.1.0.exe
```

Gỡ Koctavo sẽ xóa luôn cài đặt và danh sách kho của app. Ghi chú của bạn vẫn ở nguyên chỗ cũ.

## Trước khi dùng

Koctavo là bản đầu của một dự án cá nhân, miễn phí, được cung cấp nguyên trạng và không kèm bảo hành. App đọc và ghi trực tiếp lên các tệp trong thư mục bạn chọn, vì vậy **hãy sao lưu những ghi chú quan trọng**.

App mới chỉ chạy thử trên Windows 11. Mã nguồn có chuẩn bị cho macOS nhưng chưa ai thử.

Tôi làm dự án này lúc rảnh, nên có thể không trả lời hết mọi góp ý hay thêm mọi tính năng.

## Tự build

Xem phần [Build it yourself](README.md#build-it-yourself).

## Bảo mật

Nếu tìm thấy lỗ hổng, vui lòng báo riêng theo hướng dẫn trong [SECURITY.md](SECURITY.md).

## Giấy phép

[MIT](LICENSE) © 2026 Kai. Bản cài có kèm giấy phép của các thư viện và phông chữ trong `THIRD-PARTY-LICENSES.md`, cùng giấy phép của Electron và Chromium.

Koctavo là dự án độc lập, không liên kết với Obsidian hay các sản phẩm khác có tên Octavo.
