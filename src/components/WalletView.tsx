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
  onRequireLogin: () => void;
  onRefresh: () => Promise<void>;
}

export function WalletView({
  currentUser,
  wallet,
  settings,
  topups,
  ledger,
  onRequireLogin,
  onRefresh,
}: WalletViewProps) {
  const [amount, setAmount] = useState("500000");
  const [note, setNote] = useState("");
  const [billFile, setBillFile] = useState<File | null>(null);
  const [billPreview, setBillPreview] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [withdrawAmount, setWithdrawAmount] = useState("100000");

  if (!currentUser || !wallet) {
    return (
      <div className="rounded-3xl border border-[#E6DCCB] bg-white p-8 text-center">
        <h1 className="text-xl font-bold">Ví & Duyệt bill nạp tiền</h1>
        <p className="mt-2 text-sm text-[#5E5248]">
          Đăng nhập để xem số dư giữ hộ, gửi ảnh bill chuyển khoản nạp ví hoặc thử chế độ mô phỏng.
        </p>
        <button
          type="button"
          onClick={onRequireLogin}
          className="mt-4 rounded-2xl bg-[#2E6F40] px-5 py-2.5 text-sm font-semibold text-white"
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
    toast.info(`Đã nén ảnh bill sang WebP (${Math.round(compressed.size / 1024)} KB)`);
  }

  async function handleSubmitBill(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Math.round(Number(amount));
    if (!Number.isSafeInteger(numeric) || numeric <= 0) {
      toast.error("Nhập số tiền nạp hợp lệ.");
      return;
    }
    if (!billFile) {
      toast.error("Vui lòng chọn ảnh bill chuyển khoản.");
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
        toast.error(data.error || "Không gửi được bill nạp ví.");
        return;
      }
      toast.success("Đã gửi bill nạp ví! Admin sẽ kiểm tra và duyệt cộng tiền trong /admin.");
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
      toast.success(`Đã cộng ${formatVND(numeric)} tiền thử (Mô phỏng) vào số dư khả dụng.`);
      await onRefresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWithdraw() {
    const numeric = Math.round(Number(withdrawAmount));
    const res = await fetch("/api/wallet/withdraw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: numeric }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast.error(data.error || "Không thể rút tiền.");
      return;
    }
    toast.success("Đã ghi nhận yêu cầu rút tiền mô phỏng.");
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      {/* 5 thẻ số dư cốt lõi */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-3xl border border-[#DCE8DC] bg-[#F5FAF5] p-4">
          <div className="text-xs font-semibold text-[#2E6F40]">Khả dụng</div>
          <div className="mt-1 text-xl font-bold text-[#2C241E] tabular-nums">
            {formatVND(wallet.available)}
          </div>
        </div>
        <div className="rounded-3xl border border-[#E6DCCB] bg-white p-4">
          <div className="text-xs font-semibold text-[#5E5248]">Đang giữ đề nghị</div>
          <div className="mt-1 text-xl font-bold text-[#2C241E] tabular-nums">
            {formatVND(wallet.heldOffers)}
          </div>
        </div>
        <div className="rounded-3xl border border-[#E6DCCB] bg-white p-4">
          <div className="text-xs font-semibold text-[#5E5248]">Đang giữ đơn</div>
          <div className="mt-1 text-xl font-bold text-[#2C241E] tabular-nums">
            {formatVND(wallet.heldOrders)}
          </div>
        </div>
        <div className="rounded-3xl border border-[#E6DCCB] bg-white p-4">
          <div className="text-xs font-semibold text-[#5E5248]">Doanh thu bán</div>
          <div className="mt-1 text-xl font-bold text-[#B45309] tabular-nums">
            {formatVND(wallet.sellerEarnings)}
          </div>
        </div>
        <div className="rounded-3xl border border-[#E6DCCB] bg-white p-4">
          <div className="text-xs font-semibold text-[#5E5248]">Đã rút / hoàn</div>
          <div className="mt-1 text-xl font-bold text-[#2C241E] tabular-nums">
            {formatVND(wallet.refundPaid)}
          </div>
        </div>
      </section>

      {/* Nạp ví chuyển khoản QR + duyệt bill qua /admin */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-[#E6DCCB] bg-white p-5 lg:col-span-5">
          <div className="flex items-center gap-2 text-base font-bold text-[#2C241E]">
            <QrCode className="h-5 w-5 text-[#2E6F40]" />
            Quét QR chuyển khoản nạp ví
          </div>
          {settings.qrImageUrl ? (
            <div className="overflow-hidden rounded-2xl border border-[#EFE7DA] bg-[#FAF6EF] p-3">
              <img
                src={settings.qrImageUrl}
                alt="Mã QR chuyển khoản Chợ Nhà Mình"
                className="mx-auto max-h-60 rounded-xl object-contain"
              />
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#D8CBB8] bg-[#FAF6EF] p-5 text-center text-xs text-[#6E6257]">
              Admin chưa upload ảnh QR tĩnh trong mục Cài đặt (/admin). Bạn vẫn có thể chuyển khoản
              theo thông tin bên dưới hoặc dùng nút Nạp thử (Mô phỏng).
            </div>
          )}

          <div className="space-y-1 rounded-2xl bg-[#FAF6EF] p-3.5 text-xs text-[#4A4038]">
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
              <strong>Nội dung gợi ý:</strong>{" "}
              <span className="font-mono font-semibold text-[#2E6F40]">
                NAP {currentUser.identifier}
              </span>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleSubmitBill}
          className="space-y-4 rounded-3xl border border-[#E6DCCB] bg-white p-5 lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-base font-bold text-[#2C241E]">
              <ShieldCheck className="h-5 w-5 text-[#2E6F40]" />
              Tải ảnh bill để Admin duyệt cộng ví
            </h2>
            <span className="rounded-full bg-[#E8F2EA] px-2.5 py-0.5 text-[11px] font-semibold text-[#2E6F40]">
              Lưu bucket riêng tư
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="topup-amount" className="mb-1 block text-xs font-semibold">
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
                className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3.5 py-2 font-bold tabular-nums outline-none focus:border-[#2E6F40] focus:bg-white"
              />
            </div>

            <div>
              <label htmlFor="topup-note" className="mb-1 block text-xs font-semibold">
                Ghi chú giao dịch (tùy chọn)
              </label>
              <input
                id="topup-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ví dụ: Đã CK lúc 20:15"
                className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3.5 py-2 outline-none focus:border-[#2E6F40] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="bill-proof"
              className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[#CBBBA3] bg-[#FAF6EF] px-4 py-4 text-sm font-medium text-[#5E5248] hover:border-[#2E6F40]"
            >
              <ImagePlus className="h-5 w-5 text-[#2E6F40]" />
              <span>{billFile ? billFile.name : "Chọn ảnh bill chuyển khoản (tự nén WebP)"}</span>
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
                alt="Xem trước ảnh bill"
                className="mt-2 max-h-44 rounded-xl border border-[#EFE7DA] object-contain"
              />
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#2E6F40] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#245832] disabled:opacity-60"
            >
              {submitting ? "Đang gửi bill..." : "Gửi ảnh bill chờ duyệt"}
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={handleSandboxTopup}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#B45309] bg-[#FFF7ED] px-4 py-2.5 text-xs font-semibold text-[#B45309]"
            >
              <Sparkles className="h-4 w-4" />
              Nạp thử (Mô phỏng ngay)
            </button>
          </div>
        </form>
      </section>

      {/* Lịch sử phiếu nạp bill & Rút tiền mô phỏng */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-3xl border border-[#E6DCCB] bg-white p-5">
          <h3 className="text-base font-bold text-[#2C241E]">
            Phiếu nạp ví của bạn ({topups.length})
          </h3>
          {topups.length === 0 ? (
            <p className="mt-2 text-xs text-[#6E6257]">Chưa có yêu cầu nạp ví nào.</p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {topups.map((t) => (
                <li
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EFE7DA] bg-[#FAF6EF] p-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-[#2C241E] tabular-nums">
                      +{formatVND(t.amount)}{" "}
                      {t.isSandboxCredit ? (
                        <span className="ml-1 rounded-full bg-[#FFF7ED] px-2 py-0.5 text-[10px] font-semibold text-[#B45309]">
                          Mô phỏng
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 text-[#6E6257]">
                      {formatDateTimeVN(t.createdAt)} {t.billNote ? `· ${t.billNote}` : ""}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 font-semibold ${
                      t.billStatus === "manual_verified"
                        ? "bg-[#E8F2EA] text-[#2E6F40]"
                        : t.billStatus === "needs_review"
                          ? "bg-[#FEF2F2] text-[#B91C1C]"
                          : "bg-[#FEF3C7] text-[#B45309]"
                    }`}
                  >
                    {t.billStatus === "manual_verified"
                      ? "Đã duyệt cộng ví"
                      : t.billStatus === "needs_review"
                        ? "Cần kiểm tra lại"
                        : "Đang chờ Admin duyệt"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-4 rounded-3xl border border-[#E6DCCB] bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="inline-flex items-center gap-2 text-base font-bold text-[#2C241E]">
              <WalletIcon className="h-4 w-4 text-[#2E6F40]" />
              Rút tiền & Sổ biến động ví
            </h3>
          </div>

          <div className="flex gap-2">
            <input
              type="number"
              min={10000}
              step={10000}
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
              className="flex-1 rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3 py-2 text-sm tabular-nums"
            />
            <button
              type="button"
              onClick={handleWithdraw}
              className="rounded-xl border border-[#2E6F40] bg-white px-4 py-2 text-xs font-semibold text-[#2E6F40]"
            >
              Rút thử (Mô phỏng)
            </button>
          </div>

          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {ledger.length === 0 ? (
              <p className="text-xs text-[#6E6257]">Chưa có biến động ví.</p>
            ) : (
              ledger.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE7DA] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-[#2C241E]">{entry.text}</div>
                    <div className="text-[11px] text-[#6E6257]">
                      {formatDateTimeVN(entry.createdAt)}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-bold tabular-nums ${
                      entry.deltaAvailable >= 0 ? "text-[#2E6F40]" : "text-[#B45309]"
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
