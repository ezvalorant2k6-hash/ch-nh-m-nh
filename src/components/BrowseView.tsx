"use client";

import { useMemo, useState } from "react";
import { Bookmark, ChevronLeft, ChevronRight, MapPin, Plus, Search } from "lucide-react";
import { CATEGORIES, CONDITIONS, DISTRICTS, ITEMS_PER_PAGE } from "@/lib/catalog";
import { formatVND } from "@/lib/format";
import { CategoryIcon } from "@/components/CategoryIcon";
import type { Category, District, ItemCondition, Listing, Profile } from "@/types/secondhand";

interface BrowseViewProps {
  listings: Listing[];
  savedIds: string[];
  currentUser: Profile | null;
  onOpenListing: (listing: Listing) => void;
  onOpenCreateListing: () => void;
  onToggleSave: (listingId: string) => Promise<void>;
  onGoWanted: () => void;
}

export function BrowseView({
  listings,
  savedIds,
  currentUser,
  onOpenListing,
  onOpenCreateListing,
  onToggleSave,
  onGoWanted,
}: BrowseViewProps) {
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<Category | "ALL">("ALL");
  const [selectedDistrict, setSelectedDistrict] = useState<District | "ALL">("ALL");
  const [selectedCondition, setSelectedCondition] = useState<ItemCondition | "ALL">("ALL");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [page, setPage] = useState(1);

  const featured = useMemo(() => {
    return listings.filter((l) => l.status === "available").slice(0, 4);
  }, [listings]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const min = minPrice.trim() ? Number(minPrice) : null;
    const max = maxPrice.trim() ? Number(maxPrice) : null;

    return listings.filter((item) => {
      if (onlyAvailable && item.status !== "available") return false;
      if (selectedCategory !== "ALL" && item.category !== selectedCategory) return false;
      if (selectedDistrict !== "ALL" && item.district !== selectedDistrict) return false;
      if (selectedCondition !== "ALL" && item.condition !== selectedCondition) return false;
      if (min !== null && Number.isFinite(min) && item.price < min) return false;
      if (max !== null && Number.isFinite(max) && item.price > max) return false;
      if (q) {
        const hay = `${item.title} ${item.description} ${item.category} ${item.district} ${item.sellerName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    listings,
    onlyAvailable,
    selectedCategory,
    selectedDistrict,
    selectedCondition,
    minPrice,
    maxPrice,
    query,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  function resetFilters() {
    setQuery("");
    setSelectedCategory("ALL");
    setSelectedDistrict("ALL");
    setSelectedCondition("ALL");
    setMinPrice("");
    setMaxPrice("");
    setOnlyAvailable(true);
    setPage(1);
  }

  return (
    <div className="space-y-6">
      {/* Banner giới thiệu chợ nhà ấm áp & minh bạch */}
      <section className="rounded-3xl border border-[#E6DCCB] bg-gradient-to-br from-[#FFFDF9] via-[#FAF3E6] to-[#EFF5EE] p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F2EA] px-3 py-1 text-xs font-semibold text-[#2E6F40]">
              Hà Nội 6 quận nội thành · Sàn 2nd hand hàng xóm
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#2C241E] sm:text-3xl">
              Đồ cũ chuyền tay, giá rõ ràng ngay từ đầu
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-[#5E5248]">
              Tiền hàng giữ trong ví trung gian đến khi người mua bấm xác nhận đã nhận và kiểm tra
              món. Cước giao tính riêng, không ép bán nhanh.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={onOpenCreateListing}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#2E6F40] px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-[#245832]"
            >
              <Plus className="h-4 w-4" />
              Đăng bán món cũ
            </button>
            <button
              type="button"
              onClick={onGoWanted}
              className="inline-flex items-center gap-2 rounded-2xl border border-[#D8CBB8] bg-white px-4 py-3 text-sm font-semibold text-[#2C241E] transition hover:bg-[#F5EFE6]"
            >
              Xem Bảng cần mua
            </button>
          </div>
        </div>
      </section>

      {/* Dải 16 danh mục kèm SVG minh họa */}
      <section aria-label="16 danh mục đồ cũ">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-base font-bold text-[#2C241E]">16 nhóm đồ quen thuộc</h2>
          {selectedCategory !== "ALL" ? (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory("ALL");
                setPage(1);
              }}
              className="text-xs font-semibold text-[#2E6F40] underline"
            >
              Xem tất cả danh mục
            </button>
          ) : null}
        </div>
        <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-2">
          <button
            type="button"
            onClick={() => {
              setSelectedCategory("ALL");
              setPage(1);
            }}
            className={`flex shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold transition ${
              selectedCategory === "ALL"
                ? "border-[#2E6F40] bg-[#E8F2EA] text-[#2E6F40]"
                : "border-[#E6DCCB] bg-white text-[#5E5248] hover:bg-[#FAF6EF]"
            }`}
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FAF6EF] text-sm font-bold text-[#2E6F40]">
              Tất cả
            </span>
            <span>Mọi nhóm</span>
          </button>

          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  setPage(1);
                }}
                className={`flex w-28 shrink-0 flex-col items-center gap-1.5 rounded-2xl border px-2 py-2.5 text-center text-xs font-semibold transition ${
                  active
                    ? "border-[#2E6F40] bg-[#E8F2EA] text-[#2E6F40]"
                    : "border-[#E6DCCB] bg-white text-[#4A4038] hover:bg-[#FAF6EF]"
                }`}
              >
                <CategoryIcon category={cat} size={44} />
                <span className="line-clamp-2 leading-tight">{cat}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Món nổi bật phía trên */}
      {selectedCategory === "ALL" && !query && selectedDistrict === "ALL" && featured.length > 0 ? (
        <section aria-label="Món mới đang mở bán">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-base font-bold text-[#2C241E]">Món mới lên kệ quanh bạn</h2>
            <span className="text-xs text-[#6E6257]">Chọn món để nhắn trả giá hoặc mua gộp</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {featured.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenListing(item)}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#E6DCCB] bg-white text-left transition hover:border-[#2E6F40] hover:shadow-sm"
              >
                <div className="flex aspect-[4/3] w-full items-center justify-center bg-[#FAF6EF] p-2">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="h-full w-full rounded-xl object-cover"
                    />
                  ) : (
                    <CategoryIcon category={item.category} size={64} />
                  )}
                </div>
                <div className="p-3">
                  <div className="line-clamp-1 text-sm font-semibold text-[#2C241E] group-hover:text-[#2E6F40]">
                    {item.title}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-1">
                    <span className="text-sm font-bold text-[#B45309] tabular-nums">
                      {formatVND(item.price)}
                    </span>
                    <span className="text-[11px] text-[#6E6257]">{item.district}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Bộ lọc tìm kiếm (<search> semantic HTML) */}
      <search className="rounded-2xl border border-[#E6DCCB] bg-white p-4 shadow-2xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label htmlFor="browse-search" className="mb-1 block text-xs font-semibold text-[#5E5248]">
              Tìm theo tên món, mô tả, người bán
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8C7E70]" />
              <input
                id="browse-search"
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Đèn bàn, kệ sách, nồi inox..."
                className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] py-2 pr-3 pl-9 text-sm outline-none focus:border-[#2E6F40] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="browse-district" className="mb-1 block text-xs font-semibold text-[#5E5248]">
              Quận Hà Nội
            </label>
            <select
              id="browse-district"
              value={selectedDistrict}
              onChange={(e) => {
                setSelectedDistrict(e.target.value as District | "ALL");
                setPage(1);
              }}
              className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3 py-2 text-sm outline-none focus:border-[#2E6F40]"
            >
              <option value="ALL">Cả 6 quận</option>
              {DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="browse-condition" className="mb-1 block text-xs font-semibold text-[#5E5248]">
              Tình trạng
            </label>
            <select
              id="browse-condition"
              value={selectedCondition}
              onChange={(e) => {
                setSelectedCondition(e.target.value as ItemCondition | "ALL");
                setPage(1);
              }}
              className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3 py-2 text-sm outline-none focus:border-[#2E6F40]"
            >
              <option value="ALL">Mọi tình trạng</option>
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="browse-min" className="mb-1 block text-xs font-semibold text-[#5E5248]">
              Giá từ (đ)
            </label>
            <input
              id="browse-min"
              type="number"
              min={0}
              step={10000}
              value={minPrice}
              onChange={(e) => {
                setMinPrice(e.target.value);
                setPage(1);
              }}
              placeholder="0"
              className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3 py-2 text-sm tabular-nums outline-none focus:border-[#2E6F40]"
            />
          </div>

          <div>
            <label htmlFor="browse-max" className="mb-1 block text-xs font-semibold text-[#5E5248]">
              Giá đến (đ)
            </label>
            <input
              id="browse-max"
              type="number"
              min={0}
              step={10000}
              value={maxPrice}
              onChange={(e) => {
                setMaxPrice(e.target.value);
                setPage(1);
              }}
              placeholder="Không giới hạn"
              className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3 py-2 text-sm tabular-nums outline-none focus:border-[#2E6F40]"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE7DA] pt-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#4A4038]">
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => {
                setOnlyAvailable(e.target.checked);
                setPage(1);
              }}
              className="h-4 w-4 accent-[#2E6F40]"
            />
            Chỉ hiện món còn bán
          </label>

          <div className="flex items-center gap-3 text-xs text-[#6E6257]">
            <span>Tìm thấy {filtered.length} món</span>
            <button
              type="button"
              onClick={resetFilters}
              className="font-semibold text-[#2E6F40] hover:underline"
            >
              Xóa bộ lọc
            </button>
          </div>
        </div>
      </search>

      {/* Lưới sản phẩm + phân trang 12 món/trang */}
      {pageItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#D8CBB8] bg-white px-6 py-12 text-center">
          <p className="text-base font-bold text-[#2C241E]">Chưa có món nào khớp bộ lọc</p>
          <p className="mt-1 text-sm text-[#6E6257]">
            Thử mở rộng mức giá hoặc chuyển sang xem các quận khác quanh Hà Nội nhé.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pageItems.map((item) => {
            const isSaved = savedIds.includes(item.id);
            const isOwn = currentUser?.id === item.sellerId;
            return (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-3xl border border-[#E6DCCB] bg-white shadow-2xs transition hover:border-[#2E6F40]"
              >
                <button
                  type="button"
                  onClick={() => onOpenListing(item)}
                  className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-[#FAF6EF]"
                >
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <CategoryIcon category={item.category} size={92} />
                  )}
                  <span className="absolute top-3 left-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#2C241E] shadow-xs">
                    {item.condition}
                  </span>
                  {item.status !== "available" ? (
                    <span className="absolute top-3 right-3 rounded-full bg-[#2C241E]/85 px-2.5 py-1 text-[11px] font-semibold text-white">
                      {item.status === "reserved"
                        ? "Đang giữ đơn"
                        : item.status === "sold"
                          ? "Đã bán"
                          : "Tạm ngừng"}
                    </span>
                  ) : null}
                </button>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenListing(item)}
                        className="text-left text-base font-bold text-[#2C241E] hover:text-[#2E6F40]"
                      >
                        {item.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleSave(item.id)}
                        aria-label={isSaved ? "Bỏ lưu món" : "Lưu món"}
                        className={`rounded-full p-1.5 transition ${
                          isSaved
                            ? "bg-[#E8F2EA] text-[#2E6F40]"
                            : "text-[#8C7E70] hover:bg-[#FAF6EF]"
                        }`}
                      >
                        <Bookmark className={`h-4 w-4 ${isSaved ? "fill-current" : ""}`} />
                      </button>
                    </div>

                    <p className="mt-1 text-lg font-bold text-[#B45309] tabular-nums">
                      {formatVND(item.price)}
                    </p>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#5E5248]">
                      {item.description}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#EFE7DA] pt-3 text-xs text-[#6E6257]">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <MapPin className="h-3.5 w-3.5 text-[#2E6F40]" />
                      {item.district}
                    </span>
                    <span>
                      {isOwn ? "Món của bạn" : item.sellerName}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 ? (
        <nav
          aria-label="Phân trang danh sách món"
          className="flex items-center justify-center gap-2 pt-2"
        >
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-[#DFD4C2] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            Trước
          </button>
          <span className="px-3 text-xs font-semibold text-[#5E5248] tabular-nums">
            Trang {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-[#DFD4C2] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-40"
          >
            Sau
            <ChevronRight className="h-4 w-4" />
          </button>
        </nav>
      ) : null}
    </div>
  );
}
