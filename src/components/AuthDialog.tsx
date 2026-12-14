"use client";

import { useState } from "react";
import { toast } from "sonner";
import { DISTRICTS } from "@/lib/catalog";
import { NativeDialog } from "@/components/NativeDialog";
import type { District } from "@/types/secondhand";

interface AuthDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}

export function AuthDialog({ open, onClose, onSuccess }: AuthDialogProps) {
  const [displayName, setDisplayName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [district, setDistrict] = useState<District>("Cầu Giấy");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, identifier, district }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Không thể đăng nhập.");
        return;
      }
      toast.success("Đã đăng nhập vào Sạp đồ Si.");
      await onSuccess();
      onClose();
    } catch {
      toast.error("Lỗi kết nối khi đăng nhập.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      titleId="auth-dialog-title"
      title="Đăng nhập nhanh Sạp đồ Si"
      subtitle="Một tài khoản dùng chung để đăng bán, mua đồ, nhắn tin và nạp ví."
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="auth-name" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
            Tên hiển thị của bạn
          </label>
          <input
            id="auth-name"
            type="text"
            required
            minLength={2}
            maxLength={50}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Ví dụ: Linh Nguyễn"
            className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
          />
        </div>

        <div>
          <label
            htmlFor="auth-identifier"
            className="mb-1.5 block text-sm font-semibold text-[#18181B]"
          >
            Số điện thoại hoặc Email
          </label>
          <input
            id="auth-identifier"
            type="text"
            required
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="Ví dụ: 0912345678 hoặc ten@gmail.com"
            className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
          />
          <p className="mt-1 text-xs text-[#71717A]">
            Nếu đã dùng SĐT/Email này trước đó, hệ thống sẽ mở lại đúng ví và tin đăng của bạn.
          </p>
        </div>

        <div>
          <label
            htmlFor="auth-district"
            className="mb-1.5 block text-sm font-semibold text-[#18181B]"
          >
            Quận thường giao dịch (Hà Nội)
          </label>
          <select
            id="auth-district"
            value={district}
            onChange={(e) => setDistrict(e.target.value as District)}
            className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
          >
            {DISTRICTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2.5 text-sm font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
          >
            Để sau
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[#E85D2A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#CF4B19] disabled:opacity-60"
          >
            {submitting ? "Đang vào chợ..." : "Vào Sạp đồ Si"}
          </button>
        </div>
      </form>
    </NativeDialog>
  );
}
