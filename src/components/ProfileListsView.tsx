"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  Edit3,
  PauseCircle,
  PlayCircle,
  Trash2,
  Wallet as WalletIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/components/AppContext";
import { ListingPhoto } from "@/components/ListingPhoto";
import { DISTRICTS } from "@/lib/catalog";
import { formatDateTimeVN, formatVND } from "@/lib/format";
import type { District, Listing, Order } from "@/types/secondhand";

export type AccountSubSection = "profile" | "my-listings" | "saved" | "history";

const VALID_SECTIONS: readonly AccountSubSection[] = [
  "profile",
  "my-listings",
  "saved",
  "history",
];

const HISTORY_STATUS_LABEL: Record<Order["status"], string> = {
  awaiting_delivery: "Chờ giao nhận",
  ready: "Sẵn sàng giao",
  shipped: "Đã bàn giao",
  completed: "Hoàn tất",
  cancelled: "Đã hủy",
  disputed: "Đang tranh chấp",
  needs_reconciliation: "Chờ đối soát",
  refunded: "Đã hoàn tiền",
  return_requested: "Yêu cầu trả",
  return_approved: "Duyệt trả",
  return_in_transit: "Đang gửi trả",
};

export function ProfileListsView() {
  const searchParams = useSearchParams();
  const {
    data,
    openAuthDialog,
    refreshData,
    openEditListing,
    toggleSave,
  } = useApp();

  const rawSection = searchParams.get("section");
  const section: AccountSubSection =
    rawSection && (VALID_SECTIONS as readonly string[]).includes(rawSection)
      ? (rawSection as AccountSubSection)
      : "profile";

  const user = data.currentUser;
  const setupPhonePrompt = searchParams.get("setupPhone") === "1";
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [district, setDistrict] = useState<District>(user?.district ?? "Cầu Giấy");
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName);
    setPhone(user.phone ?? (user.method === "phone" ? user.identifier : ""));
    setDistrict(user.district);
  }, [user]);

  if (!user) {
    return (
      <div className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-8 text-center">
        <h1 className="text-xl font-bold text-[#18181B]">Tài khoản cá nhân</h1>
        <p className="mt-2 text-sm text-[#71717A]">
          Đăng nhập nhanh để quản lý hồ sơ, món đã đăng, danh sách đã lưu và lịch sử giao dịch.
        </p>
        <button
          type="button"
          onClick={openAuthDialog}
          className="mt-4 rounded-lg bg-[#E85D2A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#CF4B19]"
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
        body: JSON.stringify({ displayName, district, phone }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(json.error || "Không cập nhật được hồ sơ.");
        return;
      }
      toast.success("Đã cập nhật hồ sơ cá nhân.");
      await refreshData();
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
      toast.success("Đã gỡ tin đăng.");
    }
    await refreshData();
  }

  return (
    <div className="space-y-4">
      {/* Lối tắt Ví & Đơn hàng (rất tiện trên mobile) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Link
          href="/wallet"
          className="flex items-center justify-between rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-4 text-left transition hover:border-[#18181B]"
        >
          <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#18181B]">
            <WalletIcon className="h-5 w-5 text-[#E85D2A]" />
            Ví của tôi
          </span>
          <span className="font-price text-base font-bold text-[#18181B]">
            {formatVND(data.wallet?.available ?? 0)}
          </span>
        </Link>

        <Link
          href="/orders"
          className="flex items-center justify-between rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-4 text-left transition hover:border-[#18181B]"
        >
          <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#18181B]">
            <ClipboardList className="h-5 w-5 text-[#E85D2A]" />
            Đơn hàng của tôi
          </span>
          <span className="font-price text-sm font-bold text-[#18181B]">
            {data.orders.length} đơn
          </span>
        </Link>
      </div>

      {/* Tabs mục con */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-2">
        {(
          [
            ["profile", "Hồ sơ"],
            ["my-listings", `Món đã đăng (${myListings.length})`],
            ["saved", `Đã lưu (${savedListings.length})`],
            ["history", `Lịch sử (${finishedOrders.length})`],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={key === "profile" ? "/profile" : `/profile?section=${key}`}
            replace
            aria-current={section === key ? "page" : undefined}
            className={`shrink-0 rounded-md px-3.5 py-2 text-xs font-semibold transition ${
              section === key
                ? "bg-[#18181B] text-white"
                : "bg-[#F6F4EF] text-[#18181B] hover:bg-[#E7E5E4]"
            }`}
          >
            {label}
          </Link>
        ))}
      </div>

      {section === "profile" ? (
        <form
          onSubmit={handleSaveProfile}
          className="max-w-xl space-y-4 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5"
        >
          <div>
            <h1 className="text-lg font-bold text-[#18181B]">Hồ sơ của bạn</h1>
            <p className="mt-0.5 text-xs text-[#71717A]">
              Cập nhật tên hiển thị, số điện thoại Zalo và quận mặc định để giao dịch an toàn.
            </p>
          </div>

          {!user.phone || setupPhonePrompt ? (
            <div className="rounded-lg border border-[#E85D2A]/40 bg-[#FFEDE8] p-3.5 text-xs leading-relaxed text-[#5D1800]">
              <strong>Cần bổ sung Số điện thoại (Zalo):</strong> Bạn cần nhập SĐT Zalo bên dưới để mở khóa đăng bán món, gửi đề nghị giá và nạp/rút ví. Số này chỉ hiển thị cho bạn và quản trị viên sàn khi đối soát đơn.
            </div>
          ) : null}

          <div>
            <label htmlFor="prof-name" className="mb-1.5 block text-xs font-semibold text-[#18181B]">
              Tên hiển thị
            </label>
            <input
              id="prof-name"
              type="text"
              required
              minLength={2}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-base outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
            />
          </div>

          <div>
            <label htmlFor="prof-phone" className="mb-1.5 block text-xs font-semibold text-[#18181B]">
              Số điện thoại (Zalo) — riêng tư
            </label>
            <input
              id="prof-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Ví dụ: 0912345678"
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-base outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
            />
            <p className="mt-1 text-[11px] text-[#71717A]">
              Chỉ hiển thị với bạn và quản trị viên sàn để hỗ trợ đối soát 48h, không công khai trên trang chợ.
            </p>
          </div>

          <div>
            <label htmlFor="prof-id" className="mb-1.5 block text-xs font-semibold text-[#18181B]">
              Email đăng nhập
            </label>
            <input
              id="prof-id"
              type="text"
              disabled
              value={user.email || user.identifier}
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-base text-[#71717A]"
            />
          </div>

          <div>
            <label htmlFor="prof-dist" className="mb-1.5 block text-xs font-semibold text-[#18181B]">
              Quận mặc định
            </label>
            <select
              id="prof-dist"
              value={district}
              onChange={(e) => setDistrict(e.target.value as District)}
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-base outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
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
            className="rounded-lg bg-[#E85D2A] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#CF4B19] disabled:opacity-60"
          >
            {savingProfile ? "Đang lưu..." : "Lưu thay đổi hồ sơ"}
          </button>
        </form>
      ) : null}

      {section === "my-listings" ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {myListings.length === 0 ? (
            <div className="flex flex-col items-center rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-8 text-center text-sm text-[#71717A] md:col-span-2">
              <img src="/brand/empty-order.png" alt="" className="mb-3 h-24 w-auto object-contain" />
              Bạn chưa đăng bán món nào.
            </div>
          ) : (
            myListings.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-4"
              >
                <Link href={`/items/${item.id}`} className="flex gap-3">
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-[#F6F4EF]">
                    <ListingPhoto
                      listingId={item.id}
                      imageUrl={item.imageUrl}
                      imageUrls={item.imageUrls}
                      title={item.title}
                      category={item.category}
                      iconSize={36}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 text-sm font-semibold text-[#18181B]">
                      {item.title}
                    </div>
                    <div className="font-price mt-0.5 text-base font-bold text-[#18181B]">
                      {formatVND(item.price)}
                    </div>
                    <div className="mt-1 text-xs text-[#71717A]">
                      Trạng thái:{" "}
                      <strong className="text-[#18181B]">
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
                </Link>

                {item.status === "available" || item.status === "stopped" ? (
                  <div className="flex flex-wrap gap-2 border-t border-[#E7E5E4] pt-3 text-xs">
                    <button
                      type="button"
                      onClick={() => openEditListing(item)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#E7E5E4] px-3 py-1.5 font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Sửa
                    </button>
                    {item.status === "available" ? (
                      <button
                        type="button"
                        onClick={() => handleListingAction(item, "confirm_stock")}
                        className="inline-flex items-center gap-1 rounded-md bg-[#F6F4EF] px-3 py-1.5 font-semibold text-[#18181B]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#E85D2A]" />
                        Xác nhận còn
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => handleListingAction(item, "toggle_stop")}
                      className="inline-flex items-center gap-1 rounded-md border border-[#E7E5E4] px-3 py-1.5 font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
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
                      className="inline-flex items-center gap-1 rounded-md border border-[#E7E5E4] bg-[#FFEDE8] px-3 py-1.5 font-semibold text-[#BA1A1A]"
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
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {savedListings.length === 0 ? (
            <div className="col-span-full flex flex-col items-center rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-8 text-center text-sm text-[#71717A]">
              <img
                src="/brand/empty-saved.png"
                alt=""
                className="mb-3 h-24 w-auto object-contain"
              />
              <span>Bạn chưa lưu món nào.</span>
              <Link
                href="/"
                className="mt-3 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#18181B] transition hover:bg-[#E7E5E4]/50"
              >
                Khám phá đồ quanh khu
              </Link>
            </div>
          ) : (
            savedListings.map((item) => (
              <div key={item.id} className="flex flex-col justify-between">
                <Link href={`/items/${item.id}`} className="block">
                  <div className="aspect-square w-full overflow-hidden rounded-lg bg-[#F6F4EF]">
                    <ListingPhoto
                      listingId={item.id}
                      imageUrl={item.imageUrl}
                      imageUrls={item.imageUrls}
                      title={item.title}
                      category={item.category}
                      iconSize={48}
                    />
                  </div>
                  <div className="font-price mt-2 text-base font-bold text-[#18181B]">
                    {formatVND(item.price)}
                  </div>
                  <div className="truncate text-sm font-medium text-[#18181B]">
                    {item.title}
                  </div>
                  <div className="mt-0.5 text-xs text-[#71717A]">{item.district}</div>
                </Link>
                <button
                  type="button"
                  onClick={() => toggleSave(item.id)}
                  className="mt-2 rounded-lg border border-[#E7E5E4] px-3 py-1.5 text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                >
                  Bỏ lưu
                </button>
              </div>
            ))
          )}
        </div>
      ) : null}

      {section === "history" ? (
        <div className="space-y-2.5">
          {finishedOrders.length === 0 ? (
            <div className="flex flex-col items-center rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-8 text-center text-sm text-[#71717A]">
              <img
                src="/brand/empty-history.png"
                alt=""
                className="mb-3 h-24 w-auto object-contain"
              />
              <span>Chưa có giao dịch đã hoàn tất, đã hủy hoặc hoàn tiền.</span>
            </div>
          ) : (
            finishedOrders.map((o) => (
              <div
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-4 text-xs"
              >
                <div>
                  <div className="font-semibold text-[#18181B]">
                    {o.orderCode} · {o.productSnapshots.map((s) => s.title).join(", ")}
                  </div>
                  <div className="text-[#71717A]">
                    {o.buyerId === user.id ? `Mua từ ${o.sellerName}` : `Bán cho ${o.buyerName}`} ·{" "}
                    {formatDateTimeVN(o.updatedAt)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-price text-sm font-bold text-[#18181B]">
                    {formatVND(o.amount)}
                  </div>
                  <div className="font-semibold text-[#E85D2A]">
                    {HISTORY_STATUS_LABEL[o.status] ?? o.status}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
