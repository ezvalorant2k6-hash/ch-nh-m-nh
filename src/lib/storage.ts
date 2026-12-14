import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import fs from "fs/promises";
import path from "path";
import type {
  Category,
  ChatMessage,
  District,
  LedgerEntry,
  Listing,
  Offer,
  Order,
  Profile,
  Report,
  Review,
  ServiceRequest,
  ShopSettings,
  Wallet,
  WalletTopup,
  WantedPost,
} from "@/types/secondhand";

export interface SavedListingRow {
  profileId: string;
  listingId: string;
  createdAt: string;
  deletedAt: string | null;
}

export interface AppDatabaseState {
  settings: ShopSettings;
  profiles: Profile[];
  wallets: Wallet[];
  walletTopups: WalletTopup[];
  listings: Listing[];
  savedListings: SavedListingRow[];
  wantedPosts: WantedPost[];
  messages: ChatMessage[];
  offers: Offer[];
  orders: Order[];
  serviceRequests: ServiceRequest[];
  reviews: Review[];
  reports: Report[];
  ledger: LedgerEntry[];
}

export type PublicUploadFolder = "listings" | "wanted" | "chat" | "handover" | "qr" | "services";

const LOCAL_DATA_DIR = path.join(process.cwd(), ".local-data");
const LOCAL_STATE_FILE = path.join(LOCAL_DATA_DIR, "secondhand.json");
const LOCAL_UPLOADS_DIR = path.join(LOCAL_DATA_DIR, "uploads");
const PUBLIC_BUCKET = "shop-assets";
const PRIVATE_BUCKET = "payment-proofs";

let localLock: Promise<unknown> = Promise.resolve();

export function getStorageMode(): "supabase" | "local" {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && key ? "supabase" : "local";
}

function getSupabaseAdmin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function createDefaultWallet(profileId: string, initialAvailable: number, nowIso: string): Wallet {
  return {
    profileId,
    available: initialAvailable,
    heldOffers: 0,
    heldOrders: 0,
    sellerEarnings: 0,
    sellerEarningsVirtual: 0,
    platformFees: 0,
    shippingPaid: 0,
    refundPending: 0,
    refundPaid: 0,
    updatedAt: nowIso,
  };
}

export function createSeedState(nowMs = Date.now()): AppDatabaseState {
  const nowIso = new Date(nowMs).toISOString();

  return {
    settings: {
      id: "default",
      shopName: "Sạp đồ Si",
      announcement:
        "Giao dịch quanh khu · Chỉ giữ tiền khi người bán nhận đề nghị · Phí bảo vệ 0đ (Beta)",
      bankName: "Vietcombank (Tài khoản nhận nạp ví mẫu)",
      bankAccountNumber: "0011001234567",
      bankAccountName: "SAP DO SI HA NOI",
      qrImageUrl: "",
      updatedAt: nowIso,
    },
    profiles: [],
    wallets: [],
    walletTopups: [],
    listings: [],
    savedListings: [],
    wantedPosts: [],
    messages: [],
    offers: [],
    orders: [],
    serviceRequests: [],
    reviews: [],
    reports: [],
    ledger: [],
  };
}

async function ensureLocalDirs() {
  await fs.mkdir(LOCAL_DATA_DIR, { recursive: true });
  await fs.mkdir(path.join(LOCAL_UPLOADS_DIR, "listings"), { recursive: true });
  await fs.mkdir(path.join(LOCAL_UPLOADS_DIR, "wanted"), { recursive: true });
  await fs.mkdir(path.join(LOCAL_UPLOADS_DIR, "chat"), { recursive: true });
  await fs.mkdir(path.join(LOCAL_UPLOADS_DIR, "handover"), { recursive: true });
  await fs.mkdir(path.join(LOCAL_UPLOADS_DIR, "qr"), { recursive: true });
  await fs.mkdir(path.join(LOCAL_UPLOADS_DIR, "services"), { recursive: true });
  await fs.mkdir(path.join(LOCAL_UPLOADS_DIR, "payment-proofs"), { recursive: true });
}

async function readLocalState(): Promise<AppDatabaseState> {
  await ensureLocalDirs();
  try {
    const raw = await fs.readFile(LOCAL_STATE_FILE, "utf8");
    return JSON.parse(raw) as AppDatabaseState;
  } catch {
    const seed = createSeedState();
    await fs.writeFile(LOCAL_STATE_FILE, JSON.stringify(seed, null, 2), "utf8");
    return seed;
  }
}

async function writeLocalState(state: AppDatabaseState): Promise<void> {
  await ensureLocalDirs();
  const tmpFile = `${LOCAL_STATE_FILE}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(state, null, 2), "utf8");
  await fs.rename(tmpFile, LOCAL_STATE_FILE);
}

// ---------- Chuyển đổi snake_case <-> camelCase cho Supabase ----------

function mapSettingsFromDb(row: Record<string, unknown>): ShopSettings {
  return {
    id: String(row.id ?? "default"),
    shopName: String(row.shop_name ?? "Chợ Nhà Mình"),
    announcement: String(row.announcement ?? ""),
    bankName: String(row.bank_name ?? ""),
    bankAccountNumber: String(row.bank_account_number ?? ""),
    bankAccountName: String(row.bank_account_name ?? ""),
    qrImageUrl: String(row.qr_image_url ?? ""),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapProfileFromDb(row: Record<string, unknown>): Profile {
  return {
    id: String(row.id),
    displayName: String(row.display_name),
    identifier: String(row.identifier),
    method: (row.method as Profile["method"]) ?? "phone",
    district: (row.district as District) ?? "Cầu Giấy",
    isVirtual: Boolean(row.is_virtual),
    createdAt: String(row.created_at),
    deletedAt: (row.deleted_at as string | null) ?? null,
  };
}

function mapWalletFromDb(row: Record<string, unknown>): Wallet {
  return {
    profileId: String(row.profile_id),
    available: Number(row.available ?? 0),
    heldOffers: Number(row.held_offers ?? 0),
    heldOrders: Number(row.held_orders ?? 0),
    sellerEarnings: Number(row.seller_earnings ?? 0),
    sellerEarningsVirtual: Number(row.seller_earnings_virtual ?? 0),
    platformFees: Number(row.platform_fees ?? 0),
    shippingPaid: Number(row.shipping_paid ?? 0),
    refundPending: Number(row.refund_pending ?? 0),
    refundPaid: Number(row.refund_paid ?? 0),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapTopupFromDb(row: Record<string, unknown>): WalletTopup {
  return {
    id: String(row.id),
    profileId: String(row.profile_id),
    profileName: String(row.profile_name),
    amount: Number(row.amount),
    proofImagePath: (row.proof_image_path as string | null) ?? null,
    billStatus: (row.bill_status as WalletTopup["billStatus"]) ?? "pending",
    billNote: String(row.bill_note ?? ""),
    isSandboxCredit: Boolean(row.is_sandbox_credit),
    createdAt: String(row.created_at),
    reviewedAt: (row.reviewed_at as string | null) ?? null,
    deletedAt: (row.deleted_at as string | null) ?? null,
  };
}

function mapListingFromDb(row: Record<string, unknown>): Listing {
  const imageUrl = String(row.image_url ?? "");
  const rawUrls = Array.isArray(row.image_urls)
    ? (row.image_urls as unknown[]).map((u) => String(u ?? "").trim()).filter(Boolean)
    : [];
  const imageUrls =
    rawUrls.length > 0 ? rawUrls : imageUrl ? [imageUrl] : [];
  return {
    id: String(row.id),
    sellerId: String(row.seller_id),
    sellerName: String(row.seller_name),
    sellerIsVirtual: Boolean(row.seller_is_virtual),
    title: String(row.title),
    description: String(row.description),
    price: Number(row.price),
    category: row.category as Category,
    condition: (row.condition as Listing["condition"]) ?? "Đã sử dụng",
    district: (row.district as District) ?? "Cầu Giấy",
    meetupSpot: String(row.meetup_spot ?? ""),
    negotiable: Boolean(row.negotiable),
    imageUrl: imageUrls[0] ?? imageUrl,
    imageUrls,
    status: (row.status as Listing["status"]) ?? "available",
    confirmedAt: String(row.confirmed_at),
    urgentFair: Boolean(row.urgent_fair),
    allowFairRec: row.allow_fair_rec !== false,
    fairDismissedUntil: (row.fair_dismissed_until as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    deletedAt: (row.deleted_at as string | null) ?? null,
  };
}

function mapWantedFromDb(row: Record<string, unknown>): WantedPost {
  return {
    id: String(row.id),
    posterId: String(row.poster_id),
    posterName: String(row.poster_name),
    title: String(row.title),
    description: String(row.description),
    budget: Number(row.budget),
    district: (row.district as District) ?? "Cầu Giấy",
    meetupSpot: String(row.meetup_spot ?? ""),
    imageUrl: String(row.image_url ?? ""),
    status: (row.status as WantedPost["status"]) ?? "open",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    deletedAt: (row.deleted_at as string | null) ?? null,
  };
}

function mapMessageFromDb(row: Record<string, unknown>): ChatMessage {
  return {
    id: String(row.id),
    listingId: (row.listing_id as string | null) ?? null,
    wantedId: (row.wanted_id as string | null) ?? null,
    peerId: String(row.peer_id),
    senderId: String(row.sender_id),
    senderName: String(row.sender_name),
    senderIsVirtual: Boolean(row.sender_is_virtual),
    text: String(row.text ?? ""),
    imageUrl: String(row.image_url ?? ""),
    createdAt: String(row.created_at),
    deletedAt: (row.deleted_at as string | null) ?? null,
  };
}

function mapOfferFromDb(row: Record<string, unknown>): Offer {
  const fundingDeadlineAt = (row.funding_deadline_at as string | null) ?? null;
  return {
    id: String(row.id),
    buyerId: String(row.buyer_id),
    buyerName: String(row.buyer_name),
    sellerId: String(row.seller_id),
    sellerName: String(row.seller_name),
    listingIds: (row.listing_ids as string[]) ?? [],
    primaryListingId: String(row.primary_listing_id),
    amount: Number(row.amount),
    counterAmount: row.counter_amount === null ? null : Number(row.counter_amount),
    status: row.status as Offer["status"],
    withdrawReason: (row.withdraw_reason as string | null) ?? null,
    orderId: (row.order_id as string | null) ?? null,
    snapshots: (row.snapshots as Offer["snapshots"]) ?? [],
    needsTopup: Boolean(fundingDeadlineAt),
    fundingDeadlineAt,
    expiresAt: String(row.expires_at),
    history: (row.history as Offer["history"]) ?? [],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    deletedAt: (row.deleted_at as string | null) ?? null,
  };
}

function mapOrderFromDb(row: Record<string, unknown>): Order {
  return {
    id: String(row.id),
    orderCode: String(row.order_code),
    offerId: String(row.offer_id),
    buyerId: String(row.buyer_id),
    buyerName: String(row.buyer_name),
    sellerId: String(row.seller_id),
    sellerName: String(row.seller_name),
    sellerIsVirtual: Boolean(row.seller_is_virtual),
    listingIds: (row.listing_ids as string[]) ?? [],
    productSnapshots: (row.product_snapshots as Order["productSnapshots"]) ?? [],
    amount: Number(row.amount),
    fee: row.fee === null ? null : Number(row.fee),
    sellerNet: row.seller_net === null ? null : Number(row.seller_net),
    status: row.status as Order["status"],
    previousStatus: (row.previous_status as Order["previousStatus"]) ?? null,
    buyConfirmedAt: (row.buy_confirmed_at as string | null) ?? null,
    acceptedAt: String(row.accepted_at),
    shippedAt: (row.shipped_at as string | null) ?? null,
    receivedAt: (row.received_at as string | null) ?? null,
    handoverImageUrl: String(row.handover_image_url ?? ""),
    delivery: (row.delivery as Order["delivery"]) ?? null,
    reminders: (row.reminders as number[]) ?? [],
    cancelReason: (row.cancel_reason as string | null) ?? null,
    dispute: (row.dispute as Order["dispute"]) ?? null,
    returnRequest: (row.return_request as Order["returnRequest"]) ?? null,
    history: (row.history as Order["history"]) ?? [],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    deletedAt: (row.deleted_at as string | null) ?? null,
  };
}

function mapServiceFromDb(row: Record<string, unknown>): ServiceRequest {
  return {
    id: String(row.id),
    profileId: String(row.profile_id),
    profileName: String(row.profile_name),
    type: row.type as ServiceRequest["type"],
    orderId: (row.order_id as string | null) ?? null,
    itemTitle: String(row.item_title),
    packing: Boolean(row.packing),
    warehouseId: (row.warehouse_id as string | null) ?? null,
    warehouseMode: (row.warehouse_mode as ServiceRequest["warehouseMode"]) ?? null,
    senderAddress: String(row.sender_address ?? ""),
    recipientAddress: String(row.recipient_address ?? ""),
    note: String(row.note ?? ""),
    itemImageUrl: String(row.item_image_url ?? ""),
    dealImageUrl: String(row.deal_image_url ?? ""),
    shippingQuote: (row.shipping_quote as ServiceRequest["shippingQuote"]) ?? null,
    status: "submitted_demo",
    createdAt: String(row.created_at),
    deletedAt: (row.deleted_at as string | null) ?? null,
  };
}

function mapReviewFromDb(row: Record<string, unknown>): Review {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    listingId: String(row.listing_id),
    sellerId: String(row.seller_id),
    buyerId: String(row.buyer_id),
    buyerName: String(row.buyer_name),
    rating: Number(row.rating),
    text: String(row.text),
    createdAt: String(row.created_at),
    deletedAt: (row.deleted_at as string | null) ?? null,
  };
}

function mapReportFromDb(row: Record<string, unknown>): Report {
  return {
    id: String(row.id),
    reporterId: String(row.reporter_id),
    reporterName: String(row.reporter_name),
    kind: row.kind as Report["kind"],
    targetId: String(row.target_id),
    targetLabel: String(row.target_label),
    reason: String(row.reason),
    status: (row.status as Report["status"]) ?? "open",
    note: String(row.note ?? ""),
    createdAt: String(row.created_at),
    reviewedAt: (row.reviewed_at as string | null) ?? null,
    deletedAt: (row.deleted_at as string | null) ?? null,
  };
}

function mapLedgerFromDb(row: Record<string, unknown>): LedgerEntry {
  return {
    id: String(row.id),
    profileId: String(row.profile_id),
    type: String(row.type),
    text: String(row.text),
    referenceId: (row.reference_id as string | null) ?? null,
    deltaAvailable: Number(row.delta_available ?? 0),
    createdAt: String(row.created_at),
  };
}

async function seedSupabaseIfEmpty(client: SupabaseClient): Promise<AppDatabaseState | null> {
  const { data: existingSettings, error } = await client
    .from("shop_settings")
    .select("id")
    .limit(1);
  if (error) {
    throw new Error(`Lỗi kết nối Supabase: ${error.message}`);
  }
  if (existingSettings && existingSettings.length > 0) {
    return null;
  }

  const seed = createSeedState();
  await syncStateToSupabase(client, seed);
  return seed;
}

async function readSupabaseState(client: SupabaseClient): Promise<AppDatabaseState> {
  const seeded = await seedSupabaseIfEmpty(client);
  if (seeded) return seeded;

  const [
    settingsRes,
    profilesRes,
    walletsRes,
    topupsRes,
    listingsRes,
    savedRes,
    wantedRes,
    messagesRes,
    offersRes,
    ordersRes,
    servicesRes,
    reviewsRes,
    reportsRes,
    ledgerRes,
  ] = await Promise.all([
    client.from("shop_settings").select("*").eq("id", "default").maybeSingle(),
    client.from("profiles").select("*").is("deleted_at", null),
    client.from("wallets").select("*").is("deleted_at", null),
    client
      .from("wallet_topups")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    client
      .from("listings")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    client.from("saved_listings").select("*").is("deleted_at", null),
    client
      .from("wanted_posts")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    client
      .from("messages")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    client
      .from("offers")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    client
      .from("orders")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    client
      .from("service_requests")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    client
      .from("reviews")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    client
      .from("reports")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    client
      .from("ledger_entries")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(120),
  ]);

  const seed = createSeedState();

  const settingsData = settingsRes.data
    ? mapSettingsFromDb(settingsRes.data)
    : seed.settings;
  if (settingsData.shopName === "Chợ Nhà Mình") {
    settingsData.shopName = "Sạp đồ Si";
  }

  return {
    settings: settingsData,
    profiles: (profilesRes.data ?? []).map(mapProfileFromDb),
    wallets: (walletsRes.data ?? []).map(mapWalletFromDb),
    walletTopups: (topupsRes.data ?? []).map(mapTopupFromDb),
    listings: (listingsRes.data ?? []).map(mapListingFromDb),
    savedListings: (savedRes.data ?? []).map((r) => ({
      profileId: String(r.profile_id),
      listingId: String(r.listing_id),
      createdAt: String(r.created_at),
      deletedAt: (r.deleted_at as string | null) ?? null,
    })),
    wantedPosts: (wantedRes.data ?? []).map(mapWantedFromDb),
    messages: (messagesRes.data ?? []).map(mapMessageFromDb),
    offers: (offersRes.data ?? []).map(mapOfferFromDb),
    orders: (ordersRes.data ?? []).map(mapOrderFromDb),
    serviceRequests: (servicesRes.data ?? []).map(mapServiceFromDb),
    reviews: (reviewsRes.data ?? []).map(mapReviewFromDb),
    reports: (reportsRes.data ?? []).map(mapReportFromDb),
    ledger: (ledgerRes.data ?? []).map(mapLedgerFromDb),
  };
}

async function upsertWithFallback(
  client: SupabaseClient,
  table: string,
  fullRows: Record<string, unknown>[],
  legacyRows: Record<string, unknown>[],
  options?: { onConflict?: string }
): Promise<void> {
  if (fullRows.length === 0) return;
  const { error } = await client.from(table).upsert(fullRows, options);
  if (!error) return;

  const isMissingColumn =
    error.code === "PGRST204" ||
    error.code === "42703" ||
    /column/i.test(error.message ?? "");

  if (isMissingColumn) {
    const fallback = await client.from(table).upsert(legacyRows, options);
    if (!fallback.error) return;
    throw new Error(`Lỗi ghi bảng ${table}: ${fallback.error.message}`);
  }
  throw new Error(`Lỗi ghi bảng ${table}: ${error.message}`);
}

async function syncStateToSupabase(client: SupabaseClient, state: AppDatabaseState): Promise<void> {
  const { error: settingsError } = await client.from("shop_settings").upsert({
    id: state.settings.id,
    shop_name: state.settings.shopName,
    announcement: state.settings.announcement,
    bank_name: state.settings.bankName,
    bank_account_number: state.settings.bankAccountNumber,
    bank_account_name: state.settings.bankAccountName,
    qr_image_url: state.settings.qrImageUrl,
    updated_at: state.settings.updatedAt,
  });
  if (settingsError) {
    throw new Error(`Lỗi cập nhật shop_settings: ${settingsError.message}`);
  }

  if (state.profiles.length > 0) {
    await upsertWithFallback(
      client,
      "profiles",
      state.profiles.map((p) => ({
        id: p.id,
        display_name: p.displayName,
        identifier: p.identifier,
        method: p.method,
        district: p.district,
        is_virtual: p.isVirtual,
        created_at: p.createdAt,
        deleted_at: p.deletedAt,
      })),
      state.profiles.map((p) => ({
        id: p.id,
        display_name: p.displayName,
        identifier: p.identifier,
        method: p.method,
        district: p.district,
        is_virtual: p.isVirtual,
        created_at: p.createdAt,
        deleted_at: p.deletedAt,
      }))
    );
  }

  if (state.wallets.length > 0) {
    await upsertWithFallback(
      client,
      "wallets",
      state.wallets.map((w) => ({
        profile_id: w.profileId,
        available: w.available,
        held_offers: w.heldOffers,
        held_orders: w.heldOrders,
        seller_earnings: w.sellerEarnings,
        seller_earnings_virtual: w.sellerEarningsVirtual,
        platform_fees: w.platformFees,
        shipping_paid: w.shippingPaid,
        refund_pending: w.refundPending,
        refund_paid: w.refundPaid,
        updated_at: w.updatedAt,
      })),
      state.wallets.map((w) => ({
        profile_id: w.profileId,
        available: w.available,
        held_offers: w.heldOffers,
        held_orders: w.heldOrders,
        seller_earnings: w.sellerEarnings,
        seller_earnings_virtual: w.sellerEarningsVirtual,
        platform_fees: w.platformFees,
        shipping_paid: w.shippingPaid,
        refund_pending: w.refundPending,
        refund_paid: w.refundPaid,
        updated_at: w.updatedAt,
      }))
    );
  }

  if (state.walletTopups.length > 0) {
    await upsertWithFallback(
      client,
      "wallet_topups",
      state.walletTopups.map((t) => ({
        id: t.id,
        profile_id: t.profileId,
        profile_name: t.profileName,
        amount: t.amount,
        proof_image_path: t.proofImagePath,
        bill_status: t.billStatus,
        bill_note: t.billNote,
        is_sandbox_credit: t.isSandboxCredit,
        created_at: t.createdAt,
        reviewed_at: t.reviewedAt,
        deleted_at: t.deletedAt,
      })),
      state.walletTopups.map((t) => ({
        id: t.id,
        profile_id: t.profileId,
        profile_name: t.profileName,
        amount: t.amount,
        proof_image_path: t.proofImagePath,
        bill_status: t.billStatus,
        bill_note: t.billNote,
        is_sandbox_credit: t.isSandboxCredit,
        created_at: t.createdAt,
        reviewed_at: t.reviewedAt,
        deleted_at: t.deletedAt,
      }))
    );
  }

  if (state.listings.length > 0) {
    await upsertWithFallback(
      client,
      "listings",
      state.listings.map((l) => ({
        id: l.id,
        seller_id: l.sellerId,
        seller_name: l.sellerName,
        seller_is_virtual: l.sellerIsVirtual,
        title: l.title,
        description: l.description,
        price: l.price,
        category: l.category,
        condition: l.condition,
        district: l.district,
        meetup_spot: l.meetupSpot,
        negotiable: l.negotiable,
        image_url: l.imageUrl,
        image_urls: l.imageUrls,
        status: l.status,
        confirmed_at: l.confirmedAt,
        urgent_fair: l.urgentFair,
        allow_fair_rec: l.allowFairRec,
        fair_dismissed_until: l.fairDismissedUntil,
        created_at: l.createdAt,
        updated_at: l.updatedAt,
        deleted_at: l.deletedAt,
      })),
      state.listings.map((l) => ({
        id: l.id,
        seller_id: l.sellerId,
        seller_name: l.sellerName,
        seller_is_virtual: l.sellerIsVirtual,
        title: l.title,
        description: l.description,
        price: l.price,
        category: l.category,
        condition: l.condition,
        district: l.district,
        negotiable: l.negotiable,
        image_url: l.imageUrl,
        status: l.status,
        confirmed_at: l.confirmedAt,
        urgent_fair: l.urgentFair,
        allow_fair_rec: l.allowFairRec,
        fair_dismissed_until: l.fairDismissedUntil,
        created_at: l.createdAt,
        updated_at: l.updatedAt,
        deleted_at: l.deletedAt,
      }))
    );
  }

  if (state.savedListings.length > 0) {
    await upsertWithFallback(
      client,
      "saved_listings",
      state.savedListings.map((s) => ({
        profile_id: s.profileId,
        listing_id: s.listingId,
        created_at: s.createdAt,
        deleted_at: s.deletedAt,
      })),
      state.savedListings.map((s) => ({
        profile_id: s.profileId,
        listing_id: s.listingId,
        created_at: s.createdAt,
        deleted_at: s.deletedAt,
      })),
      { onConflict: "profile_id,listing_id" }
    );
  }

  if (state.wantedPosts.length > 0) {
    await upsertWithFallback(
      client,
      "wanted_posts",
      state.wantedPosts.map((w) => ({
        id: w.id,
        poster_id: w.posterId,
        poster_name: w.posterName,
        title: w.title,
        description: w.description,
        budget: w.budget,
        district: w.district,
        meetup_spot: w.meetupSpot,
        image_url: w.imageUrl,
        status: w.status,
        created_at: w.createdAt,
        updated_at: w.updatedAt,
        deleted_at: w.deletedAt,
      })),
      state.wantedPosts.map((w) => ({
        id: w.id,
        poster_id: w.posterId,
        poster_name: w.posterName,
        title: w.title,
        description: w.description,
        budget: w.budget,
        district: w.district,
        status: w.status,
        created_at: w.createdAt,
        updated_at: w.updatedAt,
        deleted_at: w.deletedAt,
      }))
    );
  }

  if (state.messages.length > 0) {
    await upsertWithFallback(
      client,
      "messages",
      state.messages.map((m) => ({
        id: m.id,
        listing_id: m.listingId,
        wanted_id: m.wantedId,
        peer_id: m.peerId,
        sender_id: m.senderId,
        sender_name: m.senderName,
        sender_is_virtual: m.senderIsVirtual,
        text: m.text,
        image_url: m.imageUrl,
        created_at: m.createdAt,
        deleted_at: m.deletedAt,
      })),
      state.messages.map((m) => ({
        id: m.id,
        listing_id: m.listingId,
        wanted_id: m.wantedId,
        peer_id: m.peerId,
        sender_id: m.senderId,
        sender_name: m.senderName,
        sender_is_virtual: m.senderIsVirtual,
        text: m.text,
        image_url: m.imageUrl,
        created_at: m.createdAt,
        deleted_at: m.deletedAt,
      }))
    );
  }

  if (state.offers.length > 0) {
    await upsertWithFallback(
      client,
      "offers",
      state.offers.map((o) => ({
        id: o.id,
        buyer_id: o.buyerId,
        buyer_name: o.buyerName,
        seller_id: o.sellerId,
        seller_name: o.sellerName,
        listing_ids: o.listingIds,
        primary_listing_id: o.primaryListingId,
        amount: o.amount,
        counter_amount: o.counterAmount,
        status: o.status,
        withdraw_reason: o.withdrawReason,
        order_id: o.orderId,
        snapshots: o.snapshots,
        funding_deadline_at: o.fundingDeadlineAt ?? null,
        expires_at: o.expiresAt,
        history: o.history,
        created_at: o.createdAt,
        updated_at: o.updatedAt,
        deleted_at: o.deletedAt,
      })),
      state.offers.map((o) => ({
        id: o.id,
        buyer_id: o.buyerId,
        buyer_name: o.buyerName,
        seller_id: o.sellerId,
        seller_name: o.sellerName,
        listing_ids: o.listingIds,
        primary_listing_id: o.primaryListingId,
        amount: o.amount,
        counter_amount: o.counterAmount,
        status: o.status,
        withdraw_reason: o.withdrawReason,
        order_id: o.orderId,
        snapshots: o.snapshots,
        expires_at: o.expiresAt,
        history: o.history,
        created_at: o.createdAt,
        updated_at: o.updatedAt,
        deleted_at: o.deletedAt,
      }))
    );
  }

  if (state.orders.length > 0) {
    await client.from("orders").upsert(
      state.orders.map((d) => ({
        id: d.id,
        order_code: d.orderCode,
        offer_id: d.offerId,
        buyer_id: d.buyerId,
        buyer_name: d.buyerName,
        seller_id: d.sellerId,
        seller_name: d.sellerName,
        seller_is_virtual: d.sellerIsVirtual,
        listing_ids: d.listingIds,
        product_snapshots: d.productSnapshots,
        amount: d.amount,
        fee: d.fee,
        seller_net: d.sellerNet,
        status: d.status,
        previous_status: d.previousStatus,
        buy_confirmed_at: d.buyConfirmedAt,
        accepted_at: d.acceptedAt,
        shipped_at: d.shippedAt,
        received_at: d.receivedAt,
        handover_image_url: d.handoverImageUrl,
        delivery: d.delivery,
        reminders: d.reminders,
        cancel_reason: d.cancelReason,
        dispute: d.dispute,
        return_request: d.returnRequest,
        history: d.history,
        created_at: d.createdAt,
        updated_at: d.updatedAt,
        deleted_at: d.deletedAt,
      }))
    );
  }

  if (state.serviceRequests.length > 0) {
    await client.from("service_requests").upsert(
      state.serviceRequests.map((s) => ({
        id: s.id,
        profile_id: s.profileId,
        profile_name: s.profileName,
        type: s.type,
        order_id: s.orderId,
        item_title: s.itemTitle,
        packing: s.packing,
        warehouse_id: s.warehouseId,
        warehouse_mode: s.warehouseMode,
        sender_address: s.senderAddress,
        recipient_address: s.recipientAddress,
        note: s.note,
        item_image_url: s.itemImageUrl,
        deal_image_url: s.dealImageUrl,
        shipping_quote: s.shippingQuote,
        status: s.status,
        created_at: s.createdAt,
        deleted_at: s.deletedAt,
      }))
    );
  }

  if (state.reviews.length > 0) {
    await client.from("reviews").upsert(
      state.reviews.map((r) => ({
        id: r.id,
        order_id: r.orderId,
        listing_id: r.listingId,
        seller_id: r.sellerId,
        buyer_id: r.buyerId,
        buyer_name: r.buyerName,
        rating: r.rating,
        text: r.text,
        created_at: r.createdAt,
        deleted_at: r.deletedAt,
      }))
    );
  }

  if (state.reports.length > 0) {
    await client.from("reports").upsert(
      state.reports.map((r) => ({
        id: r.id,
        reporter_id: r.reporterId,
        reporter_name: r.reporterName,
        kind: r.kind,
        target_id: r.targetId,
        target_label: r.targetLabel,
        reason: r.reason,
        status: r.status,
        note: r.note,
        created_at: r.createdAt,
        reviewed_at: r.reviewedAt,
        deleted_at: r.deletedAt,
      }))
    );
  }

  if (state.ledger.length > 0) {
    await client.from("ledger_entries").upsert(
      state.ledger.slice(0, 120).map((l) => ({
        id: l.id,
        profile_id: l.profileId,
        type: l.type,
        text: l.text,
        reference_id: l.referenceId,
        delta_available: l.deltaAvailable,
        created_at: l.createdAt,
      }))
    );
  }
}

export async function readDatabaseState(): Promise<AppDatabaseState> {
  const client = getSupabaseAdmin();
  if (client) {
    return readSupabaseState(client);
  }
  return readLocalState();
}

export async function mutateDatabaseState<T>(
  mutator: (state: AppDatabaseState) => T | Promise<T>
): Promise<T> {
  const run = async (): Promise<T> => {
    const client = getSupabaseAdmin();
    if (client) {
      const state = await readSupabaseState(client);
      const result = await mutator(state);
      await syncStateToSupabase(client, state);
      return result;
    }

    const state = await readLocalState();
    const result = await mutator(state);
    await writeLocalState(state);
    return result;
  };

  const task = localLock.then(run, run);
  localLock = task.catch(() => undefined);
  return task;
}

// ---------- Upload / đọc ảnh công khai (shop-assets) & riêng tư (payment-proofs) ----------

function extensionFromMime(mimeType: string): string {
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/avif") return "avif";
  return "jpg";
}

function mimeFromFilename(filename: string): string {
  if (filename.endsWith(".webp")) return "image/webp";
  if (filename.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

export async function savePublicUpload(
  folder: PublicUploadFolder,
  file: File
): Promise<string> {
  const bytes = Buffer.from(await file.arrayBuffer());
  const ext = extensionFromMime(file.type);
  const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const objectPath = `${folder}/${filename}`;

  const client = getSupabaseAdmin();
  if (client) {
    const { error } = await client.storage
      .from(PUBLIC_BUCKET)
      .upload(objectPath, bytes, {
        contentType: file.type || "image/webp",
        upsert: false,
      });
    if (error) {
      throw new Error(`Không tải được ảnh lên Storage: ${error.message}`);
    }
    const { data } = client.storage.from(PUBLIC_BUCKET).getPublicUrl(objectPath);
    return data.publicUrl;
  }

  await ensureLocalDirs();
  await fs.writeFile(path.join(LOCAL_UPLOADS_DIR, folder, filename), bytes);
  return `/api/uploads/${folder}/${filename}`;
}

export async function readLocalPublicUpload(
  folder: string,
  filename: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const safeName = path.basename(filename);
  const target = path.join(LOCAL_UPLOADS_DIR, folder, safeName);
  try {
    const buffer = await fs.readFile(target);
    return { buffer, mimeType: mimeFromFilename(safeName) };
  } catch {
    return null;
  }
}

export async function savePrivatePaymentProof(file: File): Promise<string> {
  const bytes = Buffer.from(await file.arrayBuffer());
  const ext = extensionFromMime(file.type);
  const filename = `bill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const client = getSupabaseAdmin();
  if (client) {
    const { error } = await client.storage
      .from(PRIVATE_BUCKET)
      .upload(filename, bytes, {
        contentType: file.type || "image/webp",
        upsert: false,
      });
    if (error) {
      throw new Error(`Không lưu được ảnh bill: ${error.message}`);
    }
    return filename;
  }

  await ensureLocalDirs();
  await fs.writeFile(path.join(LOCAL_UPLOADS_DIR, "payment-proofs", filename), bytes);
  return filename;
}

export async function readPrivatePaymentProof(
  proofPath: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const safeName = path.basename(proofPath);
  const client = getSupabaseAdmin();
  if (client) {
    const { data, error } = await client.storage
      .from(PRIVATE_BUCKET)
      .download(safeName);
    if (error || !data) return null;
    const arrayBuffer = await data.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      mimeType: mimeFromFilename(safeName),
    };
  }

  const target = path.join(LOCAL_UPLOADS_DIR, "payment-proofs", safeName);
  try {
    const buffer = await fs.readFile(target);
    return { buffer, mimeType: mimeFromFilename(safeName) };
  } catch {
    return null;
  }
}

export function ensureProfileWallet(state: AppDatabaseState, profileId: string): Wallet {
  let wallet = state.wallets.find((w) => w.profileId === profileId);
  if (!wallet) {
    wallet = createDefaultWallet(profileId, 0, new Date().toISOString());
    state.wallets.push(wallet);
  }
  return wallet;
}
