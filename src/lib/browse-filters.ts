import { CATEGORIES, CONDITIONS, DISTRICTS } from "@/lib/catalog";
import type { Category, District, ItemCondition } from "@/types/secondhand";

export const PRICE_RANGES = [
  { id: "ALL", label: "Mức giá: Mọi mức", min: null, max: null },
  { id: "UNDER_150", label: "Dưới 150.000đ", min: null, max: 150_000 },
  { id: "150_400", label: "150.000đ – 400.000đ", min: 150_000, max: 400_000 },
  { id: "OVER_400", label: "Trên 400.000đ", min: 400_000, max: null },
] as const;

export type PriceRangeId = (typeof PRICE_RANGES)[number]["id"];

export interface BrowseFilters {
  q: string;
  district: District | "ALL";
  category: Category | "ALL";
  condition: ItemCondition | "ALL";
  price: PriceRangeId;
  onlyAvailable: boolean;
  page: number;
}

export const DEFAULT_BROWSE_FILTERS: BrowseFilters = {
  q: "",
  district: "ALL",
  category: "ALL",
  condition: "ALL",
  price: "ALL",
  onlyAvailable: true,
  page: 1,
};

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

function parsePriceParam(value: string | null | undefined): PriceRangeId {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return PRICE_RANGES.some((r) => r.id === trimmed) ? (trimmed as PriceRangeId) : "ALL";
}

export function parseBrowseFilters(
  params: URLSearchParams | { get(key: string): string | null }
): BrowseFilters {
  const q = params.get("q") ?? "";
  const district = parseDistrictParam(params.get("district"));
  const category = parseCategoryParam(params.get("category"));
  const condition = parseConditionParam(params.get("condition"));
  const price = parsePriceParam(params.get("price"));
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
    price,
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
  if (merged.price !== "ALL") {
    params.set("price", merged.price);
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
