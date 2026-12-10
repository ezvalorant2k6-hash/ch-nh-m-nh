import type { ShippingQuote } from "@/types/secondhand";

export interface WarehouseFixture {
  id: string;
  name: string;
  address: string;
}

export interface DemoAddressFixture {
  id: string;
  label: string;
  address: string;
}

export const WAREHOUSES: readonly WarehouseFixture[] = [
  {
    id: "warehouse-kimvan",
    name: "Kho mẫu Kim Văn Kim Lũ",
    address: "Vinaconex 2, Kim Văn Kim Lũ (điểm kho mẫu)",
  },
  {
    id: "warehouse-thanhxuan",
    name: "Kho mẫu Thanh Xuân",
    address: "Thanh Xuân Complex, số 6 Lê Văn Thiêm (điểm kho mẫu)",
  },
] as const;

export const DEMO_ADDRESSES: readonly DemoAddressFixture[] = [
  {
    id: "sender-demo",
    label: "Điểm gửi mẫu A",
    address: "Điểm gửi mẫu A, Hà Nội (địa chỉ hư cấu)",
  },
  {
    id: "recipient-demo",
    label: "Điểm nhận mẫu B",
    address: "Điểm nhận mẫu B, Hà Nội (địa chỉ hư cấu)",
  },
] as const;

const RATE_PER_KM = 6000;

const ROUTES_KM: Record<string, number> = {
  "recipient-demo|sender-demo": 7,
  "sender-demo|warehouse-kimvan": 3,
  "recipient-demo|warehouse-kimvan": 5,
  "sender-demo|warehouse-thanhxuan": 4,
  "recipient-demo|warehouse-thanhxuan": 2,
  "warehouse-kimvan|warehouse-thanhxuan": 3,
};

function findFixtureId(address: string): string | undefined {
  const clean = address.trim();
  const inWarehouses = WAREHOUSES.find((w) => w.address === clean || w.id === clean);
  if (inWarehouses) return inWarehouses.id;
  const inDemo = DEMO_ADDRESSES.find((d) => d.address === clean || d.id === clean);
  return inDemo?.id;
}

function legKm(from: string, to: string): number | null {
  const a = findFixtureId(from);
  const b = findFixtureId(to);
  if (!a || !b) return null;
  if (a === b) return 0;
  const key = [a, b].sort().join("|");
  return ROUTES_KM[key] ?? null;
}

/**
 * Ước tính cước mô phỏng 6.000đ/km cho CHẶNG CÓ HÀNG (không tính chặng xe chạy rỗng).
 * Địa chỉ thật ngoài bảng mẫu sẽ trả quote = null và link Google Maps để tự tham khảo.
 */
export function estimateShipping(params: {
  senderAddress: string;
  recipientAddress: string;
  packing?: boolean;
  warehouseId?: string | null;
  warehouseMode?: "pickup" | "selfdrop" | null;
}): ShippingQuote {
  const senderAddress = params.senderAddress?.trim() ?? "";
  const recipientAddress = params.recipientAddress?.trim() ?? "";
  const packing = Boolean(params.packing);

  if (!senderAddress || !recipientAddress) {
    throw new Error("Cần nhập cả địa chỉ gửi và địa chỉ nhận.");
  }

  let pairs: Array<[string, string]>;
  if (packing) {
    const warehouse = WAREHOUSES.find((w) => w.id === params.warehouseId);
    if (!warehouse || (params.warehouseMode !== "pickup" && params.warehouseMode !== "selfdrop")) {
      throw new Error("Cần chọn kho mẫu và cách đưa hàng tới kho khi có đóng gói.");
    }
    pairs =
      params.warehouseMode === "pickup"
        ? [
            [senderAddress, warehouse.address],
            [warehouse.address, recipientAddress],
          ]
        : [[warehouse.address, recipientAddress]];
  } else {
    pairs = [[senderAddress, recipientAddress]];
  }

  const loadedLegs = pairs.map(([from, to]) => ({
    from,
    to,
    km: legKm(from, to),
  }));

  const measured = loadedLegs.every((leg) => leg.km !== null);
  const totalKm = measured
    ? loadedLegs.reduce((sum, leg) => sum + (leg.km ?? 0), 0)
    : null;

  const stops = [loadedLegs[0].from, ...loadedLegs.map((leg) => leg.to)];
  const query = new URLSearchParams({
    api: "1",
    origin: stops[0],
    destination: stops[stops.length - 1],
    travelmode: "driving",
  });
  if (stops.length > 2) {
    query.set("waypoints", stops.slice(1, -1).join("|"));
  }

  return {
    status: measured ? "demo_estimate" : "pending_measurement",
    quote: measured && totalKm !== null ? totalKm * RATE_PER_KM : null,
    ratePerKm: RATE_PER_KM,
    loadedLegs,
    totalKm,
    isDemo: true,
    label: measured
      ? "Minh họa tuyến mẫu · 6.000đ/km chặng có hàng · chưa phải báo giá thật"
      : "Địa chỉ ngoài bảng mẫu · chưa đo km · mở Google Maps để tham khảo",
    mapsUrl: `https://www.google.com/maps/dir/?${query.toString()}`,
  };
}
