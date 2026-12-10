"use client";

import { useState } from "react";
import { CheckCircle2, Download, Edit3, PauseCircle, PlayCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DISTRICTS } from "@/lib/catalog";
import { formatDateTimeVN, formatVND } from "@/lib/format";
import { CategoryIcon } from "@/components/CategoryIcon";
import type { BootstrapPayload, District, Listing, Order } from "@/types/secondhand";

export type AccountSubSection = "profile" | "my-listings" | "saved" | "history";

interface ProfileListsViewProps {
  section: AccountSubSection;
  data: BootstrapPayload;
  onRequireLogin: () => void;
  onRefresh: () => Promise<void>;
  onEditListing: (listing: Listing) => void;
  onOpenListing: (listing: Listing) => void;
  onToggleSave: (listingId: string) => Promise<void>;
  onSwitchSection: (section: AccountSubSection) => void;
}

export function ProfileListsView({
  section,
  data,
  onRequireLogin,
  onRefresh,
  onEditListing,
  onOpenListing,
  onToggleSave,
  onSwitchSection,
}: ProfileListsViewProps) {
  const user = data.currentUser;
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [district, setDistrict] = useState<District>(user?.district ?? "Cầu Giấy");
  const [savingProfile, setSavingProfile] = useState(false);

  if (!user) {
    return (
      <div className="rounded-3xl border border-[#E6DCCB] bg-white p-8 text-center">
        <h1 className="text-xl font-bold">Tài khoản cá nhân</h1>
        <p className="mt-2 text-sm text-[#5E5248]">
          Đăng nhập nhanh để quản lý hồ sơ, món đã đăng, danh sách đã lưu và lịch sử giao dịch.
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

  const myListings = data.listings.filter((l) => l.sellerId === user.id);
  const savedListings = data.listings.filter((l) => data.savedListingIds.includes(l.id));
  const finishedOrders: Order[] = data.orders.filter((o) =>
    ["completed", "cancelled", "refunded"].includes(o.status)
  );

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/auth/session", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, district }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(json.error || "Không cập nhật được hồ sơ.");
        return;
      }
      toast.success("Đã cập nhật hồ sơ cá nhân.");
      await onRefresh();
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleListingAction(
    listing: Listing,
    action: "confirm_stock" | "toggle_stop" | "delete"
  ) {
    if (action === "confirm_stock") {
      const res = await fetch(`/api/listings/${listing.id}/confirm-stock`, { method: "POST" });
      if (!res.ok) {
        toast.error("Không xác nhận được.");
        return;
      }
      toast.success("Đã cập nhật mốc xác nhận còn hàng.");
    } else if (action === "toggle_stop") {
      const nextStatus = listing.status === "stopped" ? "available" : "stopped";
      const res = await fetch(`/api/listings/${listing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        toast.error("Không đổi được trạng thái.");
        return;
      }
      toast.success(nextStatus === "stopped" ? "Đã tạm ngừng bán." : "Đã mở bán lại.");
    } else {
      const res = await fetch(`/api/listings/${listing.id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("Không xóa được món.");
        return;
      }
      toast.success("Đã xóa mềm tin đăng.");
    }
    await onRefresh();
  }

  const summaryText = [
    `BÁO CÁO GÓP Ý SỬ DỤNG CHỢ NHÀ MÌNH`,
    `Người dùng: ${user.displayName} (${user.identifier})`,
    `Quận mặc định: ${user.district}`,
    `Môi trường lưu trữ: ${data.storageMode === "supabase" ? "Supabase" : "Local Fallback (.local-data/)"}`,
    `Số món đang đăng: ${myListings.length}`,
    `Số đơn của bạn: ${data.orders.length}`,
    `Số dư khả dụng ví: ${data.wallet ? formatVND(data.wallet.available) : "0đ"}`,
  ].join("\n");

  function downloadFeedbackTxt() {
    const blob = new Blob([summaryText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cho-nha-minh-tom-tat-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 rounded-3xl border border-[#E6DCCB] bg-white p-3">
        {(
          [
            ["profile", "Hồ sơ"],
            ["my-listings", `Món đã đăng (${myListings.length})`],
            ["saved", `Đã lưu (${savedListings.length})`],
            ["history", `Lịch sử mua / bán (${finishedOrders.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => onSwitchSection(key)}
            className={`rounded-2xl px-4 py-2 text-xs font-bold transition ${
              section === key
                ? "bg-[#2E6F40] text-white"
                : "bg-[#FAF6EF] text-[#5E5248] hover:bg-[#EFE7DA]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {section === "profile" ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <form
            onSubmit={handleSaveProfile}
            className="space-y-4 rounded-3xl border border-[#E6DCCB] bg-white p-5"
          >
            <h1 className="text-lg font-bold text-[#2C241E]">Hồ sơ của bạn</h1>
            <div>
              <label htmlFor="prof-name" className="mb-1 block text-xs font-semibold">
                Tên hiển thị
              </label>
              <input
                id="prof-name"
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="prof-id" className="mb-1 block text-xs font-semibold">
                SĐT / Email đăng nhập
              </label>
              <input
                id="prof-id"
                type="text"
                disabled
                value={user.identifier}
                className="w-full rounded-xl border border-[#EFE7DA] bg-[#F5EFE6] px-3.5 py-2 text-sm text-[#6E6257]"
              />
            </div>

            <div>
              <label htmlFor="prof-dist" className="mb-1 block text-xs font-semibold">
                Quận mặc định
              </label>
              <select
                id="prof-dist"
                value={district}
                onChange={(e) => setDistrict(e.target.value as District)}
                className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3.5 py-2 text-sm"
              >
                {DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-xl bg-[#2E6F40] px-5 py-2.5 text-sm font-semibold text-white"
            >
              {savingProfile ? "Đang lưu..." : "Lưu thay đổi hồ sơ"}
            </button>
          </form>

          {/* Xuất góp ý thân thiện (R10): tải .txt tóm tắt + JSON trong <details> */}
          <div className="space-y-3 rounded-3xl border border-[#E6DCCB] bg-white p-5">
            <h2 className="text-lg font-bold text-[#2C241E]">Xuất tóm tắt sử dụng & góp ý</h2>
            <p className="text-xs text-[#5E5248]">
              Bản tóm tắt đọc dễ hiểu bằng chữ thường để gửi lại khi cần hỗ trợ kiểm tra lỗi.
            </p>
            <pre className="overflow-x-auto rounded-2xl bg-[#FAF6EF] p-3.5 text-xs leading-relaxed text-[#2C241E]">
              {summaryText}
            </pre>
            <button
              type="button"
              onClick={downloadFeedbackTxt}
              className="inline-flex items-center gap-2 rounded-xl border border-[#2E6F40] bg-white px-4 py-2 text-xs font-semibold text-[#2E6F40]"
            >
              <Download className="h-4 w-4" />
              Tải file tóm tắt (.txt)
            </button>
            <details className="text-xs text-[#6E6257]">
              <summary className="cursor-pointer font-semibold">
                Dữ liệu kỹ thuật JSON (thu gọn)
              </summary>
              <pre className="mt-2 max-h-48 overflow-auto rounded-xl bg-[#FAF6EF] p-3 text-[11px]">
                {JSON.stringify(
                  {
                    storageMode: data.storageMode,
                    userId: user.id,
                    listingsCount: myListings.length,
                    ordersCount: data.orders.length,
                    wallet: data.wallet,
                  },
                  null,
                  2
                )}
              </pre>
            </details>
          </div>
        </div>
      ) : null}

      {section === "my-listings" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {myListings.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#D8CBB8] bg-white p-8 text-center text-sm text-[#6E6257] md:col-span-2">
              Bạn chưa đăng bán món nào.
            </div>
          ) : (
            myListings.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-3xl border border-[#E6DCCB] bg-white p-4"
              >
                <div className="flex gap-3">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#FAF6EF]">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <CategoryIcon category={item.category} size={56} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-[#2C241E]">{item.title}</div>
                    <div className="text-sm font-bold text-[#B45309] tabular-nums">
                      {formatVND(item.price)}
                    </div>
                    <div className="mt-1 text-xs text-[#6E6257]">
                      Trạng thái:{" "}
                      <strong>
                        {item.status === "available"
                          ? "Đang bán"
                          : item.status === "reserved"
                            ? "Đang giữ đơn"
                            : item.status === "sold"
                              ? "Đã bán"
                              : "Tạm ngừng"}
                      </strong>
                    </div>
                  </div>
                </div>

                {item.status === "available" || item.status === "stopped" ? (
                  <div className="flex flex-wrap gap-2 border-t border-[#EFE7DA] pt-3 text-xs">
                    <button
                      type="button"
                      onClick={() => onEditListing(item)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#DFD4C2] px-3 py-1.5 font-semibold"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Sửa
                    </button>
                    {item.status === "available" ? (
                      <button
                        type="button"
                        onClick={() => handleListingAction(item, "confirm_stock")}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#2E6F40] bg-[#E8F2EA] px-3 py-1.5 font-semibold text-[#2E6F40]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Xác nhận còn
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => handleListingAction(item, "toggle_stop")}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#DFD4C2] px-3 py-1.5 font-semibold"
                    >
                      {item.status === "stopped" ? (
                        <>
                          <PlayCircle className="h-3.5 w-3.5" /> Mở lại
                        </>
                      ) : (
                        <>
                          <PauseCircle className="h-3.5 w-3.5" /> Tạm ngừng
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleListingAction(item, "delete")}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 font-semibold text-[#B91C1C]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xóa
                    </button>
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>
      ) : null}

      {section === "saved" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {savedListings.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#D8CBB8] bg-white p-8 text-center text-sm text-[#6E6257] sm:col-span-2 lg:col-span-3">
              Bạn chưa lưu món nào.
            </div>
          ) : (
            savedListings.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-3xl border border-[#E6DCCB] bg-white p-4"
              >
                <button
                  type="button"
                  onClick={() => onOpenListing(item)}
                  className="text-left"
                >
                  <div className="text-sm font-bold text-[#2C241E]">{item.title}</div>
                  <div className="mt-1 text-base font-bold text-[#B45309] tabular-nums">
                    {formatVND(item.price)}
                  </div>
                  <div className="mt-1 text-xs text-[#6E6257]">{item.district}</div>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleSave(item.id)}
                  className="mt-3 rounded-xl border border-[#DFD4C2] px-3 py-1.5 text-xs font-semibold text-[#5E5248]"
                >
                  Bỏ lưu
                </button>
              </div>
            ))
          )}
        </div>
      ) : null}

      {section === "history" ? (
        <div className="space-y-3">
          {finishedOrders.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#D8CBB8] bg-white p-8 text-center text-sm text-[#6E6257]">
              Chưa có giao dịch đã hoàn tất, đã hủy hoặc hoàn tiền.
            </div>
          ) : (
            finishedOrders.map((o) => (
              <div
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E6DCCB] bg-white p-4 text-xs"
              >
                <div>
                  <div className="font-bold text-[#2C241E]">
                    {o.orderCode} · {o.productSnapshots.map((s) => s.title).join(", ")}
                  </div>
                  <div className="text-[#6E6257]">
                    {o.buyerId === user.id ? `Mua từ ${o.sellerName}` : `Bán cho ${o.buyerName}`} ·{" "}
                    {formatDateTimeVN(o.updatedAt)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-[#B45309] tabular-nums">
                    {formatVND(o.amount)}
                  </div>
                  <div className="font-semibold text-[#2E6F40]">{o.status}</div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
