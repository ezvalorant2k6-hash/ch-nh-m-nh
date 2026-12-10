"use client";

import { useEffect, useMemo, useState } from "react";
import { Bookmark, Flag, MapPin, MessageCircle, ShoppingBag, Star } from "lucide-react";
import { toast } from "sonner";
import { formatDateTimeVN, formatVND } from "@/lib/format";
import { CategoryIcon } from "@/components/CategoryIcon";
import { NativeDialog } from "@/components/NativeDialog";
import type { Listing, Profile, Review } from "@/types/secondhand";

interface ListingDetailDialogProps {
  listing: Listing | null;
  allListings: Listing[];
  currentUser: Profile | null;
  savedIds: string[];
  reviews: Review[];
  onClose: () => void;
  onRequireLogin: () => void;
  onToggleSave: (listingId: string) => Promise<void>;
  onStartChat: (listing: Listing) => void;
  onOfferCreated: () => Promise<void>;
}

export function ListingDetailDialog({
  listing,
  allListings,
  currentUser,
  savedIds,
  reviews,
  onClose,
  onRequireLogin,
  onToggleSave,
  onStartChat,
  onOfferCreated,
}: ListingDetailDialogProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [offerAmount, setOfferAmount] = useState("");
  const [submittingOffer, setSubmittingOffer] = useState(false);

  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);

  const sameSellerAvailable = useMemo(() => {
    if (!listing) return [];
    return allListings.filter(
      (item) =>
        item.sellerId === listing.sellerId &&
        item.status === "available" &&
        item.id !== listing.id
    );
  }, [allListings, listing]);

  const sellerReviews = useMemo(() => {
    if (!listing) return [];
    return reviews.filter((r) => r.sellerId === listing.sellerId);
  }, [listing, reviews]);

  useEffect(() => {
    if (!listing) return;
    setSelectedIds([listing.id]);
    setOfferAmount(String(listing.price));
    setShowReport(false);
    setReportReason("");
  }, [listing]);

  const bundleTotal = useMemo(() => {
    if (!listing) return 0;
    return selectedIds.reduce((sum, id) => {
      const found = allListings.find((item) => item.id === id);
      return sum + (found?.price ?? 0);
    }, 0);
  }, [allListings, listing, selectedIds]);

  function toggleBundleItem(itemId: string) {
    if (!listing) return;
    setSelectedIds((prev) => {
      const next = prev.includes(itemId)
        ? prev.filter((x) => x !== itemId)
        : [...prev, itemId];
      if (next.length === 0) return [listing.id];
      const nextTotal = next.reduce(
        (sum, id) => sum + (allListings.find((i) => i.id === id)?.price ?? 0),
        0
      );
      setOfferAmount(String(nextTotal));
      return next;
    });
  }

  async function handleSendOffer(e: React.FormEvent) {
    e.preventDefault();
    if (!listing) return;
    if (!currentUser) {
      onRequireLogin();
      return;
    }
    const numericAmount = Math.round(Number(offerAmount));
    if (!Number.isSafeInteger(numericAmount) || numericAmount <= 0) {
      toast.error("Nhập mức giá đề nghị hợp lệ.");
      return;
    }

    setSubmittingOffer(true);
    try {
      const res = await fetch("/api/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingIds: selectedIds,
          amount: numericAmount,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Không gửi được đề nghị.");
        return;
      }
      toast.success("Đã gửi đề nghị giá và tạm giữ tiền hàng từ ví của bạn.");
      await onOfferCreated();
      onClose();
    } catch {
      toast.error("Lỗi kết nối khi gửi đề nghị.");
    } finally {
      setSubmittingOffer(false);
    }
  }

  async function handleSendReport(e: React.FormEvent) {
    e.preventDefault();
    if (!listing) return;
    if (!currentUser) {
      onRequireLogin();
      return;
    }
    setSubmittingReport(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "product",
          targetId: listing.id,
          reason: reportReason,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Không gửi được báo cáo.");
        return;
      }
      toast.success("Đã gửi báo cáo tới quản trị viên.");
      setShowReport(false);
      setReportReason("");
    } catch {
      toast.error("Lỗi kết nối.");
    } finally {
      setSubmittingReport(false);
    }
  }

  if (!listing) {
    return (
      <NativeDialog
        open={false}
        onClose={onClose}
        titleId="detail-empty"
        title="Chi tiết món"
      >
        <div />
      </NativeDialog>
    );
  }

  const isOwn = currentUser?.id === listing.sellerId;
  const isSaved = savedIds.includes(listing.id);
  const avgRating = sellerReviews.length
    ? (
        sellerReviews.reduce((s, r) => s + r.rating, 0) / sellerReviews.length
      ).toFixed(1)
    : null;

  return (
    <NativeDialog
      open={Boolean(listing)}
      onClose={onClose}
      titleId="listing-detail-title"
      title={listing.title}
      subtitle={`${listing.category} · ${listing.condition}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-[#EFE7DA] bg-[#FAF6EF]">
            {listing.imageUrl ? (
              <img
                src={listing.imageUrl}
                alt={listing.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <CategoryIcon category={listing.category} size={112} />
            )}
          </div>

          <div className="flex flex-col justify-between gap-3">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#E8F2EA] px-2.5 py-1 text-xs font-semibold text-[#2E6F40]">
                  {listing.status === "available"
                    ? "Còn bán"
                    : listing.status === "reserved"
                      ? "Đang giữ đơn"
                      : listing.status === "sold"
                        ? "Đã bán"
                        : "Tạm ngừng"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F5EFE6] px-2.5 py-1 text-xs font-medium text-[#5E5248]">
                  <MapPin className="h-3.5 w-3.5" />
                  {listing.district}
                </span>
              </div>

              <p className="text-2xl font-bold text-[#B45309] tabular-nums">
                {formatVND(listing.price)}
              </p>

              <p className="text-sm leading-relaxed text-[#4A4038]">{listing.description}</p>

              <div className="rounded-xl border border-[#EFE7DA] bg-[#FAF6EF] p-3 text-xs text-[#5E5248]">
                <div className="font-semibold text-[#2C241E]">
                  Người đăng: {listing.sellerName}
                  {avgRating ? (
                    <span className="ml-2 inline-flex items-center gap-1 text-[#B45309]">
                      <Star className="h-3.5 w-3.5 fill-current" />
                      {avgRating} ({sellerReviews.length})
                    </span>
                  ) : null}
                </div>
                <div className="mt-1">
                  Xác nhận còn hàng gần nhất: {formatDateTimeVN(listing.confirmedAt)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => (currentUser ? onToggleSave(listing.id) : onRequireLogin())}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  isSaved
                    ? "border-[#2E6F40] bg-[#E8F2EA] text-[#2E6F40]"
                    : "border-[#DFD4C2] bg-white text-[#5E5248] hover:bg-[#FAF6EF]"
                }`}
              >
                <Bookmark className={`h-4 w-4 ${isSaved ? "fill-current" : ""}`} />
                {isSaved ? "Đã lưu" : "Lưu món"}
              </button>

              {!isOwn ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (!currentUser) {
                        onRequireLogin();
                        return;
                      }
                      onStartChat(listing);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#2E6F40] bg-white px-3 py-2 text-xs font-semibold text-[#2E6F40] hover:bg-[#E8F2EA]"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Nhắn thương lượng
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowReport((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD4C2] bg-white px-3 py-2 text-xs font-semibold text-[#6E6257] hover:bg-[#FAF6EF]"
                  >
                    <Flag className="h-4 w-4" />
                    Báo cáo
                  </button>
                </>
              ) : (
                <span className="rounded-xl bg-[#F5EFE6] px-3 py-2 text-xs font-medium text-[#6E6257]">
                  Đây là món bạn đăng (quản lý tại mục Món đã đăng)
                </span>
              )}
            </div>
          </div>
        </div>

        {showReport && !isOwn ? (
          <form
            onSubmit={handleSendReport}
            className="space-y-2 rounded-2xl border border-[#E8C5B5] bg-[#FFF7F3] p-3.5"
          >
            <label htmlFor="report-reason" className="block text-xs font-semibold text-[#8A3B1E]">
              Lý do báo cáo tin đăng này
            </label>
            <textarea
              id="report-reason"
              required
              minLength={5}
              rows={2}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Ví dụ: ảnh không đúng mô tả, nghi ngờ hàng cấm, sai khu vực..."
              className="w-full rounded-xl border border-[#E8C5B5] bg-white px-3 py-2 text-sm outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReport(false)}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-[#6E6257]"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="rounded-lg bg-[#B45309] px-3 py-1.5 text-xs font-semibold text-white"
              >
                {submittingReport ? "Đang gửi..." : "Gửi báo cáo"}
              </button>
            </div>
          </form>
        ) : null}

        {!isOwn && listing.status === "available" ? (
          <form
            onSubmit={handleSendOffer}
            className="space-y-3 rounded-2xl border border-[#DCE8DC] bg-[#F5FAF5] p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-2 text-sm font-bold text-[#2E6F40]">
                <ShoppingBag className="h-4 w-4" />
                Gửi đề nghị giá / Mua gộp cùng người bán
              </h3>
              <span className="text-xs font-semibold text-[#5E5248] tabular-nums">
                Tổng niêm yết: {formatVND(bundleTotal)}
              </span>
            </div>

            {sameSellerAvailable.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#5E5248]">
                  Chọn thêm món khác của {listing.sellerName} để gộp chung một đề nghị:
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {sameSellerAvailable.slice(0, 6).map((extra) => (
                    <label
                      key={extra.id}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#DFD4C2] bg-white px-3 py-2 text-xs"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(extra.id)}
                          onChange={() => toggleBundleItem(extra.id)}
                          className="h-4 w-4 accent-[#2E6F40]"
                        />
                        <span className="truncate font-medium">{extra.title}</span>
                      </span>
                      <span className="shrink-0 font-semibold text-[#B45309] tabular-nums">
                        {formatVND(extra.price)}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label htmlFor="offer-amount" className="mb-1 block text-xs font-semibold">
                  Giá tiền hàng bạn đề nghị (VND · chưa gồm cước giao)
                </label>
                <input
                  id="offer-amount"
                  type="number"
                  min={1000}
                  step={1000}
                  required
                  value={offerAmount}
                  onChange={(e) => setOfferAmount(e.target.value)}
                  className="w-full rounded-xl border border-[#CFE0D0] bg-white px-3.5 py-2 text-sm font-bold tabular-nums outline-none focus:border-[#2E6F40]"
                />
              </div>
              <button
                type="submit"
                disabled={submittingOffer}
                className="rounded-xl bg-[#2E6F40] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#245832] disabled:opacity-60"
              >
                {submittingOffer ? "Đang giữ tiền..." : `Gửi đề nghị (${selectedIds.length} món)`}
              </button>
            </div>
            <p className="text-xs text-[#5E5248]">
              Hệ thống chỉ giữ phần tiền hàng từ ví của bạn (hết hạn sau 24h nếu chưa chốt). Chỉ
              giải ngân 97% cho người bán sau khi bạn bấm xác nhận đã nhận và kiểm tra món.
            </p>
          </form>
        ) : null}
      </div>
    </NativeDialog>
  );
}
