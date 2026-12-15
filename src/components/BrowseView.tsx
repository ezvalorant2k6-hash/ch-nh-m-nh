"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Heart, ShieldCheck } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { CategoryIcon } from "@/components/CategoryIcon";
import { ListingPhoto } from "@/components/ListingPhoto";
import {
  buildBrowseUrl,
  parseBrowseFilters,
  PRICE_RANGES,
  type BrowseFilters,
  type PriceRangeId,
} from "@/lib/browse-filters";
import {
  CATEGORIES,
  CONDITIONS,
  ITEMS_PER_PAGE,
  QUICK_SEARCH_KEYWORDS,
  resolveListingImages,
} from "@/lib/catalog";
import { formatRelativeTimeVN, formatVND } from "@/lib/format";
import type { Category, ItemCondition, Listing } from "@/types/secondhand";

export function BrowseView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    data,
    toggleSave,
    openCreateListing,
    draftSearchQuery,
    setDraftSearchQuery,
  } = useApp();

  const listings = data.listings;
  const savedIds = data.savedListingIds;
  const currentUser = data.currentUser;

  const filters = parseBrowseFilters(searchParams);
  const query = draftSearchQuery ?? filters.q;
  const {
    district: selectedDistrict,
    category: selectedCategory,
    condition: selectedCondition,
    price: priceRangeId,
    onlyAvailable,
    page,
  } = filters;

  const catScrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  function updateCategoryScrollButtons() {
    const el = catScrollerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }

  useEffect(() => {
    updateCategoryScrollButtons();
    window.addEventListener("resize", updateCategoryScrollButtons);
    return () => window.removeEventListener("resize", updateCategoryScrollButtons);
  }, []);

  function scrollCategories(direction: -1 | 1) {
    const el = catScrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * 360, behavior: "smooth" });
  }

  function updateFilters(patch: Partial<BrowseFilters>) {
    const next: BrowseFilters = {
      ...filters,
      q: query,
      ...patch,
    };
    if (patch.q !== undefined) {
      setDraftSearchQuery(null);
    }
    router.replace(buildBrowseUrl(next), { scroll: false });
  }

  const activeRange = PRICE_RANGES.find((r) => r.id === priceRangeId) ?? PRICE_RANGES[0];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    const matched = listings.filter((item) => {
      if (onlyAvailable && item.status !== "available") return false;
      if (selectedCategory !== "ALL" && item.category !== selectedCategory) return false;
      if (selectedDistrict !== "ALL" && item.district !== selectedDistrict) return false;
      if (selectedCondition !== "ALL" && item.condition !== selectedCondition) return false;
      if (activeRange.min !== null && item.price < activeRange.min) return false;
      if (activeRange.max !== null && item.price > activeRange.max) return false;
      if (q) {
        const hay = `${item.title} ${item.description} ${item.category} ${item.district} ${item.meetupSpot} ${item.sellerName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Khi hiện cả món đã giữ/đã bán, luôn đẩy xuống cuối danh sách
    if (!onlyAvailable) {
      return [...matched].sort((a, b) => {
        const rank = (s: Listing["status"]) => (s === "available" ? 0 : 1);
        return rank(a.status) - rank(b.status);
      });
    }
    return matched;
  }, [
    listings,
    onlyAvailable,
    selectedCategory,
    selectedDistrict,
    selectedCondition,
    activeRange.min,
    activeRange.max,
    query,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  const hasActiveFilters =
    query.trim() !== "" ||
    selectedCategory !== "ALL" ||
    selectedDistrict !== "ALL" ||
    selectedCondition !== "ALL" ||
    priceRangeId !== "ALL" ||
    !onlyAvailable;

  function resetFilters() {
    setDraftSearchQuery(null);
    router.replace("/", { scroll: false });
  }

  return (
    <div className="space-y-4">
      {/* Hàng từ khóa gợi ý nhanh kiểu Karrot */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-0.5 text-[13px]">
        <span className="shrink-0 font-medium text-[#71717A]">Gợi ý:</span>
        {QUICK_SEARCH_KEYWORDS.map((kw) => {
          const isActive = query.trim().toLowerCase() === kw.toLowerCase();
          return (
            <button
              key={kw}
              type="button"
              onClick={() => updateFilters({ q: isActive ? "" : kw, page: 1 })}
              className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                isActive
                  ? "bg-[#18181B] text-white"
                  : "bg-[#F6F4EF] text-[#18181B] hover:bg-[#E7E5E4]"
              }`}
            >
              {kw}
            </button>
          );
        })}
      </div>

      {/* Dải tin cậy 1 dòng trên #F6F4EF */}
      <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3 py-2 text-[12px] text-[#18181B] sm:min-h-[44px] sm:px-4 sm:text-[13px]">
        <div className="flex min-w-0 items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#18181B]" strokeWidth={1.75} />
          <span className="truncate sm:hidden">
            Giữ tiền khi chốt · Phí 0đ (Beta)
          </span>
          <span className="hidden sm:inline">
            Giao dịch quanh khu · Chỉ giữ tiền khi người bán nhận đề nghị · Phí bảo vệ 0đ (Beta) ·{" "}
            <Link
              href="/wanted"
              className="font-semibold text-[#18181B] underline decoration-[#E85D2A] decoration-2 underline-offset-4 hover:text-[#E85D2A]"
            >
              Xem Bảng Cần mua →
            </Link>
          </span>
        </div>
        <Link
          href="/wanted"
          className="shrink-0 font-semibold text-[#E85D2A] sm:hidden"
        >
          Cần mua →
        </Link>
        <span className="hidden shrink-0 text-xs text-[#71717A] sm:inline">
          Hà Nội · 6 quận nội thành
        </span>
      </div>

      {/* Thanh 16 danh mục minh họa 1 hàng cuộn ngang (icon trên, chữ 2 dòng dưới) */}
      <section aria-label="16 danh mục đồ cũ" className="relative flex items-center gap-1.5 border-b border-[#E7E5E4] pb-3">
        {canScrollLeft ? (
          <button
            type="button"
            onClick={() => scrollCategories(-1)}
            aria-label="Cuộn danh mục sang trái"
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B] shadow-xs transition hover:bg-[#F6F4EF] sm:inline-flex"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        ) : null}

        <div
          ref={catScrollerRef}
          onScroll={updateCategoryScrollButtons}
          className="no-scrollbar flex flex-1 items-start gap-1.5 overflow-x-auto py-1 sm:gap-2"
        >
          <button
            type="button"
            onClick={() => updateFilters({ category: "ALL", page: 1 })}
            aria-pressed={selectedCategory === "ALL"}
            title="Tất cả"
            className={`group flex w-[78px] shrink-0 flex-col items-center gap-1.5 rounded-lg px-1.5 py-2 text-center transition-colors duration-150 sm:w-[88px] ${
              selectedCategory === "ALL"
                ? "bg-[#FFEDE8]/70 font-semibold text-[#E85D2A]"
                : "text-[#18181B] hover:bg-[#F6F4EF]"
            }`}
          >
            <span
              className={`rounded-full transition-transform duration-150 ${
                selectedCategory === "ALL"
                  ? "ring-2 ring-[#E85D2A] ring-offset-1"
                  : "group-hover:scale-105"
              }`}
            >
              <CategoryIcon category="ALL" size={46} active={selectedCategory === "ALL"} />
            </span>
            <span className="line-clamp-2 w-full text-[12px] leading-[1.3]">Tất cả</span>
          </button>

          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => updateFilters({ category: cat as Category, page: 1 })}
                aria-pressed={active}
                title={cat}
                className={`group flex w-[78px] shrink-0 flex-col items-center gap-1.5 rounded-lg px-1.5 py-2 text-center transition-colors duration-150 sm:w-[88px] ${
                  active
                    ? "bg-[#FFEDE8]/70 font-semibold text-[#E85D2A]"
                    : "text-[#18181B] hover:bg-[#F6F4EF]"
                }`}
              >
                <span
                  className={`rounded-full transition-transform duration-150 ${
                    active ? "ring-2 ring-[#E85D2A] ring-offset-1" : "group-hover:scale-105"
                  }`}
                >
                  <CategoryIcon category={cat} size={46} active={active} />
                </span>
                <span className="line-clamp-2 w-full text-[12px] leading-[1.3]">{cat}</span>
              </button>
            );
          })}
        </div>

        {canScrollRight ? (
          <button
            type="button"
            onClick={() => scrollCategories(1)}
            aria-label="Cuộn danh mục sang phải"
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B] shadow-xs transition hover:bg-[#F6F4EF] sm:inline-flex"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : null}
      </section>

      {/* Hàng lọc phụ gọn */}
      <section aria-label="Bộ lọc nhanh" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Lọc theo tình trạng"
            value={selectedCondition}
            onChange={(e) =>
              updateFilters({
                condition: e.target.value as ItemCondition | "ALL",
                page: 1,
              })
            }
            className="h-9 rounded-lg border border-transparent bg-[#F6F4EF] px-3 text-[13px] font-medium text-[#18181B] outline-none transition focus:border-[#18181B] focus:bg-white"
          >
            <option value="ALL">Tình trạng: Tất cả</option>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo mức giá"
            value={priceRangeId}
            onChange={(e) =>
              updateFilters({
                price: e.target.value as PriceRangeId,
                page: 1,
              })
            }
            className="h-9 rounded-lg border border-transparent bg-[#F6F4EF] px-3 text-[13px] font-medium text-[#18181B] outline-none transition focus:border-[#18181B] focus:bg-white"
          >
            {PRICE_RANGES.map((range) => (
              <option key={range.id} value={range.id}>
                {range.label}
              </option>
            ))}
          </select>

          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-[#F6F4EF] px-3 text-[13px] font-medium text-[#18181B] select-none">
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) =>
                updateFilters({
                  onlyAvailable: e.target.checked,
                  page: 1,
                })
              }
              className="h-4 w-4 rounded border border-[#A1A1AA] accent-[#E85D2A]"
            />
            <span>Chỉ hiện món còn bán</span>
          </label>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="h-9 rounded-lg px-2.5 text-[13px] font-semibold text-[#E85D2A] hover:bg-[#FFEDE8]"
            >
              Xóa lọc
            </button>
          ) : null}
        </div>

        <p className="text-[13px] text-[#71717A] tabular-nums">
          {filtered.length} món
          {selectedDistrict !== "ALL" ? ` quanh ${selectedDistrict}` : " quanh 6 quận"}
        </p>
      </section>

      {/* Lưới sản phẩm 5 cột Desktop / 3 cột Tablet / 2 cột Mobile — Không viền, không bóng đổ */}
      {pageItems.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-6 py-12 text-center">
          <img
            src="/brand/empty-order.png"
            alt=""
            width={160}
            height={140}
            className="mb-4 h-28 w-auto object-contain"
          />
          <h2 className="text-base font-semibold text-[#18181B]">
            {listings.length === 0
              ? "Chưa có món đồ nào được đăng quanh khu bạn"
              : "Chưa có món nào khớp bộ lọc"}
          </h2>
          <p className="mt-1 max-w-md text-sm text-[#71717A]">
            {listings.length === 0
              ? "Hãy là người đầu tiên dọn tủ và đăng món đồ cũ còn dùng tốt lên Sạp đồ Si nhé."
              : "Thử xóa bớt bộ lọc hoặc chuyển sang xem cả 6 quận nội thành Hà Nội."}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2.5">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-sm font-semibold text-[#18181B] hover:bg-[#E7E5E4]/50"
              >
                Xem tất cả món
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => openCreateListing()}
              className="rounded-lg bg-[#E85D2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#CF4B19]"
            >
              + Đăng món ngay
            </button>
          </div>
        </div>
      ) : (
        <section
          aria-label="Danh sách món đồ quanh bạn"
          className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5"
        >
          {pageItems.map((item, idx) => {
            const isSaved = savedIds.includes(item.id);
            const isOwn = currentUser?.id === item.sellerId;
            const photos = resolveListingImages(item);
            const locationLabel = item.meetupSpot
              ? `${item.meetupSpot} · ${item.district}`
              : item.district;

            return (
              <article key={item.id} className="group flex flex-col">
                <div className="relative mb-2.5 aspect-square w-full overflow-hidden rounded-lg bg-[#F6F4EF]">
                  <Link
                    href={`/items/${item.id}`}
                    aria-label={`Xem chi tiết ${item.title}`}
                    className="block h-full w-full"
                  >
                    <ListingPhoto
                      listingId={item.id}
                      imageUrl={item.imageUrl}
                      imageUrls={item.imageUrls}
                      title={item.title}
                      category={item.category}
                      priority={idx < 5 && safePage === 1}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  </Link>

                  {item.status !== "available" ? (
                    <span className="pointer-events-none absolute top-2 left-2 rounded-md bg-[#18181B]/90 px-2 py-0.5 text-[11px] font-semibold text-white">
                      {item.status === "reserved"
                        ? "Đang giữ đơn"
                        : item.status === "sold"
                          ? "Đã bán"
                          : "Tạm ngừng"}
                    </span>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => toggleSave(item.id)}
                    aria-label={isSaved ? `Bỏ lưu ${item.title}` : `Lưu ${item.title}`}
                    className="absolute top-2.5 right-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#FFFFFF]/95 text-[#18181B] transition-colors duration-150 hover:bg-[#F6F4EF]"
                  >
                    <Heart
                      strokeWidth={1.75}
                      className={`h-4 w-4 ${
                        isSaved ? "fill-[#E85D2A] text-[#E85D2A]" : "text-[#18181B]"
                      }`}
                    />
                  </button>

                  {photos.length > 1 ? (
                    <span className="pointer-events-none absolute right-2 bottom-2 rounded-md bg-[#18181B]/75 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums">
                      {photos.length} ảnh
                    </span>
                  ) : null}
                </div>

                <Link href={`/items/${item.id}`} className="block space-y-0.5">
                  <p className="font-price text-[18px] leading-6 font-bold tracking-[-0.25px] text-[#18181B]">
                    {formatVND(item.price)}
                  </p>
                  <h2 className="truncate text-[14px] leading-[21px] font-normal text-[#18181B] group-hover:text-[#E85D2A]">
                    {item.title}
                  </h2>
                  <p className="truncate text-[13px] leading-[18px] text-[#71717A]">
                    {locationLabel} · {formatRelativeTimeVN(item.createdAt)}
                    {isOwn ? " · Bạn đăng" : ""}
                  </p>
                </Link>
              </article>
            );
          })}
        </section>
      )}

      {totalPages > 1 ? (
        <nav
          aria-label="Phân trang danh sách món"
          className="flex items-center justify-center gap-2 pt-3"
        >
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => updateFilters({ page: Math.max(1, safePage - 1) })}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF] disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            Trước
          </button>
          <span className="px-3 text-xs font-medium text-[#71717A] tabular-nums">
            Trang {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => updateFilters({ page: Math.min(totalPages, safePage + 1) })}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF] disabled:opacity-40"
          >
            Sau
            <ChevronRight className="h-4 w-4" />
          </button>
        </nav>
      ) : null}
    </div>
  );
}
