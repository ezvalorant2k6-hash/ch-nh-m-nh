import type { Category, District, ItemCondition, Listing, OrderProductSnapshot } from "@/types/secondhand";

export const DISTRICTS: readonly District[] = [
  "Ba Đình",
  "Đống Đa",
  "Cầu Giấy",
  "Tây Hồ",
  "Thanh Xuân",
  "Hai Bà Trưng",
] as const;

export const CATEGORIES: readonly Category[] = [
  "Thời trang & phụ kiện",
  "Điện thoại & phụ kiện",
  "Máy tính & thiết bị văn phòng",
  "Điện tử, âm thanh & máy ảnh",
  "Đồ gia dụng",
  "Nhà bếp",
  "Nội thất",
  "Trang trí & đồ dùng nhà cửa",
  "Sách & học tập",
  "Đồ cho bé",
  "Đồ chơi & sưu tầm",
  "Thể thao & dã ngoại",
  "Nhạc cụ & sở thích",
  "Dụng cụ & làm vườn",
  "Đồ dùng thú cưng",
  "Khác",
] as const;

export const CONDITIONS: readonly ItemCondition[] = ["Còn mới", "Đã sử dụng"] as const;

export const QUICK_SEARCH_KEYWORDS = [
  "đèn bàn",
  "kệ sách",
  "nồi cơm",
  "đồ mẹ & bé",
  "bàn làm việc",
] as const;

export const QUICK_CHAT_QUESTIONS = [
  "Còn hàng không bạn?",
  "Có vết xước/lỗi gì không?",
  "Tối nay qua sảnh xem được không?",
] as const;

// 0đ giai đoạn Beta (đổi lại 0.03 khi bật phí sàn 3%)
export const PLATFORM_FEE_RATE = 0;
export const CANCEL_WINDOW_HOURS = 6;
export const OFFER_EXPIRY_HOURS = 24;
export const OFFER_TOPUP_GRACE_HOURS = 1;
export const RECONCILIATION_HOURS = 48;
export const ITEMS_PER_PAGE = 20;

export function isSandboxModeEnabled(): boolean {
  return process.env.NEXT_PUBLIC_SANDBOX_MODE === "true";
}

export const SEED_SAMPLE_IMAGES: Record<string, string> = {
  lst_seed_1:
    "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=640&h=640&q=80",
  lst_seed_2:
    "https://images.unsplash.com/photo-1503602642458-232111445657?auto=format&fit=crop&w=640&h=640&q=80",
  lst_seed_3:
    "https://images.unsplash.com/photo-1594620302200-9a762244a156?auto=format&fit=crop&w=640&h=640&q=80",
  lst_seed_4:
    "https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=640&h=640&q=80",
  lst_seed_5:
    "https://images.unsplash.com/photo-1584990347449-a2d4c2c044c9?auto=format&fit=crop&w=640&h=640&q=80",
  lst_seed_6:
    "https://images.unsplash.com/photo-1518455027359-f3f8164ba6bd?auto=format&fit=crop&w=640&h=640&q=80",
  lst_seed_7:
    "https://images.unsplash.com/photo-1544816155-12df9643f363?auto=format&fit=crop&w=640&h=640&q=80",
  lst_seed_8:
    "https://images.unsplash.com/photo-1570222094114-d054a817e56b?auto=format&fit=crop&w=640&h=640&q=80",
  lst_seed_9:
    "https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=640&h=640&q=80",
  lst_seed_10:
    "https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=640&h=640&q=80",
  lst_seed_11:
    "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=640&h=640&q=80",
  lst_seed_12:
    "https://images.unsplash.com/photo-1601925260368-ae2f83cf8b7f?auto=format&fit=crop&w=640&h=640&q=80",
};

export function resolveListingImages(
  listing: Pick<Listing, "id" | "imageUrl"> & { imageUrls?: string[] }
): string[] {
  const fromArray = Array.isArray(listing.imageUrls)
    ? listing.imageUrls.map((u) => (typeof u === "string" ? u.trim() : "")).filter(Boolean)
    : [];
  const primary = listing.imageUrl?.trim();
  const merged = primary && !fromArray.includes(primary) ? [primary, ...fromArray] : fromArray;
  if (merged.length > 0) return merged.slice(0, 5);
  const seed = SEED_SAMPLE_IMAGES[listing.id];
  return seed ? [seed] : [];
}

export function resolveListingImageUrl(
  listing: Pick<Listing, "id" | "imageUrl"> & { imageUrls?: string[] }
): string {
  return resolveListingImages(listing)[0] ?? "";
}

export function computePlatformFee(amount: number): number {
  return Math.round(amount * PLATFORM_FEE_RATE);
}

export function computeSellerNet(amount: number): number {
  return amount - computePlatformFee(amount);
}

export function normalizeDistrict(value: unknown): District {
  const s = typeof value === "string" ? value.trim().normalize("NFC") : "";
  return (DISTRICTS as readonly string[]).includes(s) ? (s as District) : "Cầu Giấy";
}

export function normalizeCategory(value: unknown): Category {
  const s = typeof value === "string" ? value.trim().normalize("NFC") : "";
  return (CATEGORIES as readonly string[]).includes(s) ? (s as Category) : "Khác";
}

export function normalizeCondition(value: unknown): ItemCondition {
  const s = typeof value === "string" ? value.trim().normalize("NFC") : "";
  return s === "Còn mới" ? "Còn mới" : "Đã sử dụng";
}

/**
 * Loại bỏ mọi data:image base64 khi lưu snapshot vào offer/order để tiết kiệm dung lượng DB.
 */
export function toCleanSnapshot(item: Listing): OrderProductSnapshot {
  const primary = resolveListingImages(item)[0] ?? "";
  const safeImageUrl =
    typeof primary === "string" && !primary.startsWith("data:image/") ? primary : "";
  return {
    id: item.id,
    title: item.title,
    price: item.price,
    category: item.category,
    condition: item.condition,
    district: item.district,
    imageUrl: safeImageUrl,
  };
}

export function generateOrderCode(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `SDS-${hh}${mm}-${rand}`;
}
