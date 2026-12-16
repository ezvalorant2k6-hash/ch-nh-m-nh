"use client";

import { useState } from "react";
import { toast } from "sonner";
import { DISTRICTS } from "@/lib/catalog";
import { NativeDialog } from "@/components/NativeDialog";
import type { District } from "@/types/secondhand";

interface AuthDialogProps {
  open: boolean;
  googleOAuthEnabled?: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}

export function AuthDialog({
  open,
  googleOAuthEnabled = false,
  onClose,
  onSuccess,
}: AuthDialogProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [district, setDistrict] = useState<District>("Cầu Giấy");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload =
        mode === "register"
          ? { mode: "register", displayName, email, password, phone, district }
          : { mode: "login", email, password };

      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Không thể xác thực tài khoản.");
        return;
      }
      toast.success(
        mode === "register"
          ? "Đã tạo tài khoản và đăng nhập vào Sạp đồ Si."
          : "Đã đăng nhập vào Sạp đồ Si."
      );
      setPassword("");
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
      title={mode === "login" ? "Đăng nhập Sạp đồ Si" : "Tạo tài khoản Sạp đồ Si"}
      subtitle="Một tài khoản bảo mật dùng chung để đăng bán, mua đồ, nhắn tin và nạp rút ví."
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        {googleOAuthEnabled ? (
          <div className="space-y-3">
            <a
              href="/api/auth/google"
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2.5 text-sm font-semibold text-[#18181B] transition hover:bg-[#F6F4EF]"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              Tiếp tục với Google
            </a>
            <div className="flex items-center gap-2 text-xs text-[#71717A]">
              <span className="h-px flex-1 bg-[#E7E5E4]" />
              <span>hoặc dùng email & mật khẩu</span>
              <span className="h-px flex-1 bg-[#E7E5E4]" />
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#F6F4EF] p-1">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`rounded-md py-2 text-xs font-semibold transition ${
              mode === "login" ? "bg-[#18181B] text-white" : "text-[#18181B] hover:bg-[#E7E5E4]/60"
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={`rounded-md py-2 text-xs font-semibold transition ${
              mode === "register"
                ? "bg-[#18181B] text-white"
                : "text-[#18181B] hover:bg-[#E7E5E4]/60"
            }`}
          >
            Tạo tài khoản mới
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "register" ? (
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-xs font-semibold text-[#18181B]">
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
                className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-base text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
              />
            </div>
          ) : null}

          <div>
            <label htmlFor="auth-email" className="mb-1 block text-xs font-semibold text-[#18181B]">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ten@gmail.com"
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-base text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1 block text-xs font-semibold text-[#18181B]">
              Mật khẩu {mode === "register" ? "(tối thiểu 6 ký tự)" : ""}
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              maxLength={128}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-base text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
            />
          </div>

          {mode === "register" ? (
            <>
              <div>
                <label htmlFor="auth-phone" className="mb-1 block text-xs font-semibold text-[#18181B]">
                  Số điện thoại (Zalo) — bắt buộc
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ví dụ: 0912345678"
                  className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-base text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
                />
                <p className="mt-1 text-[11px] leading-relaxed text-[#71717A]">
                  Chỉ hiển thị với bạn và quản trị viên sàn để hỗ trợ đối soát đơn hàng, không công khai trên chợ.
                </p>
              </div>

              <div>
                <label
                  htmlFor="auth-district"
                  className="mb-1 block text-xs font-semibold text-[#18181B]"
                >
                  Quận thường giao dịch (Hà Nội)
                </label>
                <select
                  id="auth-district"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value as District)}
                  className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-base text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
                >
                  {DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : null}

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
              {submitting
                ? "Đang xử lý..."
                : mode === "register"
                  ? "Tạo tài khoản"
                  : "Đăng nhập"}
            </button>
          </div>
        </form>
      </div>
    </NativeDialog>
  );
}
