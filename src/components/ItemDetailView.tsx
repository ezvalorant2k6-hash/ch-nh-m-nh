"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Flag,
  Heart,
  Info,
  MapPin,
  MessageCircle,
  Plus,
  Share2,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { QUICK_CHAT_QUESTIONS, resolveListingImages } from "@/lib/catalog";
import { formatDateTimeVN, formatRelativeTimeVN, formatVND } from "@/lib/format";
import { AppHeader, type AppNavRoute } from "@/components/AppHeader";
import { AuthDialog } from "@/components/AuthDialog";
import { ListingFormDialog } from "@/components/ListingFormDialog";
import { ListingPhoto } from "@/components/ListingPhoto";
import { NativeDialog } from "@/components/NativeDialog";
import type { AccountSubSection } from "@/components/ProfileListsView";
import type { BootstrapPayload, District, Listing } from "@/types/secondhand";

interface ItemDetailViewProps {
  initialData: BootstrapPayload;
  listingId: string;
}

export function ItemDetailView({ initialData, listingId }: ItemDetailViewProps) {
  const router = useRouter();
  const [data, setData] = useState<BootstrapPayload>(initialData);
  const listing = useMemo(
    () => data.listings.find((l) => l.id === listingId) ?? null,
    [data.listings, listingId]
  );

  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>(listing ? [listing.id] : []);
  const [offerAmount, setOfferAmount] = useState(listing ? String(listing.price) : "");
  const [submittingOffer, setSubmittingOffer] = useState(false);
  const [sendingQuickChat, setSendingQuickChat] = useState<string | null>(null);
  const [topupNotice, setTopupNotice] = useState<{
    shortfall: number;
    deadlineIso: string | null;
  } | null>(null);

  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);

  const [authOpen, setAuthOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createPresetCategory, setCreatePresetCategory] = useState<Listing["category"] | undefined>(
    undefined
  );

  const [showStickyBar, setShowStickyBar] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const heroTriggerRef = useRef<HTMLDivElement>(null);
  const offerSectionRef = useRef<HTMLElement>(null);
  const conditionPopoverId = useId();

  const refreshData = useCallback(async () => {
    try {
      const res = await fetch("/api/bootstrap", { cache: "no-store" });
      if (!res.ok) return;
      const next = (await res.json()) as BootstrapPayload;
      setData(next);
    } catch {
      // Giữ trạng thái hiện tại
    }
  }, []);

  useEffect(() => {
    if (!listing) return;
    setSelectedIds([listing.id]);
    setOfferAmount(String(listing.price));
    setActivePhotoIndex(0);
    setTopupNotice(null);
  }, [listing]);

  useEffect(() => {
    const target = heroTriggerRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowStickyBar(!entry.isIntersecting);
      },
      { threshold: 0.1 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [listing?.id]);

  const photos = useMemo(() => (listing ? resolveListingImages(listing) : []), [listing]);
  const bentoSideIndices = useMemo(
    () =>
      photos
        .map((_, idx) => idx)
        .filter((idx) => idx !== activePhotoIndex)
        .slice(0, 2),
    [photos, activePhotoIndex]
  );

  const sameSellerAvailable = useMemo(() => {
    if (!listing) return [];
    return data.listings.filter(
      (item) =>
        item.sellerId === listing.sellerId &&
        item.status === "available" &&
        item.id !== listing.id
    );
  }, [data.listings, listing]);

  const similarItems = useMemo(() => {
    if (!listing) return [];
    const sameCat = data.listings.filter(
      (item) =>
        item.id !== listing.id &&
        item.status === "available" &&
        item.category === listing.category
    );
    const sameDist = data.listings.filter(
      (item) =>
        item.id !== listing.id &&
        item.status === "available" &&
        item.category !== listing.category &&
        item.district === listing.district
    );
    return [...sameCat, ...sameDist].slice(0, 5);
  }, [data.listings, listing]);

  const sellerReviews = useMemo(() => {
    if (!listing) return [];
    return data.reviews.filter((r) => r.sellerId === listing.sellerId);
  }, [data.reviews, listing]);

  const bundleTotal = useMemo(() => {
    return selectedIds.reduce((sum, id) => {
      const found = data.listings.find((item) => item.id === id);
      return sum + (found?.price ?? 0);
    }, 0);
  }, [data.listings, selectedIds]);

  function navigateMain(route: AppNavRoute, sub?: AccountSubSection) {
    if (route === "browse") {
      router.push("/");
      return;
    }
    const params = new URLSearchParams({ tab: route });
    if (sub) params.set("section", sub);
    router.push(`/?${params.toString()}`);
  }

  async function handleLogout() {
    await fetch("/api/auth/session", { method: "DELETE" });
    toast.info("Đã đăng xuất khỏi phiên hiện tại.");
    await refreshData();
  }

  async function handleToggleSave(targetId: string) {
    if (!data.currentUser) {
      setAuthOpen(true);
      return;
    }
    const res = await fetch(`/api/listings/${targetId}/save`, { method: "POST" });
    if (!res.ok) {
      toast.error("Không lưu được món.");
      return;
    }
    const json = (await res.json()) as { saved: boolean };
    toast.success(json.saved ? "Đã thêm vào danh sách Đã lưu." : "Đã bỏ khỏi danh sách lưu.");
    await refreshData();
  }

  async function handleShare() {
    const shareUrl = window.location.href;
    if (navigator.share && listing) {
      try {
        await navigator.share({ title: listing.title, url: shareUrl });
        return;
      } catch {
        // Fallback sang copy clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Đã sao chép đường dẫn món đồ.");
    } catch {
      toast.info("Hãy sao chép đường dẫn trên thanh trình duyệt.");
    }
  }

  function openChatFlow() {
    if (!listing) return;
    if (!data.currentUser) {
      setAuthOpen(true);
      return;
    }
    const params = new URLSearchParams({
      tab: "chat",
      kind: "listing",
      id: listing.id,
      peerId: listing.sellerId,
    });
    router.push(`/?${params.toString()}`);
  }

  async function handleQuickQuestion(question: string) {
    if (!listing) return;
    if (!data.currentUser) {
      setAuthOpen(true);
      return;
    }
    setSendingQuickChat(question);
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: listing.id,
          peerId: listing.sellerId,
          text: question,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(json.error || "Không gửi được tin nhắn.");
        return;
      }
      const params = new URLSearchParams({
        tab: "chat",
        kind: "listing",
        id: listing.id,
        peerId: listing.sellerId,
      });
      router.push(`/?${params.toString()}`);
    } catch {
      toast.error("Lỗi kết nối khi gửi tin nhắn.");
    } finally {
      setSendingQuickChat(null);
    }
  }

  function toggleBundleItem(itemId: string) {
    if (!listing) return;
    setSelectedIds((prev) => {
      const next = prev.includes(itemId)
        ? prev.filter((x) => x !== itemId)
        : [...prev, itemId];
      const safeNext = next.length === 0 ? [listing.id] : next;
      const nextTotal = safeNext.reduce(
        (sum, id) => sum + (data.listings.find((i) => i.id === id)?.price ?? 0),
        0
      );
      setOfferAmount(String(nextTotal));
      return safeNext;
    });
  }

  async function handleSendOffer(e: React.FormEvent) {
    e.preventDefault();
    if (!listing) return;
    if (!data.currentUser) {
      setAuthOpen(true);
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
      const json = (await res.json()) as {
        error?: string;
        needsTopup?: boolean;
        shortfall?: number;
        fundingDeadlineAt?: string | null;
      };
      if (!res.ok) {
        toast.error(json.error || "Không gửi được đề nghị.");
        return;
      }
      if (json.needsTopup && json.shortfall) {
        setTopupNotice({
          shortfall: json.shortfall,
          deadlineIso: json.fundingDeadlineAt ?? null,
        });
        toast.warning(
          `Đã gửi đề nghị! Bạn cần nạp thêm ${formatVND(json.shortfall)} trong vòng 1 giờ để giữ hiệu lực.`
        );
      } else {
        setTopupNotice(null);
        toast.success(
          "Đã gửi đề nghị giá. Tiền chỉ được giữ khi người bán bấm chấp nhận!"
        );
      }
      await refreshData();
    } catch {
      toast.error("Lỗi kết nối khi gửi đề nghị.");
    } finally {
      setSubmittingOffer(false);
    }
  }

  async function handleSendReport(e: React.FormEvent) {
    e.preventDefault();
    if (!listing) return;
    if (!data.currentUser) {
      setAuthOpen(true);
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
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(json.error || "Không gửi được báo cáo.");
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

  function handleQuickFeedbackClick() {
    if (data.feedbackFormUrl) {
      const sep = data.feedbackFormUrl.includes("?") ? "&" : "?";
      const screenLabel = encodeURIComponent(`item:${listingId}`);
      const userLabel = encodeURIComponent(data.currentUser?.id ?? "guest");
      window.open(
        `${data.feedbackFormUrl}${sep}screen=${screenLabel}&user=${userLabel}`,
        "_blank",
        "noopener,noreferrer"
      );
      return;
    }
    setFeedbackOpen(true);
  }

  async function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    const clean = feedbackText.trim();
    if (clean.length < 5) {
      toast.error("Vui lòng nhập nội dung góp ý ít nhất 5 ký tự.");
      return;
    }
    setSendingFeedback(true);
    try {
      if (data.currentUser) {
        const res = await fetch("/api/reports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: "user",
            targetId: `feedback-item-${listingId}`,
            reason: `[Góp ý trang chi tiết ${listingId}] ${clean}`,
          }),
        });
        if (!res.ok) {
          toast.error("Không gửi được góp ý lúc này.");
          return;
        }
      }
      toast.success("Cảm ơn bạn đã góp ý cho Sạp đồ Si!");
      setFeedbackText("");
      setFeedbackOpen(false);
    } catch {
      toast.error("Lỗi kết nối khi gửi góp ý.");
    } finally {
      setSendingFeedback(false);
    }
  }

  const pendingOrdersCount = data.orders.filter(
    (o) => !["completed", "cancelled", "refunded"].includes(o.status)
  ).length;

  if (!listing) {
    return (
      <div className="min-h-dvh bg-[#FFFFFF] text-[#18181B]">
        <AppHeader
          shopName={data.settings.shopName}
          activeRoute="browse"
          currentUser={data.currentUser}
          wallet={data.wallet}
          isAdmin={data.isAdmin}
          searchQuery=""
          selectedDistrict="ALL"
          pendingOrdersCount={pendingOrdersCount}
          onSearchChange={(q) => router.push(q ? `/?q=${encodeURIComponent(q)}` : "/")}
          onDistrictChange={(d: District | "ALL") =>
            router.push(d === "ALL" ? "/" : `/?district=${encodeURIComponent(d)}`)
          }
          onNavigate={navigateMain}
          onOpenCreateListing={() => {
            if (!data.currentUser) setAuthOpen(true);
            else setCreateOpen(true);
          }}
          onOpenAuth={() => setAuthOpen(true)}
          onLogout={handleLogout}
        />
        <main className="mx-auto max-w-2xl px-4 py-16 text-center">
          <img
            src="/brand/empty-order.png"
            alt=""
            width={160}
            height={140}
            className="mx-auto mb-4 h-28 w-auto object-contain"
          />
          <h1 className="text-xl font-bold text-[#18181B]">Không tìm thấy món đồ này</h1>
          <p className="mt-2 text-sm text-[#71717A]">
            Món đồ có thể đã được chủ sạp gỡ xuống hoặc đường dẫn không đúng.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#E85D2A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#CF4B19]"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại trang chủ
          </Link>
        </main>
      </div>
    );
  }

  const isOwn = data.currentUser?.id === listing.sellerId;
  const isSaved = data.savedListingIds.includes(listing.id);
  const savedCount = data.stats.savedCountByListing[listing.id] ?? 0;
  const inquiryCount = data.stats.inquiryCountByListing[listing.id] ?? 0;
  const sellerStat = data.stats.sellerStatsByProfile[listing.sellerId];
  const avgRating = sellerReviews.length
    ? (sellerReviews.reduce((s, r) => s + r.rating, 0) / sellerReviews.length).toFixed(1)
    : null;
  const mainPhoto = photos[activePhotoIndex] ?? "";

  return (
    <div className="min-h-dvh bg-[#FFFFFF] pb-24 text-[#18181B] lg:pb-12">
      <AppHeader
        shopName={data.settings.shopName}
        activeRoute="browse"
        currentUser={data.currentUser}
        wallet={data.wallet}
        isAdmin={data.isAdmin}
        searchQuery=""
        selectedDistrict="ALL"
        pendingOrdersCount={pendingOrdersCount}
        onSearchChange={(q) => router.push(q ? `/?q=${encodeURIComponent(q)}` : "/")}
        onDistrictChange={(d: District | "ALL") =>
          router.push(d === "ALL" ? "/" : `/?district=${encodeURIComponent(d)}`)
        }
        onNavigate={navigateMain}
        onOpenCreateListing={() => {
          if (!data.currentUser) {
            setAuthOpen(true);
            return;
          }
          setCreatePresetCategory(undefined);
          setCreateOpen(true);
        }}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
      />

      {/* Sticky Action Bar trên Desktop khi cuộn xuống */}
      {showStickyBar && !isOwn && listing.status === "available" ? (
        <div className="fixed inset-x-0 top-16 z-20 hidden border-b border-[#E7E5E4] bg-[#FFFFFF]/95 backdrop-blur-xs lg:block">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#F6F4EF]">
                <ListingPhoto
                  listingId={listing.id}
                  imageUrl={listing.imageUrl}
                  imageUrls={listing.imageUrls}
                  title={listing.title}
                  category={listing.category}
                  iconSize={20}
                />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[#18181B]">{listing.title}</div>
                <div className="font-price text-sm font-bold text-[#18181B]">
                  {formatVND(listing.price)}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                onClick={openChatFlow}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#CF4B19]"
              >
                <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
                Nhắn thương lượng
              </button>
              <button
                type="button"
                onClick={() =>
                  offerSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
                }
                className="rounded-lg bg-[#18181B] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                Gửi đề nghị
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <main className="mx-auto max-w-7xl px-4 py-4 md:px-6 md:py-8">
        {/* Thanh quay lại gọn trên mobile */}
        <div className="mb-3 flex items-center justify-between lg:hidden">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#F6F4EF] px-3 py-1.5 text-xs font-semibold text-[#18181B]"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại chợ
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShare}
              aria-label="Chia sẻ món đồ"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E7E5E4] bg-white text-[#18181B]"
            >
              <Share2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => handleToggleSave(listing.id)}
              aria-label={isSaved ? "Bỏ lưu món" : "Lưu món"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E7E5E4] bg-white text-[#18181B]"
            >
              <Heart
                className={`h-4 w-4 ${isSaved ? "fill-[#E85D2A] text-[#E85D2A]" : ""}`}
              />
            </button>
          </div>
        </div>

        {/* Bố cục 2 cột: Trái 58% (7 cols) | Phải 42% (5 cols) */}
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Cột trái: Gallery Bento linh hoạt + Thẻ người bán */}
          <div className="flex flex-col gap-5 lg:col-span-7">
            {/* Mobile Carousel Vuốt ngang */}
            <div className="relative overflow-hidden rounded-lg bg-[#F6F4EF] lg:hidden">
              {photos.length > 0 ? (
                <div
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    if (el.clientWidth > 0) {
                      const nextIdx = Math.round(el.scrollLeft / el.clientWidth);
                      if (
                        nextIdx >= 0 &&
                        nextIdx < photos.length &&
                        nextIdx !== activePhotoIndex
                      ) {
                        setActivePhotoIndex(nextIdx);
                      }
                    }
                  }}
                  className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto"
                >
                  {photos.map((src, i) => (
                    <div key={`${src}-${i}`} className="aspect-square w-full shrink-0 snap-center">
                      <img
                        src={src}
                        alt={`${listing.title} - ảnh ${i + 1}`}
                        className="h-full w-full object-contain"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="aspect-square w-full">
                  <ListingPhoto
                    listingId={listing.id}
                    imageUrl={listing.imageUrl}
                    imageUrls={listing.imageUrls}
                    title={listing.title}
                    category={listing.category}
                    fit="contain"
                    priority
                    iconSize={72}
                  />
                </div>
              )}
              {photos.length > 1 ? (
                <span className="pointer-events-none absolute right-3 bottom-3 rounded-md bg-[#18181B]/75 px-2 py-0.5 text-xs font-medium text-white tabular-nums">
                  {activePhotoIndex + 1}/{photos.length}
                </span>
              ) : null}
            </div>

            {/* Desktop Bento (1 lớn + 2 nhỏ) / Clean Photo Frame */}
            <div className="hidden lg:block">
              {photos.length >= 3 ? (
                <div className="grid grid-cols-12 gap-2.5">
                  <div className="relative col-span-8 aspect-square overflow-hidden rounded-lg bg-[#F6F4EF]">
                    <img
                      src={mainPhoto}
                      alt={listing.title}
                      fetchPriority="high"
                      className="h-full w-full object-contain"
                    />
                    <span className="pointer-events-none absolute right-3 bottom-3 rounded-md bg-[#18181B]/75 px-2 py-0.5 text-xs font-medium text-white tabular-nums">
                      {activePhotoIndex + 1}/{photos.length}
                    </span>
                  </div>
                  <div className="col-span-4 flex flex-col gap-2.5">
                    {bentoSideIndices.map((idx) => {
                      const src = photos[idx];
                      return (
                        <button
                          key={`${src}-${idx}`}
                          type="button"
                          onClick={() => setActivePhotoIndex(idx)}
                          className="relative flex-1 overflow-hidden rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] opacity-90 transition hover:border-[#18181B] hover:opacity-100"
                        >
                          <img
                            src={src}
                            alt={`${listing.title} - góc ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="relative aspect-[4/3] max-h-[500px] w-full overflow-hidden rounded-lg bg-[#F6F4EF]">
                    <ListingPhoto
                      listingId={listing.id}
                      imageUrl={mainPhoto || listing.imageUrl}
                      imageUrls={mainPhoto ? [mainPhoto] : listing.imageUrls}
                      title={listing.title}
                      category={listing.category}
                      fit="contain"
                      priority
                      iconSize={88}
                    />
                    {photos.length > 1 ? (
                      <span className="pointer-events-none absolute right-3 bottom-3 rounded-md bg-[#18181B]/75 px-2 py-0.5 text-xs font-medium text-white tabular-nums">
                        {activePhotoIndex + 1}/{photos.length}
                      </span>
                    ) : null}
                  </div>
                  {photos.length > 1 ? (
                    <div className="flex items-center gap-2.5">
                      {photos.map((src, idx) => (
                        <button
                          key={`${src}-${idx}`}
                          type="button"
                          onClick={() => setActivePhotoIndex(idx)}
                          className={`h-20 w-20 overflow-hidden rounded-lg bg-[#F6F4EF] ${
                            activePhotoIndex === idx
                              ? "ring-2 ring-[#18181B]"
                              : "border border-[#E7E5E4]"
                          }`}
                        >
                          <img
                            src={src}
                            alt={`${listing.title} - ảnh ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}

              {photos.length > 3 ? (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {photos.map((src, idx) => (
                    <button
                      key={`thumb-${src}-${idx}`}
                      type="button"
                      onClick={() => setActivePhotoIndex(idx)}
                      className={`h-16 w-16 overflow-hidden rounded-lg bg-[#F6F4EF] ${
                        activePhotoIndex === idx
                          ? "ring-2 ring-[#18181B]"
                          : "border border-[#E7E5E4]"
                      }`}
                    >
                      <img
                        src={src}
                        alt={`${listing.title} - thu nhỏ ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Thẻ uy tín người bán & điểm hẹn gợi ý trên #F6F4EF */}
            <article className="space-y-2.5 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FFFFFF] text-sm font-bold text-[#18181B] border border-[#E7E5E4]">
                    {listing.sellerName.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="space-y-0.5">
                    <h2 className="text-[15px] font-semibold text-[#18181B]">
                      {listing.sellerName} · Khu vực {listing.district}
                    </h2>
                    <p className="text-xs text-[#71717A]">
                      {sellerStat?.lastActiveAt
                        ? `Hoạt động ${formatRelativeTimeVN(sellerStat.lastActiveAt).toLowerCase()}`
                        : `Xác nhận còn hàng lúc ${formatDateTimeVN(listing.confirmedAt)}`}
                      {sellerStat?.responseRate !== null && sellerStat?.responseRate !== undefined
                        ? ` · Phản hồi ${sellerStat.responseRate}%`
                        : ""}
                      {avgRating ? ` · ${avgRating}★ (${sellerReviews.length})` : ""}
                    </p>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#18181B] tabular-nums">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#18181B]" />
                  Đã giao {sellerStat?.completedCount ?? 0} món
                </span>
              </div>

              <div className="flex items-start gap-2 border-t border-[#E7E5E4] pt-2.5 text-xs text-[#18181B]">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E85D2A]" />
                <span>
                  Điểm hẹn gợi ý:{" "}
                  <strong>
                    {listing.meetupSpot || `Khu vực công cộng tại ${listing.district}`}
                  </strong>{" "}
                  <span className="text-[#71717A]">(không hiển thị số phòng / địa chỉ riêng)</span>
                </span>
              </div>
            </article>
          </div>

          {/* Cột phải: Thông tin món, Nút hành động, Chip hỏi nhanh, Khối Offer */}
          <div className="flex flex-col gap-5 lg:col-span-5">
            <div ref={heroTriggerRef} className="space-y-3">
              {/* Breadcrumb */}
              <nav aria-label="Đường dẫn" className="flex flex-wrap items-center gap-1.5 text-xs text-[#71717A]">
                <Link href="/" className="hover:text-[#18181B]">
                  Trang chủ
                </Link>
                <span aria-hidden="true">/</span>
                <span>{listing.category}</span>
                <span aria-hidden="true">/</span>
                <span className="truncate text-[#18181B]">{listing.title}</span>
              </nav>

              <h1 className="text-2xl leading-8 font-bold tracking-[-0.3px] text-[#18181B] text-balance">
                {listing.title}
              </h1>

              <div>
                <p className="font-price text-[28px] leading-[34px] font-bold tracking-[-0.5px] text-[#18181B]">
                  {formatVND(listing.price)}
                </p>
                {inquiryCount > 0 || savedCount > 0 ? (
                  <p className="mt-1 text-xs text-[#71717A] tabular-nums">
                    {inquiryCount} người đang hỏi · {savedCount} lượt lưu
                  </p>
                ) : null}
              </div>

              {/* Tình trạng + (i) toggletip + Quận */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-[#F6F4EF] px-2.5 py-1 text-xs font-medium text-[#18181B]">
                  <span>{listing.condition}</span>
                  <button
                    type="button"
                    popoverTarget={conditionPopoverId}
                    popoverTargetAction="toggle"
                    aria-label="Xem giải thích quy chuẩn tình trạng"
                    className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[#71717A] hover:text-[#18181B]"
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </span>

                <div
                  id={conditionPopoverId}
                  popover="auto"
                  className="condition-popover max-w-xs rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-3 text-xs leading-relaxed text-[#18181B] shadow-md"
                >
                  <p className="font-semibold">Quy chuẩn 2 tình trạng trên Sạp đồ Si:</p>
                  <p className="mt-1 text-[#71717A]">
                    • <strong>Còn mới:</strong> Chưa dùng hoặc dùng rất ít, ngoại hình gần như nguyên bản.
                  </p>
                  <p className="mt-0.5 text-[#71717A]">
                    • <strong>Đã sử dụng:</strong> Đang dùng bình thường, có thể có dấu vết sử dụng tự nhiên.
                  </p>
                </div>

                <span className="inline-flex items-center gap-1 rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#18181B]">
                  <MapPin className="h-3.5 w-3.5 text-[#18181B]" />
                  {listing.district}
                </span>

                {listing.status !== "available" ? (
                  <span className="rounded-md bg-[#18181B] px-2.5 py-1 text-xs font-semibold text-white">
                    {listing.status === "reserved"
                      ? "Đang giữ đơn"
                      : listing.status === "sold"
                        ? "Đã bán"
                        : "Tạm ngừng"}
                  </span>
                ) : null}
              </div>

              <p className="pt-1 text-sm leading-[22px] text-[#18181B] whitespace-pre-line">
                {listing.description}
              </p>
            </div>

            {/* Nút hành động chính */}
            {!isOwn ? (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={openChatFlow}
                    className="col-span-2 inline-flex items-center justify-center gap-2 rounded-lg bg-[#E85D2A] px-4 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#CF4B19]"
                  >
                    <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
                    <span>Nhắn thương lượng</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleSave(listing.id)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-3 text-sm font-semibold transition-colors duration-150 ${
                      isSaved
                        ? "border-[#E85D2A] bg-[#FFEDE8] text-[#E85D2A]"
                        : "border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B] hover:bg-[#F6F4EF]"
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${isSaved ? "fill-current" : ""}`} />
                    <span>{isSaved ? "Đã lưu" : "Lưu món"}</span>
                  </button>
                </div>

                {/* 3 chip câu hỏi nhanh 1 chạm kiểu Chợ Tốt */}
                {listing.status === "available" ? (
                  <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-0.5">
                    {QUICK_CHAT_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={sendingQuickChat !== null}
                        onClick={() => handleQuickQuestion(q)}
                        className="shrink-0 rounded-md border border-[#E7E5E4] bg-[#F6F4EF] px-2.5 py-1.5 text-xs font-medium text-[#18181B] transition hover:border-[#18181B] disabled:opacity-50"
                      >
                        {sendingQuickChat === q ? "Đang gửi..." : q}
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="flex items-center justify-between text-xs text-[#71717A]">
                  <button
                    type="button"
                    onClick={handleShare}
                    className="hidden items-center gap-1 hover:text-[#18181B] lg:inline-flex"
                  >
                    <Share2 className="h-3.5 w-3.5" /> Chia sẻ món này
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReport((v) => !v)}
                    className="inline-flex items-center gap-1 hover:text-[#BA1A1A]"
                  >
                    <Flag className="h-3.5 w-3.5" /> Báo cáo tin đăng
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-3.5 text-xs text-[#18181B]">
                Đây là món bạn đang đăng. Vào mục{" "}
                <button
                  type="button"
                  onClick={() => navigateMain("account", "my-listings")}
                  className="font-semibold text-[#E85D2A] underline underline-offset-2"
                >
                  Món đã đăng
                </button>{" "}
                để chỉnh sửa hoặc tạm ngừng.
              </div>
            )}

            {showReport && !isOwn ? (
              <form
                onSubmit={handleSendReport}
                className="space-y-2.5 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-4"
              >
                <label htmlFor="report-reason" className="block text-xs font-semibold text-[#18181B]">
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
                  className="w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-sm outline-none focus:border-[#18181B]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowReport(false)}
                    className="rounded-lg px-3 py-1.5 text-xs font-semibold text-[#71717A]"
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    disabled={submittingReport}
                    className="rounded-lg bg-[#18181B] px-3.5 py-1.5 text-xs font-semibold text-white"
                  >
                    {submittingReport ? "Đang gửi..." : "Gửi báo cáo"}
                  </button>
                </div>
              </form>
            ) : null}

            {/* Khối Gửi đề nghị giá / Mua gộp trên #F6F4EF */}
            {!isOwn && listing.status === "available" ? (
              <section
                ref={offerSectionRef}
                aria-label="Gửi đề nghị giá hoặc mua gộp"
                className="space-y-4 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-[#18181B]">
                    Gửi đề nghị giá / Mua gộp
                  </h2>
                  <span className="text-xs text-[#71717A] tabular-nums">
                    Tổng niêm yết: <strong className="text-[#18181B]">{formatVND(bundleTotal)}</strong>
                  </span>
                </div>

                {sameSellerAvailable.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-[#18181B]">
                      Mua gộp thêm từ sạp của {listing.sellerName} (tùy chọn):
                    </p>
                    <div className="space-y-1.5">
                      {sameSellerAvailable.slice(0, 5).map((extra) => (
                        <label
                          key={extra.id}
                          className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2.5 text-sm"
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(extra.id)}
                              onChange={() => toggleBundleItem(extra.id)}
                              className="h-4 w-4 shrink-0 rounded border border-[#A1A1AA] accent-[#E85D2A]"
                            />
                            <span className="truncate text-[#18181B]">{extra.title}</span>
                          </span>
                          <span className="font-price shrink-0 text-[15px] font-bold text-[#18181B]">
                            +{formatVND(extra.price)}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}

                <form onSubmit={handleSendOffer} className="space-y-3">
                  <div>
                    <label
                      htmlFor="offer-amount"
                      className="mb-1.5 block text-[13px] font-medium text-[#18181B]"
                    >
                      Mức giá bạn muốn đề nghị (đ)
                    </label>
                    <input
                      id="offer-amount"
                      type="number"
                      min={1000}
                      step={1000}
                      required
                      value={offerAmount}
                      onChange={(e) => setOfferAmount(e.target.value)}
                      className="font-price w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2.5 text-lg font-bold text-[#18181B] outline-none focus:border-[#18181B]"
                    />
                  </div>

                  {/* Minh bạch phí bảo vệ giao dịch */}
                  <div className="flex items-center gap-2 rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-xs text-[#18181B]">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#E85D2A]" />
                    <span>
                      Phí bảo vệ giao dịch: <strong>0đ</strong>{" "}
                      <span className="text-[#71717A]">(Ưu đãi thử nghiệm)</span>
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-[#71717A]">
                    Không khóa tiền ngay khi gửi. Chỉ giữ tiền khi người bán bấm nhận đề nghị
                    (nếu ví chưa đủ, bạn có <strong>1 giờ</strong> để nạp thêm). Hệ thống tự động
                    hủy các đề nghị khác nếu số dư không đủ. Tiền được bảo vệ đến khi bạn xác nhận
                    đã nhận và kiểm tra món.
                  </p>

                  {topupNotice ? (
                    <div className="space-y-1.5 rounded-lg border border-[#E85D2A]/40 bg-[#FFEDE8] p-3 text-xs text-[#18181B]">
                      <div className="font-semibold text-[#5D1800]">
                        Ví cần nạp thêm {formatVND(topupNotice.shortfall)} trong vòng 1 giờ
                        {topupNotice.deadlineIso
                          ? ` (trước ${formatDateTimeVN(topupNotice.deadlineIso)})`
                          : ""}
                        .
                      </div>
                      <button
                        type="button"
                        onClick={() => navigateMain("wallet")}
                        className="font-semibold text-[#E85D2A] underline underline-offset-2"
                      >
                        Mở Ví để nạp tiền ngay →
                      </button>
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={submittingOffer}
                    className="w-full rounded-lg bg-[#18181B] px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
                  >
                    {submittingOffer
                      ? "Đang gửi đề nghị..."
                      : `Gửi đề nghị giá (${selectedIds.length} món)`}
                  </button>
                </form>
              </section>
            ) : null}
          </div>
        </div>

        {/* Dải kéo nguồn cung kiểu Chợ Tốt */}
        <section className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-5 py-3.5">
          <div className="text-sm text-[#18181B]">
            <strong>Nhà bạn có món tương tự muốn pass?</strong>{" "}
            <span className="text-[#71717A]">Đăng nhanh chỉ mất 30 giây cho hàng xóm quanh khu xem.</span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!data.currentUser) {
                setAuthOpen(true);
                return;
              }
              setCreatePresetCategory(listing.category);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D2A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#CF4B19]"
          >
            <Plus className="h-4 w-4" />
            Đăng nhanh
          </button>
        </section>

        {/* Lưới Món tương tự quanh khu */}
        {similarItems.length > 0 ? (
          <section aria-label="Món tương tự quanh khu" className="mt-8 space-y-4">
            <h2 className="text-lg font-semibold text-[#18181B]">Món tương tự quanh khu</h2>
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
              {similarItems.map((item) => (
                <article key={item.id} className="group flex flex-col">
                  <Link href={`/items/${item.id}`} className="block">
                    <div className="mb-2 aspect-square w-full overflow-hidden rounded-lg bg-[#F6F4EF]">
                      <ListingPhoto
                        listingId={item.id}
                        imageUrl={item.imageUrl}
                        imageUrls={item.imageUrls}
                        title={item.title}
                        category={item.category}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    </div>
                    <p className="font-price text-[16px] font-bold text-[#18181B]">
                      {formatVND(item.price)}
                    </p>
                    <h3 className="truncate text-sm text-[#18181B] group-hover:text-[#E85D2A]">
                      {item.title}
                    </h3>
                    <p className="truncate text-xs text-[#71717A]">
                      {item.meetupSpot ? `${item.meetupSpot} · ` : ""}
                      {item.district}
                    </p>
                  </Link>
                </article>
              ))}
            </div>
          </section>
        ) : null}
      </main>

      {/* Chân trang gọn + Góp ý nhanh */}
      <footer className="mx-auto mt-4 flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 border-t border-[#E7E5E4] px-4 py-4 text-xs text-[#71717A] md:px-6">
        <span>Sạp đồ Si · Đồ cũ quanh 6 quận Hà Nội</span>
        <button
          type="button"
          onClick={handleQuickFeedbackClick}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 font-medium text-[#18181B] transition hover:bg-[#F6F4EF]"
        >
          <Flag className="h-3.5 w-3.5 text-[#E85D2A]" />
          Góp ý nhanh
        </button>
      </footer>

      {/* Thanh hành động ghim đáy trên Mobile */}
      {!isOwn && listing.status === "available" ? (
        <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 gap-2.5 border-t border-[#E7E5E4] bg-[#FFFFFF] px-4 pt-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom))] lg:hidden">
          <button
            type="button"
            onClick={() =>
              offerSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
            }
            className="rounded-lg bg-[#18181B] px-3 py-3 text-sm font-semibold text-white"
          >
            Gửi đề nghị
          </button>
          <button
            type="button"
            onClick={openChatFlow}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#E85D2A] px-3 py-3 text-sm font-semibold text-white"
          >
            <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
            Nhắn thương lượng
          </button>
        </div>
      ) : null}

      <AuthDialog
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={refreshData}
      />

      <ListingFormDialog
        open={createOpen}
        defaultDistrict={data.currentUser?.district}
        presetCategory={createPresetCategory}
        onClose={() => setCreateOpen(false)}
        onSaved={refreshData}
      />

      <NativeDialog
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        titleId="item-feedback-quick-title"
        title="Góp ý nhanh cho Sạp đồ Si"
        subtitle="Chia sẻ điều bạn thấy chưa tiện hoặc lỗi vừa gặp."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmitFeedback} className="space-y-4">
          <div>
            <label htmlFor="item-quick-fb" className="mb-1.5 block text-xs font-semibold text-[#18181B]">
              Nội dung góp ý (món đang xem: {listing.title})
            </label>
            <textarea
              id="item-quick-fb"
              required
              minLength={5}
              rows={4}
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder="Ví dụ: Ảnh xem trước chưa rõ, nút gửi đề nghị trên máy mình..."
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFeedbackOpen(false)}
              className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#18181B]"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={sendingFeedback}
              className="rounded-lg bg-[#E85D2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#CF4B19] disabled:opacity-60"
            >
              {sendingFeedback ? "Đang gửi..." : "Gửi góp ý"}
            </button>
          </div>
        </form>
      </NativeDialog>
    </div>
  );
}
