# Chợ Nhà Mình — Sàn đồ cũ 2nd hand Hà Nội

Ứng dụng Next.js (App Router, TypeScript) + Tailwind CSS v4 + Supabase (Postgres & Storage), có chế độ **Local Fallback Mode (`.local-data/`)** để test nhanh trên máy mà chưa cần gắn Supabase.

## Tính năng chính

- **6 quận nội thành Hà Nội**: Ba Đình, Đống Đa, Cầu Giấy, Tây Hồ, Thanh Xuân, Hai Bà Trưng.
- **16 danh mục R04** kèm icon SVG minh họa, bộ lọc giá/tình trạng/quận và phân trang 12 món/trang.
- **Bảng cần mua**: Đăng nhu cầu, sửa/đóng tin của mình, ưu tiên tin mở mới nhất lên đầu.
- **Đăng nhập nhanh (Phương án A)**: Tên + SĐT/Email lưu qua `HttpOnly` signed cookie, dùng chung 1 vai trò cho mua/bán/cần mua, kèm sẵn **Đối tác ảo** để test một mình.
- **Chat & Đề nghị giá (Offer)**: Hỗ trợ đề nghị 1 món hoặc mua gộp nhiều món cùng người bán; khóa món nguyên tử và tự hoàn tiền đề nghị giao cắt khi chốt đơn; nén mọi ảnh upload sang WebP (`maxDimension: 1000`, `quality: 0.8`).
- **Đơn hàng & Bảo toàn dòng tiền**: Tách bạch `Xác nhận tiếp tục mua` với `Đã nhận & kiểm tra hàng`; chỉ giải ngân 97% (trừ 3% phí sàn) sau khi người mua xác nhận đã nhận hàng; cửa sổ hủy trực tiếp 6 giờ trước bàn giao; hỗ trợ hoàn trả và tranh chấp.
- **Ví & Duyệt bill (`/admin`)**: Tải ảnh bill nạp ví vào bucket riêng tư `payment-proofs`, chỉ xem qua `/api/admin/topups/[id]/proof` sau khi đăng nhập PIN `/admin`; có thêm nút nạp thử (Mô phỏng).
- **Module mở rộng**: Giữ `Tối nay lên kệ` (gợi ý tự nguyện cho chủ món) và `Gửi hộ & kho` (cho đơn đã chốt, 6.000đ/km chặng có hàng qua 2 kho mẫu).

## Chạy cục bộ

```bash
npm install
npm run dev
```

Mở [http://localhost:3000](http://localhost:3000) và trang quản trị [http://localhost:3000/admin](http://localhost:3000/admin) (PIN mặc định khi dev local là `1234` nếu chưa đặt `ADMIN_PIN`).

## Lưu trữ bản tiệm tạp hóa cũ

Bản MVP tiệm tạp hóa gia đình dựng trước đó đã được nén lưu riêng tại `archive/cho-nha-minh-grocery-mvp.zip` (không chứa `.env.local`).
