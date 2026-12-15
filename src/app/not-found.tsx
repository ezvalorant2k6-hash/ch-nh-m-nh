import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#FFFFFF] px-4 text-center text-[#18181B]">
      <img
        src="/brand/empty-order.png"
        alt=""
        width={160}
        height={140}
        className="mb-4 h-28 w-auto object-contain"
      />
      <h1 className="text-xl font-bold">Không tìm thấy trang này</h1>
      <p className="mt-2 max-w-md text-sm text-[#71717A]">
        Đường dẫn bạn truy cập không tồn tại hoặc đã được chuyển sang địa chỉ mới.
      </p>
      <Link
        href="/"
        className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#E85D2A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#CF4B19]"
      >
        <ArrowLeft className="h-4 w-4" />
        Quay lại trang chủ
      </Link>
    </div>
  );
}
