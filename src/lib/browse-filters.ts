import { CATEGORIES, CONDITIONS, DISTRICTS } from "@/lib/catalog";
import type { Category, District, ItemCondition } from "@/types/secondhand";

export interface BrowseFilters {
  q: string;
  district: District | "ALL";
  category: Category | "ALL";
  condition: ItemCondition | "ALL";
  minPrice: number | null;
  maxPrice: number | null;
  onlyAvailable: boolean;
  page: number;
}

export const DEFAULT_BROWSE_FILTERS: BrowseFilters = {
  q: "",
  district: "ALL",
  category: "ALL",
  condition: "ALL",
  minPrice: null,
  maxPrice: null,
  onlyAvailable: true,
  page: 1,
};

const LEGACY_PRICE_MAP: Record<string, { minPrice: number | null; maxPrice: number | null }> = {
  UNDER_150: { minPrice: null, maxPrice: 150_000 },
  "150_400": { minPrice: 150_000, maxPrice: 400_000 },
  OVER_400: { minPrice: 400_000, maxPrice: null },
};

export function formatCompactPriceVN(amount: number): string {
  if (amount >= 1_000_000) {
    const millions = Math.round((amount / 1_000_000) * 10) / 10;
    const text = Number.isInteger(millions)
      ? String(millions)
      : String(millions).replace(".", ",");
    return `${text}tr`;
  }
  if (amount >= 1_000) {
    const thousands = Math.round((amount / 1_000) * 10) / 10;
    const text = Number.isInteger(thousands)
      ? String(thousands)
      : String(thousands).replace(".", ",");
    return `${text}k`;
  }
  return `${amount}đ`;
}

export function parseDistrictParam(value: string | null | undefined): District | "ALL" {
  const normalized = typeof value === "string" ? value.trim().normalize("NFC") : "";
  return (DISTRICTS as readonly string[]).includes(normalized)
    ? (normalized as District)
    : "ALL";
}

function parseCategoryParam(value: string | null | undefined): Category | "ALL" {
  const normalized = typeof value === "string" ? value.trim().normalize("NFC") : "";
  return (CATEGORIES as readonly string[]).includes(normalized)
    ? (normalized as Category)
    : "ALL";
}

function parseConditionParam(value: string | null | undefined): ItemCondition | "ALL" {
  const normalized = typeof value === "string" ? value.trim().normalize("NFC") : "";
  return (CONDITIONS as readonly string[]).includes(normalized)
    ? (normalized as ItemCondition)
    : "ALL";
}

function parsePriceBound(value: string | null | undefined): number | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
}

function normalizePriceRange(
  rawMin: number | null,
  rawMax: number | null
): { minPrice: number | null; maxPrice: number | null } {
  let minPrice = rawMin !== null && Number.isFinite(rawMin) && rawMin > 0 ? Math.floor(rawMin) : null;
  let maxPrice = rawMax !== null && Number.isFinite(rawMax) && rawMax >= 0 ? Math.floor(rawMax) : null;

  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    [minPrice, maxPrice] = [maxPrice, minPrice];
    if (minPrice <= 0) minPrice = null;
  }
  return { minPrice, maxPrice };
}

export function parseBrowseFilters(
  params: URLSearchParams | { get(key: string): string | null }
): BrowseFilters {
  const q = params.get("q") ?? "";
  const district = parseDistrictParam(params.get("district"));
  const category = parseCategoryParam(params.get("category"));
  const condition = parseConditionParam(params.get("condition"));

  const rawMin = parsePriceBound(params.get("minPrice"));
  const rawMax = parsePriceBound(params.get("maxPrice"));
  let priceRange = normalizePriceRange(rawMin, rawMax);

  if (rawMin === null && rawMax === null) {
    const legacy = LEGACY_PRICE_MAP[(params.get("price") ?? "").trim()];
    if (legacy) {
      priceRange = legacy;
    }
  }

  const availableRaw = params.get("available");
  const onlyAvailable = availableRaw !== "0" && availableRaw !== "false";

  const pageRaw = params.get("page");
  const parsedPage = pageRaw ? Number.parseInt(pageRaw, 10) : 1;
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  return {
    q,
    district,
    category,
    condition,
    minPrice: priceRange.minPrice,
    maxPrice: priceRange.maxPrice,
    onlyAvailable,
    page,
  };
}

export function buildBrowseUrl(filters: Partial<BrowseFilters>): string {
  const merged: BrowseFilters = {
    ...DEFAULT_BROWSE_FILTERS,
    ...filters,
  };
  const params = new URLSearchParams();

  const trimmedQ = merged.q.trim();
  if (trimmedQ) {
    params.set("q", trimmedQ);
  }
  if (merged.district !== "ALL") {
    params.set("district", merged.district);
  }
  if (merged.category !== "ALL") {
    params.set("category", merged.category);
  }
  if (merged.condition !== "ALL") {
    params.set("condition", merged.condition);
  }

  const { minPrice, maxPrice } = normalizePriceRange(merged.minPrice, merged.maxPrice);
  if (minPrice !== null) {
    params.set("minPrice", String(minPrice));
  }
  if (maxPrice !== null) {
    params.set("maxPrice", String(maxPrice));
  }

  if (!merged.onlyAvailable) {
    params.set("available", "0");
  }
  if (Number.isFinite(merged.page) && merged.page > 1) {
    params.set("page", String(Math.floor(merged.page)));
  }

  const query = params.toString();
  return query ? `/?${query}` : "/";
}
