"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  CheckCircle2,
  Eye,
  ImagePlus,
  Lock,
  LogOut,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { formatDateTimeVN, formatVND } from "@/lib/format";
import { compressImageFile } from "@/lib/image-compress";
import { NativeDialog } from "@/components/NativeDialog";
import type {
  Order,
  Report,
  ShopSettings,
  WalletTopup,
  WalletWithdrawal,
} from "@/types/secondhand";

const ADMIN_ORDER_STATUS_LABELS: Record<Order["status"], string> = {
  awaiting_delivery: "Chờ thống nhất giao nhận",
  ready: "Sẵn sàng giao",
  shipped: "Đã bàn giao",
  completed: "Hoàn tất",
  cancelled: "Đã hủy",
  disputed: "Đang tranh chấp",
  needs_reconciliation: "Chờ hỗ trợ đối soát",
  refunded: "Đã hoàn tiền",
  return_requested: "Yêu cầu trả hàng",
  return_approved: "Đã duyệt trả hàng",
  return_in_transit: "Đang gửi trả hàng",
};

const ADMIN_REPORT_STATUS_LABELS: Record<Report["status"], string> = {
  open: "Chờ xử lý",
  reviewed: "Đã xem xét",
  dismissed: "Đã bỏ qua",
};

interface AdminContactInfo {
  displayName: string;
  phone: string;
  email: string;
}

interface AdminOverviewData {
  storageMode: "supabase" | "local";
  settings: ShopSettings;
  topups: WalletTopup[];
  withdrawals: WalletWithdrawal[];
  orders: Order[];
  allOrdersCount: number;
  reports: Report[];
  listingsCount: number;
  profilesCount: number;
  contacts: Record<string, AdminContactInfo>;
}

export function AdminDashboard({
  initialAuthenticated,
}: {
  initialAuthenticated: boolean;
}) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [pin, setPin] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  const [tab, setTab] = useState<"bills" | "withdrawals" | "disputes" | "settings">("bills");
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [billNotes, setBillNotes] = useState<Record<string, string>>({});
  const [withdrawalNotes, setWithdrawalNotes] = useState<Record<string, string>>({});
  const [proofPreviewId, setProofPreviewId] = useState<string | null>(null);
  const [exceptionReasons, setExceptionReasons] = useState<Record<string, string>>({});

  // Settings form state
  const [shopName, setShopName] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankAccountName, setBankAccountName] = useState("");
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/admin/overview", { cache: "no-store" });
    if (res.status === 401) {
      setAuthenticated(false);
      return;
    }
    if (!res.ok) return;
    const json = (await res.json()) as AdminOverviewData;
    setOverview(json);
    setShopName(json.settings.shopName);
    setAnnouncement(json.settings.announcement);
    setBankName(json.settings.bankName);
    setBankAccountNumber(json.settings.bankAccountNumber);
    setBankAccountName(json.settings.bankAccountName);
  }, []);

  useEffect(() => {
    if (authenticated) {
      loadOverview();
    }
  }, [authenticated, loadOverview]);

  async function handlePinLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoggingIn(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Mã PIN không đúng.");
        return;
      }
      setAuthenticated(true);
      setPin("");
      toast.success("Đã mở trang quản trị Sạp đồ Si.");
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthenticated(false);
    setOverview(null);
  }

  async function handleReviewBill(
    topupId: string,
    billStatus: "manual_verified" | "needs_review"
  ) {
    const res = await fetch(`/api/admin/topups/${topupId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        billStatus,
        billNote: billNotes[topupId] ?? "",
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast.error(data.error || "Không duyệt được phiếu nạp.");
      return;
    }
    toast.success(
      billStatus === "manual_verified"
        ? "Đã duyệt bill và cộng tiền vào ví người dùng!"
        : "Đã đánh dấu cần kiểm tra lại."
    );
    await loadOverview();
  }

  async function handleReviewWithdrawal(
    withdrawalId: string,
    decision: "completed" | "rejected"
  ) {
    const res = await fetch(`/api/admin/withdrawals/${withdrawalId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision,
        adminNote: withdrawalNotes[withdrawalId] ?? "",
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast.error(data.error || "Không xử lý được lệnh rút.");
      return;
    }
    toast.success(
      decision === "completed"
        ? "Đã xác nhận chuyển khoản rút tiền!"
        : "Đã từ chối lệnh rút và hoàn lại tiền về ví người dùng."
    );
    await loadOverview();
  }

  async function handleOrderAction(orderId: string, payload: Record<string, unknown>) {
    const res = await fetch(`/api/admin/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast.error(data.error || "Không xử lý được đơn.");
      return;
    }
    toast.success("Đã cập nhật kết quả xử lý đơn hàng.");
    await loadOverview();
  }

  async function handleReportStatus(reportId: string, status: "reviewed" | "dismissed") {
    const res = await fetch(`/api/admin/reports/${reportId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast.success("Đã cập nhật trạng thái báo cáo.");
      await loadOverview();
    }
  }

  async function handleQrSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    if (!raw) return;
    const compressed = await compressImageFile(raw, { maxDimension: 1000, quality: 0.8 });
    setQrFile(compressed);
    toast.info("Đã tối ưu ảnh QR.");
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const form = new FormData();
      form.set("shopName", shopName);
      form.set("announcement", announcement);
      form.set("bankName", bankName);
      form.set("bankAccountNumber", bankAccountNumber);
      form.set("bankAccountName", bankAccountName);
      if (qrFile) form.set("qrImage", qrFile);

      const res = await fetch("/api/admin/settings", { method: "PATCH", body: form });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Không lưu được cài đặt.");
        return;
      }
      toast.success("Đã lưu cài đặt sàn & ảnh QR!");
      setQrFile(null);
      await loadOverview();
    } finally {
      setSavingSettings(false);
    }
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F6F4EF] p-4">
        <form
          onSubmit={handlePinLogin}
          className="w-full max-w-sm space-y-4 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-6"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#E85D2A] text-white">
              <Lock className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-lg font-bold text-[#18181B]">Quản trị Sạp đồ Si</h1>
              <p className="text-xs text-[#71717A]">Duyệt bill nạp ví & xử lý đối soát</p>
            </div>
          </div>

          <div>
            <label htmlFor="admin-pin" className="mb-1.5 block text-xs font-semibold text-[#18181B]">
              Nhập mã PIN quản trị
            </label>
            <input
              id="admin-pin"
              type="password"
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-4 py-2.5 text-center text-lg tracking-widest outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
            />
          </div>

          <button
            type="submit"
            disabled={loggingIn}
            className="w-full rounded-lg bg-[#E85D2A] py-2.5 text-sm font-semibold text-white hover:bg-[#CF4B19]"
          >
            {loggingIn ? "Đang kiểm tra..." : "Mở trang quản trị"}
          </button>

          <Link
            href="/"
            className="flex items-center justify-center gap-1 text-xs font-semibold text-[#18181B] hover:text-[#E85D2A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Quay lại Sạp đồ Si
          </Link>
        </form>
      </div>
    );
  }

  const pendingTopupsCount =
    overview?.topups.filter((t) => !t.isSandboxCredit && t.billStatus === "pending").length ?? 0;
  const pendingWithdrawalsCount =
    overview?.withdrawals?.filter((w) => w.status === "pending").length ?? 0;

  const formatContactPhone = (profileId: string) => {
    const info = overview?.contacts?.[profileId];
    return info?.phone ? ` · Zalo: ${info.phone}` : "";
  };

  return (
    <div className="min-h-dvh bg-[#F6F4EF]">
      <header className="border-b border-[#E7E5E4] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E4] px-3 py-1.5 text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Về sàn
            </Link>
            <div>
              <h1 className="text-base font-bold text-[#18181B]">
                Quản trị Sạp đồ Si (/admin)
              </h1>
              <p className="text-[11px] text-[#71717A]">
                Chế độ:{" "}
                {overview?.storageMode === "supabase" ? "Supabase" : "Local Fallback (.local-data/)"} ·{" "}
                {overview?.listingsCount ?? 0} món · {overview?.allOrdersCount ?? 0} đơn
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-[#FFEDE8] px-3 py-1.5 text-xs font-semibold text-[#BA1A1A]"
          >
            <LogOut className="h-3.5 w-3.5" /> Khóa quản trị
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("bills")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold ${
              tab === "bills" ? "bg-[#18181B] text-white" : "border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B]"
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            Duyệt bill nạp ví ({pendingTopupsCount} chờ)
          </button>
          <button
            type="button"
            onClick={() => setTab("withdrawals")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold ${
              tab === "withdrawals" ? "bg-[#18181B] text-white" : "border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B]"
            }`}
          >
            <ArrowDownToLine className="h-4 w-4" />
            Duyệt lệnh rút ví ({pendingWithdrawalsCount} chờ)
          </button>
          <button
            type="button"
            onClick={() => setTab("disputes")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold ${
              tab === "disputes" ? "bg-[#18181B] text-white" : "border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B]"
            }`}
          >
            <AlertTriangle className="h-4 w-4" />
            Đối soát, Tranh chấp & Báo cáo ({(overview?.orders.length ?? 0) + (overview?.reports.length ?? 0)})
          </button>
          <button
            type="button"
            onClick={() => setTab("settings")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold ${
              tab === "settings" ? "bg-[#18181B] text-white" : "border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B]"
            }`}
          >
            <Settings className="h-4 w-4" />
            Cài đặt sàn & Ảnh QR
          </button>
        </div>

        {/* Tab 1: Duyệt bill nạp ví (ảnh chứng từ nằm ở bucket riêng tư) */}
        {tab === "bills" ? (
          <section className="space-y-3">
            {!overview || overview.topups.length === 0 ? (
              <div className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-8 text-center text-sm text-[#71717A]">
                Chưa có phiếu nạp ví nào.
              </div>
            ) : (
              overview.topups.map((t) => (
                <article
                  key={t.id}
                  className="flex flex-col justify-between gap-4 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5 md:flex-row md:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-price text-base font-bold text-[#18181B]">
                        +{formatVND(t.amount)}
                      </span>
                      <span
                        className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold ${
                          t.billStatus === "manual_verified"
                            ? "bg-[#F6F4EF] text-[#18181B]"
                            : t.billStatus === "needs_review"
                              ? "bg-[#FFEDE8] text-[#BA1A1A]"
                              : "bg-[#FFEDE8] text-[#5D1800]"
                        }`}
                      >
                        {t.billStatus === "manual_verified"
                          ? "Đã duyệt cộng ví"
                          : t.billStatus === "needs_review"
                            ? "Cần kiểm tra lại"
                            : "Chờ duyệt bill"}
                      </span>
                      {t.isSandboxCredit ? (
                        <span className="rounded-md bg-[#F6F4EF] px-2 py-0.5 text-[11px] font-semibold text-[#71717A]">
                          Nạp thử (Mô phỏng)
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs text-[#18181B]">
                      Người nạp: <strong>{t.profileName}</strong>
                      {formatContactPhone(t.profileId)} · {formatDateTimeVN(t.createdAt)}
                    </div>
                    {t.billNote ? (
                      <div className="text-xs text-[#71717A]">Ghi chú: {t.billNote}</div>
                    ) : null}
                  </div>

                  {!t.isSandboxCredit ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {t.proofImagePath ? (
                        <button
                          type="button"
                          onClick={() => setProofPreviewId(t.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                        >
                          <Eye className="h-4 w-4 text-[#E85D2A]" />
                          Xem ảnh biên lai
                        </button>
                      ) : null}

                      <input
                        type="text"
                        value={billNotes[t.id] ?? t.billNote}
                        onChange={(e) =>
                          setBillNotes((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        placeholder="Ghi chú duyệt..."
                        className="rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3 py-1.5 text-xs text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
                      />

                      {t.billStatus !== "manual_verified" ? (
                        <button
                          type="button"
                          onClick={() => handleReviewBill(t.id, "manual_verified")}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#E85D2A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#CF4B19]"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Duyệt cộng ví
                        </button>
                      ) : null}

                      {t.billStatus !== "needs_review" ? (
                        <button
                          type="button"
                          onClick={() => handleReviewBill(t.id, "needs_review")}
                          className="rounded-lg border border-[#BA1A1A] bg-[#FFEDE8] px-3 py-2 text-xs font-semibold text-[#BA1A1A]"
                        >
                          Cần kiểm tra
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              ))
            )}
          </section>
        ) : null}

        {/* Tab 2: Duyệt lệnh rút ví */}
        {tab === "withdrawals" ? (
          <section className="space-y-3">
            {!overview || (overview.withdrawals?.length ?? 0) === 0 ? (
              <div className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-8 text-center text-sm text-[#71717A]">
                Chưa có lệnh rút tiền nào.
              </div>
            ) : (
              overview.withdrawals.map((w) => (
                <article
                  key={w.id}
                  className="flex flex-col justify-between gap-4 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5 md:flex-row md:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-price text-base font-bold text-[#18181B]">
                        -{formatVND(w.amount)}
                      </span>
                      <span
                        className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold ${
                          w.status === "completed"
                            ? "bg-[#F6F4EF] text-[#18181B]"
                            : w.status === "rejected"
                              ? "bg-[#FFEDE8] text-[#BA1A1A]"
                              : "bg-[#FFEDE8] text-[#5D1800]"
                        }`}
                      >
                        {w.status === "completed"
                          ? "Đã chuyển khoản"
                          : w.status === "rejected"
                            ? "Đã từ chối & hoàn ví"
                            : "Chờ chuyển khoản"}
                      </span>
                    </div>
                    <div className="text-xs text-[#18181B]">
                      Người rút: <strong>{w.profileName}</strong>
                      {formatContactPhone(w.profileId)} · {formatDateTimeVN(w.createdAt)}
                    </div>
                    <div className="text-xs text-[#18181B]">
                      Nhận tiền: <strong>{w.bankName}</strong> ·{" "}
                      <span className="font-mono font-semibold">{w.bankAccountNumber}</span> ·{" "}
                      {w.bankAccountName}
                    </div>
                    {w.note ? <div className="text-xs text-[#71717A]">Ghi chú: {w.note}</div> : null}
                    {w.adminNote ? (
                      <div className="text-xs text-[#71717A]">Admin: {w.adminNote}</div>
                    ) : null}
                  </div>

                  {w.status === "pending" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={withdrawalNotes[w.id] ?? w.adminNote}
                        onChange={(e) =>
                          setWithdrawalNotes((prev) => ({ ...prev, [w.id]: e.target.value }))
                        }
                        placeholder="Mã giao dịch / ghi chú..."
                        className="rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3 py-1.5 text-xs text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
                      />
                      <button
                        type="button"
                        onClick={() => handleReviewWithdrawal(w.id, "completed")}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#E85D2A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#CF4B19]"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Đã chuyển khoản
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewWithdrawal(w.id, "rejected")}
                        className="rounded-lg border border-[#BA1A1A] bg-[#FFEDE8] px-3 py-2 text-xs font-semibold text-[#BA1A1A]"
                      >
                        Từ chối & Hoàn ví
                      </button>
                    </div>
                  ) : null}
                </article>
              ))
            )}
          </section>
        ) : null}

        {/* Tab 3: Đối soát, Tranh chấp, Hoàn trả & Báo cáo */}
        {tab === "disputes" ? (
          <section className="space-y-5">
            <div className="space-y-3">
              <h2 className="text-base font-bold text-[#18181B]">
                Đơn đối soát / Tranh chấp / Hoàn trả ({overview?.orders.length ?? 0})
              </h2>
              {overview?.orders.length === 0 ? (
                <p className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5 text-xs text-[#71717A]">
                  Không có đơn hàng nào đang chờ đối soát, tranh chấp hoặc xử lý trả hàng.
                </p>
              ) : (
                overview?.orders.map((o) => (
                  <article
                    key={o.id}
                    className="space-y-3 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-sm text-[#18181B]">
                          {o.orderCode} · {o.productSnapshots.map((s) => s.title).join(", ")}
                        </strong>
                        <div className="text-[#71717A]">
                          Mua: {o.buyerName}
                          {formatContactPhone(o.buyerId)} · Bán: {o.sellerName}
                          {formatContactPhone(o.sellerId)} · Số tiền:{" "}
                          <strong className="font-price text-[#18181B]">{formatVND(o.amount)}</strong>
                        </div>
                      </div>
                      <span className="rounded-md bg-[#FFEDE8] px-2.5 py-1 font-semibold text-[#5D1800]">
                        {ADMIN_ORDER_STATUS_LABELS[o.status] ?? o.status}
                      </span>
                    </div>

                    {o.dispute ? (
                      <div className="rounded-lg border border-[#E7E5E4] bg-[#FFEDE8] p-3 text-[#5D1800]">
                        {o.status === "needs_reconciliation" ? "Yêu cầu đối soát: " : "Lý do tranh chấp: "}
                        {o.dispute.reason}
                      </div>
                    ) : null}
                    {o.returnRequest ? (
                      <div className="rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-3 text-[#5D1800]">
                        Lý do trả hàng: {o.returnRequest.reason}
                      </div>
                    ) : null}

                    <div className="flex flex-wrap gap-2">
                      {o.status === "return_requested" ? (
                        <button
                          type="button"
                          onClick={() => handleOrderAction(o.id, { action: "approve_return" })}
                          className="rounded-lg bg-[#E85D2A] px-3.5 py-2 font-semibold text-white hover:bg-[#CF4B19]"
                        >
                          Duyệt yêu cầu trả hàng
                        </button>
                      ) : null}

                      {o.status === "return_in_transit" ? (
                        <button
                          type="button"
                          onClick={() => handleOrderAction(o.id, { action: "confirm_return" })}
                          className="rounded-lg bg-[#E85D2A] px-3.5 py-2 font-semibold text-white hover:bg-[#CF4B19]"
                        >
                          Xác nhận đã nhận hàng trả & Hoàn tiền
                        </button>
                      ) : null}

                      {o.status === "needs_reconciliation" ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleOrderAction(o.id, {
                                action: "resolve_reconciliation",
                                outcome: "complete",
                              })
                            }
                            className="rounded-lg bg-[#E85D2A] px-3.5 py-2 font-semibold text-white hover:bg-[#CF4B19]"
                          >
                            Giải ngân hoàn tất cho người bán
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleOrderAction(o.id, {
                                action: "resolve_reconciliation",
                                outcome: "refund",
                              })
                            }
                            className="rounded-lg bg-[#18181B] px-3.5 py-2 font-semibold text-white hover:opacity-90"
                          >
                            Hoàn tiền cho người mua
                          </button>
                        </>
                      ) : null}

                      {o.status === "disputed" ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleOrderAction(o.id, {
                                action: "resolve_dispute",
                                outcome: "complete",
                              })
                            }
                            className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2 font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                          >
                            Mở lại chờ người mua tự xác nhận
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleOrderAction(o.id, {
                                action: "resolve_dispute",
                                outcome: "refund",
                              })
                            }
                            className="rounded-lg bg-[#18181B] px-3.5 py-2 font-semibold text-white hover:opacity-90"
                          >
                            Duyệt hoàn tiền theo quy trình trả hàng
                          </button>
                        </>
                      ) : null}

                      {["disputed", "return_requested"].includes(o.status) ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={exceptionReasons[o.id] ?? ""}
                            onChange={(e) =>
                              setExceptionReasons((prev) => ({
                                ...prev,
                                [o.id]: e.target.value,
                              }))
                            }
                            placeholder="Lý do ngoại lệ không cần trả hàng..."
                            className="rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3 py-1.5 text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleOrderAction(o.id, {
                                action: "resolve_dispute",
                                outcome: "refund",
                                returnRequired: false,
                                reason: exceptionReasons[o.id] ?? "",
                              })
                            }
                            className="rounded-lg border border-[#BA1A1A] bg-[#FFEDE8] px-3 py-1.5 font-semibold text-[#BA1A1A]"
                          >
                            Ngoại lệ hoàn tiền ngay
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </article>
                ))
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-base font-bold text-[#18181B]">
                Báo cáo & Góp ý từ người dùng ({overview?.reports.length ?? 0})
              </h2>
              {overview?.reports.length === 0 ? (
                <p className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5 text-xs text-[#71717A]">
                  Chưa có báo cáo nào.
                </p>
              ) : (
                overview?.reports.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-4 text-xs"
                  >
                    <div>
                      <div className="font-bold text-[#18181B]">
                        [{r.kind === "product" ? "Món hàng" : "Tài khoản / Góp ý"}] {r.targetLabel}
                      </div>
                      <div className="text-[#71717A]">
                        {r.reporterName}
                        {formatContactPhone(r.reporterId)}: {r.reason}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-[#F6F4EF] px-2.5 py-1 font-semibold text-[#18181B]">
                        {ADMIN_REPORT_STATUS_LABELS[r.status] ?? r.status}
                      </span>
                      {r.status === "open" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleReportStatus(r.id, "reviewed")}
                            className="rounded-lg bg-[#E85D2A] px-3 py-1.5 font-semibold text-white hover:bg-[#CF4B19]"
                          >
                            Đã xem xét
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReportStatus(r.id, "dismissed")}
                            className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                          >
                            Bỏ qua
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        ) : null}

        {/* Tab 3: Cài đặt sàn & Upload QR tĩnh */}
        {tab === "settings" ? (
          <form
            onSubmit={handleSaveSettings}
            className="grid grid-cols-1 gap-5 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-6 md:grid-cols-2"
          >
            <div className="space-y-4">
              <h2 className="text-base font-bold text-[#18181B]">Thông tin sàn & Tài khoản QR</h2>
              <div>
                <label htmlFor="set-shop" className="mb-1 block text-xs font-semibold text-[#18181B]">
                  Tên sàn
                </label>
                <input
                  id="set-shop"
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2 text-sm text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="set-bank" className="mb-1 block text-xs font-semibold text-[#18181B]">
                  Ngân hàng nhận nạp ví
                </label>
                <input
                  id="set-bank"
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2 text-sm text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="set-acc" className="mb-1 block text-xs font-semibold text-[#18181B]">
                  Số tài khoản
                </label>
                <input
                  id="set-acc"
                  type="text"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2 font-mono text-sm text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="set-holder" className="mb-1 block text-xs font-semibold text-[#18181B]">
                  Tên chủ tài khoản
                </label>
                <input
                  id="set-holder"
                  type="text"
                  value={bankAccountName}
                  onChange={(e) => setBankAccountName(e.target.value)}
                  className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2 text-sm text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="set-ann" className="mb-1 block text-xs font-semibold text-[#18181B]">
                  Thông báo đầu sàn
                </label>
                <textarea
                  id="set-ann"
                  rows={2}
                  value={announcement}
                  onChange={(e) => setAnnouncement(e.target.value)}
                  className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2 text-sm text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
                />
              </div>
            </div>

            <div className="flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <h2 className="text-base font-bold text-[#18181B]">Ảnh QR tĩnh nhận nạp ví</h2>
                {overview?.settings.qrImageUrl ? (
                  <img
                    src={overview.settings.qrImageUrl}
                    alt="QR tĩnh hiện tại"
                    className="max-h-56 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-2 object-contain"
                  />
                ) : (
                  <div className="rounded-lg border border-dashed border-[#E7E5E4] bg-[#F6F4EF] p-6 text-center text-xs text-[#71717A]">
                    Chưa upload ảnh QR tĩnh.
                  </div>
                )}

                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#A1A1AA] bg-[#F6F4EF] px-4 py-3 text-xs font-semibold text-[#18181B] hover:border-[#18181B]">
                  <ImagePlus className="h-4 w-4 text-[#E85D2A]" />
                  <span>{qrFile ? qrFile.name : "Tải ảnh QR mới"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleQrSelect}
                    className="sr-only"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="rounded-lg bg-[#E85D2A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#CF4B19]"
              >
                {savingSettings ? "Đang lưu..." : "Lưu cài đặt & QR"}
              </button>
            </div>
          </form>
        ) : null}
      </main>

      <NativeDialog
        open={Boolean(proofPreviewId)}
        onClose={() => setProofPreviewId(null)}
        titleId="proof-preview-title"
        title="Ảnh biên lai chuyển khoản"
        subtitle="Chỉ hiển thị khi đã xác thực quyền quản trị."
        maxWidthClass="max-w-lg"
      >
        {proofPreviewId ? (
          <img
            src={`/api/admin/topups/${proofPreviewId}/proof`}
            alt="Ảnh chứng từ nạp ví"
            className="max-h-[70dvh] w-full rounded-lg border border-[#E7E5E4] object-contain"
          />
        ) : null}
      </NativeDialog>
    </div>
  );
}
