# Workspace Rules (`f:\cho-nha-minh`)

Bộ quy tắc làm việc chung cho dự án **Sạp đồ Si — Sàn mua bán/trao đổi đồ cũ siêu cục bộ tại Hà Nội**.
Mục tiêu của người dùng (**"bro"**): **vừa làm vừa học từ cơ bản**, ưu tiên hiểu bản chất nhưng vẫn ra sản phẩm gọn nhẹ, mượt trên điện thoại và chạy ổn định trên Vercel Free/Hobby + Supabase.

---

## 1. Giao tiếp & Hướng dẫn (Vừa làm vừa học)
- **Ngôn ngữ & Xưng hô:** Giao tiếp bằng tiếng Việt tự nhiên, xưng **mình** gọi người dùng là **bro**, đi thẳng vào trọng tâm.
- **Giải thích dễ hiểu:** Khi dùng thuật ngữ kỹ thuật (SSR, API route, RLS, HttpOnly cookie, WebP, atomic lock...), giải thích ngắn gọn trong 1–2 câu bằng ngôn ngữ đời thường.
- **Kỷ luật bằng chứng:** Phân biệt rõ ràng giữa `Verified` (đã chạy thật/kiểm chứng), `Simulated` (chế độ mô phỏng nếu bật `NEXT_PUBLIC_SANDBOX_MODE=true`), và `Unverified` (chưa kiểm chứng hoặc chưa gắn môi trường thật). Không tự khẳng định sẵn sàng thu tiền thật khi còn dùng cơ chế thủ công/thử nghiệm.
- **Không tự đoán khi mơ hồ:** Nếu yêu cầu còn thiếu thông tin quan trọng, hỏi rõ bro trước khi viết code.

## 2. Quy trình làm việc chuẩn
- **Kế hoạch trước, code sau:** Với tính năng mới hoặc thay đổi lớn (từ 3 file trở lên hoặc đổi cấu trúc), luôn trình bày **kế hoạch ngắn gọn từng bước** và chờ bro đồng ý trước khi sửa code.
- **Chia nhỏ từng vòng (Iterative):** `Khung & Schema` → `Logic & API` → `Giao diện Mobile-first` → `Kiểm thử & Deploy`.
- **Cập nhật file mới/cách làm mới:** Nếu có thêm quy ước mới, đề xuất cập nhật lại file `AGENTS.md` này.

## 3. Nghiệp vụ & Kiến trúc Sàn Sạp đồ Si
- **Phạm vi địa bàn:** 6 quận Hà Nội cố định (`Ba Đình`, `Đống Đa`, `Cầu Giấy`, `Tây Hồ`, `Thanh Xuân`, `Hai Bà Trưng`), hỗ trợ thêm **Cụm chung cư / Điểm hẹn gợi ý** (không lộ số phòng).
- **Danh mục & Tình trạng:** Đúng **16 danh mục R04** dùng bộ SVG minh họa ấm áp Sạp đồ Si (`src/lib/category-icons.ts`) trình bày 1 hàng cuộn ngang (icon trên, chữ tối đa 2 dòng dưới); chỉ có 2 tình trạng (`Còn mới`, `Đã sử dụng`) kèm tooltip giải thích `(i)`. Một vai trò người dùng thống nhất (vừa đăng bán, vừa mua, vừa đăng tin Cần mua).
- **Đăng nhập nhanh (Phương án A):** Tên + Email hoặc SĐT lưu trong DB, giữ phiên bằng `HttpOnly` signed cookie (`cho_nha_minh_user`).
- **Bất biến tiền & giao dịch (không được phá vỡ):**
  - Đề nghị giá (Offer) **KHÔNG khóa tiền khi gửi**, hỗ trợ mua 1 món hoặc mua gộp nhiều món cùng 1 người bán. Nếu ví chưa đủ tiền lúc gửi, người mua có **1 giờ** để nạp thêm (`fundingDeadlineAt`); quá 1 giờ chưa đủ sẽ tự động hủy (`insufficient_balance`).
  - Chỉ giữ tiền hàng (`available -> heldOrders`) khi **người bán chấp nhận đề nghị** (hoặc người mua chấp nhận giá counter). Chấp nhận đề nghị phải khóa nguyên tử món (`reserved`), hoàn/hủy các đề nghị giao cắt (`superseded`), và tự hủy các đề nghị sống khác của cùng người mua nếu số dư còn lại không đủ.
  - Phí bảo vệ giao dịch giai đoạn Beta: **0đ (Ưu đãi thử nghiệm)** — người bán nhận **100%** khi hoàn tất (hàm `PLATFORM_FEE_RATE = 0` trong `src/lib/catalog.ts`, bật lại `0.03` khi kết thúc Beta).
  - Giao nhận 3 chế độ (`Tự lấy tại sảnh / đầu ngõ`, `Tự giao quanh khu`, `Giao qua hãng`) kèm lựa chọn **Bên chịu phí ship** (`Người mua`, `Người bán`, `Chia đôi`) — chỉ lưu thỏa thuận hiển thị trên đơn, tự thanh toán cước ngoài sàn, không trừ vào ví tiền hàng.
  - Tách bạch rõ **Xác nhận mua** (`buy_confirmed_at`) và **Xác nhận đã nhận & kiểm tra hàng** (`receive_order`). Chỉ nút xác nhận đã nhận hàng (hoặc Admin chốt đối soát) mới giải ngân; mọi tranh chấp (`disputed`) và chờ đối soát (`needs_reconciliation`) chặn tự giải ngân.
  - Hủy đơn trực tiếp chỉ áp dụng trong **cửa sổ 6 giờ** trước bàn giao; sau **48 giờ** kể từ khi bàn giao (`shippedAt`), cả người mua và người bán đều có thể bấm **Yêu cầu sàn hỗ trợ đối soát** (`needs_reconciliation`) để Admin xử lý giải ngân hoặc hoàn tiền tại `/admin`.
- **Ví & Duyệt bill nạp ví:**
  - Người dùng quét mã QR tĩnh của sàn (do `/admin` upload), chuyển khoản rồi tải ảnh biên lai lên bucket riêng tư (`payment-proofs`).
  - Admin đăng nhập `/admin` bằng PIN, xem ảnh bill qua API Route xác thực (`/api/admin/topups/[id]/proof`) và duyệt cộng tiền vào ví người dùng.
  - Chế độ mô phỏng (`Nạp thử`, `Đối tác ảo`) mặc định **ẩn hoàn toàn** (`NEXT_PUBLIC_SANDBOX_MODE=false`), không giữ form rút tiền thử.
- **Module ẩn khỏi UI Beta:** Ẩn hoàn toàn `Tối nay lên kệ` và `Gửi hộ & kho` khỏi thanh điều hướng chính và menu người dùng.

## 4. Tối ưu tài nguyên Free Tier & Hệ thống Thiết kế (Design System)
- **Tài sản thương hiệu sạch:** `/public/brand/logo-mark.svg`, `/public/brand/empty-chat.png`, `/public/brand/empty-order.png`.
- **Nén ảnh phía client:** Toàn bộ ảnh upload (tối đa 5 ảnh/món, ảnh cần mua, ảnh chat, ảnh bàn giao, ảnh QR, ảnh bill) tối ưu trên trình duyệt sang WebP/JPEG (`maxDimension: 1000`, `quality: 0.8`) qua `src/lib/image-compress.ts` (hỗ trợ fallback iOS HEIC/HEIF). Không lưu chuỗi base64 ảnh vào snapshot đơn hàng.
- **Bảng màu & Typography (`DESIGN.md`):**
  - Canvas chính `#FFFFFF`, Bề mặt phụ Chalk White `#F6F4EF`, Brand Primary Ember Red `#E85D2A` (`#CF4B19` hover), Ink Primary Obsidian Black `#18181B`, Ink Muted Stone Gray `#71717A`, Viền mảnh `#E7E5E4` (checkbox `#A1A1AA`). **Tuyệt đối không dùng màu teal/emerald.**
  - Font **Be Vietnam Pro** cho toàn bộ chữ tiếng Việt + **Space Grotesk** (`tabular-nums`) cho giá tiền, số dư ví và tên thương hiệu `Sạp đồ Si`.
  - Bo góc nhất quán `8px` (`rounded-lg`) cho nút/ô nhập/thẻ/ảnh, `6px` (`rounded-md`) cho badge/chip; thẻ sản phẩm trang chủ **không viền, không bóng đổ**.
- **Giao diện sạch không lộ chữ kỹ thuật:** Tuyệt đối không hiển thị chữ `Supabase`, `WebP`, `bucket riêng tư`, JSON thô hay link `/admin` với người dùng thường.
- **Chuẩn web hiện đại (Modern Web Guidance):** Dùng `<dialog>` gốc (`NativeDialog`), `[popover]` cho toggletip `(i)`, semantic HTML (`<search>`, `<form>`, `<label>`), `tabular-nums`, `overscroll-behavior: contain`, kích thước ô nhập `>= 16px` tránh zoom iOS.

## 5. An toàn, Bảo mật & Kiểm chứng
- **Tuyệt đối không lộ bí mật:** Không ghi trực tiếp API key, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_PIN`, `ADMIN_SESSION_SECRET` vào mã nguồn. Luôn đặt trong `.env.local` (trên máy) hoặc Vercel Environment Variables.
- **Database & RLS:** Bật **RLS** trên toàn bộ các bảng trong `supabase/schema.sql`, có cột `deleted_at` để xóa mềm và hỗ trợ **Local Fallback Mode (`.local-data/`)** khi chưa gắn Supabase.
- **Không phá hủy ngoài ý muốn:** Không sửa repo `f:\Web coding`, không tự xóa dữ liệu thật hay force-push Git khi bro chưa đồng ý.
- **Kiểm chứng thực tế:** Sau khi sửa code, luôn chạy `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build` và kiểm thử trình duyệt Mobile + Desktop trước khi báo xong.
