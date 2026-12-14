"use client";

import { useState } from "react";
import { ImagePlus, QrCode, ShieldCheck, Sparkles, Wallet as WalletIcon } from "lucide-react";
import { toast } from "sonner";
import { formatDateTimeVN, formatVND } from "@/lib/format";
import { compressImageFile } from "@/lib/image-compress";
import type {
  LedgerEntry,
  Profile,
  ShopSettings,
  Wallet,
  WalletTopup,
} from "@/types/secondhand";

interface WalletViewProps {
  currentUser: Profile | null;
  wallet: Wallet | null;
  settings: ShopSettings;
  topups: WalletTopup[];
  ledger: LedgerEntry[];
  sandboxMode: boolean;
  onRequireLogin: () => void;
  onRefresh: () => Promise<void>;
}

export function WalletView({
  currentUser,
  wallet,
  settings,
  topups,
  ledger,
  sandboxMode,
  onRequireLogin,
  onRefresh,
}: WalletViewProps) {
  const [amount, setAmount] = useState("500000");
  const [note, setNote] = useState("");
  const [billFile, setBillFile] = useState<File | null>(null);
  const [billPreview, setBillPreview] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!currentUser || !wallet) {
    return (
      <div className="flex flex-col items-center rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-6 py-12 text-center">
        <WalletIcon className="mb-3 h-10 w-10 text-[#E85D2A]" strokeWidth={1.5} />
        <h1 className="text-xl font-bold text-[#18181B]">Ví Sạp đồ Si</h1>
        <p className="mt-1.5 max-w-md text-sm text-[#71717A]">
          Đăng nhập để xem số dư khả dụng, tiền đang giữ bảo vệ giao dịch và nạp ví qua chuyển khoản.
        </p>
        <button
          type="button"
          onClick={onRequireLogin}
          className="mt-4 rounded-lg bg-[#E85D2A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#CF4B19]"
        >
          Đăng nhập ngay
        </button>
      </div>
    );
  }

  async function handleSelectBill(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    if (!raw) return;
    const compressed = await compressImageFile(raw, { maxDimension: 1000, quality: 0.8 });
    setBillFile(compressed);
    setBillPreview(URL.createObjectURL(compressed));
    toast.info("Đã tối ưu ảnh biên lai.");
  }

  async function handleSubmitBill(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Math.round(Number(amount));
    if (!Number.isSafeInteger(numeric) || numeric <= 0) {
      toast.error("Nhập số tiền nạp hợp lệ.");
      return;
    }
    if (!billFile) {
      toast.error("Vui lòng chọn ảnh biên lai chuyển khoản.");
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.set("amount", String(numeric));
      form.set("note", note);
      form.set("proofImage", billFile);

      const res = await fetch("/api/wallet/topup", { method: "POST", body: form });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Không gửi được yêu cầu nạp ví.");
        return;
      }
      toast.success("Đã gửi biên lai nạp ví! Quản trị viên sẽ kiểm tra và cộng ví cho bạn.");
      setBillFile(null);
      setBillPreview("");
      setNote("");
      await onRefresh();
    } catch {
      toast.error("Lỗi kết nối.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSandboxTopup() {
    if (!sandboxMode) return;
    const numeric = Math.round(Number(amount));
    if (!Number.isSafeInteger(numeric) || numeric <= 0) {
      toast.error("Nhập số tiền muốn nạp thử.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/wallet/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: numeric, sandbox: true }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Không nạp thử được.");
        return;
      }
      toast.success(`Đã cộng ${formatVND(numeric)} tiền thử vào số dư khả dụng.`);
      await onRefresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Thanh tổng quan ví gọn trên nền #F6F4EF */}
      <section
        aria-label="Tổng quan số dư ví"
        className="rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-5"
      >
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5 lg:items-center">
          <div className="col-span-2 lg:col-span-1 lg:border-r lg:border-[#E7E5E4] lg:pr-4">
            <div className="text-xs font-semibold text-[#E85D2A]">Số dư khả dụng</div>
            <div className="font-price mt-1 text-[28px] leading-tight font-bold text-[#18181B]">
              {formatVND(wallet.available)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#71717A]">Đang giữ đơn hàng</div>
            <div className="font-price mt-1 text-base font-bold text-[#18181B]">
              {formatVND(wallet.heldOrders)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#71717A]">Doanh thu bán</div>
            <div className="font-price mt-1 text-base font-bold text-[#18181B]">
              {formatVND(wallet.sellerEarnings)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#71717A]">Đã hoàn về ví</div>
            <div className="font-price mt-1 text-base font-bold text-[#18181B]">
              {formatVND(wallet.refundPaid)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#71717A]">Phí bảo vệ Beta</div>
            <div className="font-price mt-1 text-base font-bold text-[#18181B]">0đ</div>
          </div>
        </div>
      </section>

      {/* Nạp ví chuyển khoản QR + gửi biên lai */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5 lg:col-span-5">
          <div className="flex items-center gap-2 text-base font-semibold text-[#18181B]">
            <QrCode className="h-5 w-5 text-[#E85D2A]" />
            Quét QR chuyển khoản nạp ví
          </div>

          {settings.qrImageUrl ? (
            <div className="overflow-hidden rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-3">
              <img
                src={settings.qrImageUrl}
                alt="Mã QR chuyển khoản Sạp đồ Si"
                className="mx-auto max-h-60 rounded-lg object-contain"
              />
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-[#E7E5E4] bg-[#F6F4EF] p-5 text-center text-xs text-[#71717A]">
              Chuyển khoản đúng thông tin thụ hưởng bên dưới rồi tải ảnh biên lai để được cộng tiền vào ví.
            </div>
          )}

          <div className="space-y-1.5 rounded-lg bg-[#F6F4EF] p-3.5 text-xs text-[#18181B]">
            <div>
              <strong>Ngân hàng:</strong> {settings.bankName}
            </div>
            <div>
              <strong>Số tài khoản:</strong>{" "}
              <span className="font-mono font-bold">{settings.bankAccountNumber}</span>
            </div>
            <div>
              <strong>Chủ tài khoản:</strong> {settings.bankAccountName}
            </div>
            <div>
              <strong>Nội dung chuyển khoản:</strong>{" "}
              <span className="font-mono font-semibold text-[#E85D2A]">
                NAP {currentUser.identifier}
              </span>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleSubmitBill}
          className="space-y-4 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5 lg:col-span-7"
        >
          <h2 className="inline-flex items-center gap-2 text-base font-semibold text-[#18181B]">
            <ShieldCheck className="h-5 w-5 text-[#E85D2A]" />
            Gửi ảnh biên lai xác nhận nạp ví
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="topup-amount" className="mb-1.5 block text-xs font-semibold text-[#18181B]">
                Số tiền đã chuyển (VND)
              </label>
              <input
                id="topup-amount"
                type="number"
                required
                min={10000}
                step={10000}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="font-price w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm font-bold outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
              />
            </div>

            <div>
              <label htmlFor="topup-note" className="mb-1.5 block text-xs font-semibold text-[#18181B]">
                Ghi chú giao dịch (tùy chọn)
              </label>
              <input
                id="topup-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ví dụ: Đã CK lúc 20:15"
                className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="bill-proof"
              className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#A1A1AA] bg-[#F6F4EF] px-4 py-4 text-sm font-medium text-[#18181B] transition hover:border-[#18181B]"
            >
              <ImagePlus className="h-5 w-5 text-[#E85D2A]" />
              <span>{billFile ? billFile.name : "Chọn ảnh chụp biên lai chuyển khoản"}</span>
              <input
                id="bill-proof"
                type="file"
                accept="image/*"
                onChange={handleSelectBill}
                className="sr-only"
              />
            </label>
            {billPreview ? (
              <img
                src={billPreview}
                alt="Xem trước biên lai"
                className="mt-2.5 max-h-44 rounded-lg border border-[#E7E5E4] object-contain"
              />
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#E85D2A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#CF4B19] disabled:opacity-60"
            >
              {submitting ? "Đang gửi biên lai..." : "Gửi biên lai chờ duyệt"}
            </button>

            {sandboxMode ? (
              <button
                type="button"
                disabled={submitting}
                onClick={handleSandboxTopup}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#18181B] bg-[#F6F4EF] px-4 py-2.5 text-xs font-semibold text-[#18181B]"
              >
                <Sparkles className="h-4 w-4 text-[#E85D2A]" />
                Nạp thử (Mô phỏng ngay)
              </button>
            ) : null}
          </div>
        </form>
      </section>

      {/* Lịch sử phiếu nạp & Sổ biến động ví */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5">
          <h3 className="text-base font-semibold text-[#18181B]">
            Yêu cầu nạp ví của bạn ({topups.length})
          </h3>
          {topups.length === 0 ? (
            <p className="mt-2 text-xs text-[#71717A]">Chưa có yêu cầu nạp ví nào.</p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {topups.map((t) => (
                <li
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-3 text-xs"
                >
                  <div>
                    <div className="font-price text-sm font-bold text-[#18181B]">
                      +{formatVND(t.amount)}
                    </div>
                    <div className="mt-0.5 text-[#71717A]">
                      {formatDateTimeVN(t.createdAt)} {t.billNote ? `· ${t.billNote}` : ""}
                    </div>
                  </div>
                  <span
                    className={`rounded-md px-2.5 py-1 font-semibold ${
                      t.billStatus === "manual_verified"
                        ? "bg-[#FFFFFF] text-[#18181B] border border-[#E7E5E4]"
                        : t.billStatus === "needs_review"
                          ? "bg-[#FFEDE8] text-[#BA1A1A]"
                          : "bg-[#FFEDE8] text-[#5D1800]"
                    }`}
                  >
                    {t.billStatus === "manual_verified"
                      ? "Đã cộng vào ví"
                      : t.billStatus === "needs_review"
                        ? "Cần kiểm tra lại"
                        : "Đang chờ xác nhận"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-3 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5">
          <h3 className="inline-flex items-center gap-2 text-base font-semibold text-[#18181B]">
            <WalletIcon className="h-4 w-4 text-[#E85D2A]" />
            Biến động số dư gần đây
          </h3>

          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {ledger.length === 0 ? (
              <p className="text-xs text-[#71717A]">Chưa có giao dịch phát sinh.</p>
            ) : (
              ledger.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#E7E5E4] px-3 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-medium text-[#18181B]">{entry.text}</div>
                    <div className="text-[11px] text-[#71717A]">
                      {formatDateTimeVN(entry.createdAt)}
                    </div>
                  </div>
                  <span
                    className={`font-price shrink-0 font-bold ${
                      entry.deltaAvailable >= 0 ? "text-[#E85D2A]" : "text-[#18181B]"
                    }`}
                  >
                    {entry.deltaAvailable >= 0 ? "+" : ""}
                    {formatVND(entry.deltaAvailable)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
