# Workspace Rules (`f:\cho-nha-minh`)

Bộ quy tắc làm việc chung cho dự án **Chợ Nhà Mình — Sàn mua bán/trao đổi đồ 2nd hand tại Hà Nội** (kế thừa nền tảng bảo mật, nén ảnh và duyệt bill từ `tratienchotoi` tại `f:\Web coding`).
Mục tiêu của người dùng (**"bro"**): **vừa làm vừa học từ cơ bản**, ưu tiên hiểu bản chất nhưng vẫn ra sản phẩm gọn nhẹ, mượt trên điện thoại và chạy ổn định trên Vercel Free/Hobby + Supabase.

---

## 1. Giao tiếp & Hướng dẫn (Vừa làm vừa học)
- **Ngôn ngữ & Xưng hô:** Giao tiếp bằng tiếng Việt tự nhiên, xưng **mình** gọi người dùng là **bro**, đi thẳng vào trọng tâm.
- **Giải thích dễ hiểu:** Khi dùng thuật ngữ kỹ thuật (SSR, API route, RLS, HttpOnly cookie, WebP, atomic lock...), giải thích ngắn gọn trong 1–2 câu bằng ngôn ngữ đời thường.
- **Kỷ luật bằng chứng:** Phân biệt rõ ràng giữa `Verified` (đã chạy thật/kiểm chứng), `Simulated` (chế độ mô phỏng/đối tác ảo/nạp thử), và `Unverified` (chưa kiểm chứng hoặc chưa gắn môi trường thật). Không tự khẳng định sẵn sàng thu tiền thật khi còn dùng cơ chế mô phỏng.
- **Không tự đoán khi mơ hồ:** Nếu yêu cầu còn thiếu thông tin quan trọng, hỏi rõ bro trước khi viết code.

## 2. Quy trình làm việc chuẩn
- **Kế hoạch trước, code sau:** Với tính năng mới hoặc thay đổi lớn (từ 3 file trở lên hoặc đổi cấu trúc), luôn trình bày **kế hoạch ngắn gọn từng bước** và chờ bro đồng ý trước khi sửa code.
- **Chia nhỏ từng vòng (Iterative):** `Khung & Schema` → `Logic & API` → `Giao diện Mobile-first` → `Kiểm thử & Deploy`.
- **Cập nhật file mới/cách làm mới:** Nếu có thêm quy ước mới, đề xuất cập nhật lại file `AGENTS.md` này.

## 3. Nghiệp vụ & Kiến trúc Sàn 2nd Hand Chợ Nhà Mình
- **Phạm vi địa bàn:** 6 quận Hà Nội cố định (`Ba Đình`, `Đống Đa`, `Cầu Giấy`, `Tây Hồ`, `Thanh Xuân`, `Hai Bà Trưng`).
- **Danh mục & Tình trạng:** Đúng **16 danh mục R04** kèm icon SVG minh họa; chỉ có 2 tình trạng (`Còn mới`, `Đã sử dụng`). Một vai trò người dùng thống nhất (vừa đăng bán, vừa mua, vừa đăng tin Cần mua).
- **Đăng nhập nhanh (Phương án A):** Tên + Email hoặc SĐT lưu trong DB, giữ phiên bằng `HttpOnly` signed cookie (`cho_nha_minh_user`), hỗ trợ nhiều người dùng thật và có sẵn **đối tác ảo** (`is_virtual`) để tự test một mình.
- **Bất biến tiền & giao dịch (không được phá vỡ):**
  - Đề nghị giá (Offer) **chỉ giữ tiền hàng**, hỗ trợ mua 1 món hoặc mua gộp nhiều món cùng 1 người bán. Chấp nhận đề nghị phải khóa nguyên tử món và hoàn tiền các đề nghị giao cắt về đúng ví từng người mua gốc.
  - Phí sàn mô phỏng **3%** tiền hàng (`97%` cho người bán, `3%` phí sàn); tiền cước giao dịch vụ sàn trả riêng, không gộp vào tiền hàng.
  - Tách bạch rõ **Xác nhận mua** (`buy_confirmed_at`) và **Xác nhận đã nhận & kiểm tra hàng** (`receive_order`). Chỉ nút xác nhận đã nhận hàng mới giải ngân; mọi tranh chấp (`disputed`) chặn giải ngân.
  - Hủy đơn trực tiếp chỉ áp dụng trong **cửa sổ 6 giờ** trước bàn giao; sau bàn giao phải đi qua quy trình hoàn trả hoặc tranh chấp.
- **Ví & Duyệt bill nạp ví (Cách 1):**
  - Người dùng quét mã QR tĩnh của sàn (do `/admin` upload), chuyển khoản rồi tải ảnh bill nén WebP lên bucket riêng tư (`payment-proofs`).
  - Admin đăng nhập `/admin` bằng PIN, xem ảnh bill qua API Route xác thực (`/api/admin/topups/[id]/proof`) và duyệt cộng tiền vào ví người dùng.
  - Có nút nạp thử mô phỏng gắn nhãn rõ `Mô phỏng` để tiện test luồng nhanh.
- **Module mở rộng (Lab):**
  - Giữ **`Tối nay lên kệ`** (gợi ý tự nguyện cho chủ món, tuyệt đối không tự giảm giá hay tạo khan hiếm giả) và **`Gửi hộ & kho`** (chỉ dành cho đơn đã chốt, 1 món, cước mẫu `6.000đ/km` chặng có hàng qua 2 kho mẫu).
  - **Ẩn hoàn toàn**: `Bán hộ`, `Tài xế thử`, `Xếp lộ trình`.

## 4. Tối ưu tài nguyên Free Tier & Giao diện
- **Nén ảnh phía client:** Toàn bộ ảnh upload (ảnh món, ảnh chat, ảnh bàn giao, ảnh QR, ảnh bill) nén ngay trên trình duyệt sang **WebP** (`maxDimension: 1000`, `quality: 0.8`) qua `src/lib/image-compress.ts`. Không lưu chuỗi base64 ảnh vào snapshot đơn hàng.
- **Giao diện mobile-first:** Tông màu ấm áp, gần gũi kiểu chợ Hà Nội (`#FAF6EF`, `#2E6F40`, `#B45309`), chữ Be Vietnam Pro, điều hướng 5 mục cốt lõi + popover tài khoản + thanh dưới cho mobile.
- **Chuẩn web hiện đại (Modern Web Guidance):** Dùng `<dialog>` gốc (`NativeDialog`), semantic HTML (`<search>`, `<form>`, `<label>`), `tabular-nums`, `overscroll-behavior: contain`, kích thước ô nhập `>= 16px` tránh zoom iOS.

## 5. An toàn, Bảo mật & Kiểm chứng
- **Tuyệt đối không lộ bí mật:** Không ghi trực tiếp API key, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_PIN`, `ADMIN_SESSION_SECRET` vào mã nguồn. Luôn đặt trong `.env.local` (trên máy) hoặc Vercel Environment Variables.
- **Database & RLS:** Bật **RLS** trên toàn bộ các bảng trong `supabase/schema.sql`, có cột `deleted_at` để xóa mềm và hỗ trợ **Local Fallback Mode (`.local-data/`)** khi chưa gắn Supabase.
- **Không phá hủy ngoài ý muốn:** Không sửa repo `f:\Web coding`, không tự xóa dữ liệu thật hay force-push Git khi bro chưa đồng ý.
- **Kiểm chứng thực tế:** Sau khi sửa code, luôn chạy `npm run typecheck`, `npm run lint`, `npm run build`, test domain và kiểm thử trình duyệt Mobile + Desktop trước khi báo xong.
