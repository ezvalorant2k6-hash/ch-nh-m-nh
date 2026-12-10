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

export const PLATFORM_FEE_RATE = 0.03;
export const CANCEL_WINDOW_HOURS = 6;
export const OFFER_EXPIRY_HOURS = 24;
export const ITEMS_PER_PAGE = 12;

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
  const safeImageUrl =
    typeof item.imageUrl === "string" && !item.imageUrl.startsWith("data:image/")
      ? item.imageUrl
      : "";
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
  return `CNM-${hh}${mm}-${rand}`;
}
