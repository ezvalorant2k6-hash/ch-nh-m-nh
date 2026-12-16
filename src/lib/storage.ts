import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import fs from "fs/promises";
import path from "path";
import {
  CANCEL_WINDOW_HOURS,
  PLATFORM_FEE_RATE,
  generateOrderCode,
  normalizeCategory,
  normalizeCondition,
  normalizeDistrict,
} from "@/lib/catalog";
import {
  confirmBuyInContext,
  counterOfferInContext,
  createOfferInContext,
  isLiveOffer,
  openDisputeInContext,
  reconcileExpiredOffersInContext,
  releaseOfferHold,
  requestReconciliationInContext,
  requestWithdrawalInContext,
  reviewWithdrawalInContext,
  setOrderDeliveryInContext,
  shipOrderInContext,
  tryAcceptOfferInContext,
  validatePositiveVnd,
  withdrawOrRejectOfferInContext,
  type AcceptOfferResult,
  type WithdrawalContext,
} from "@/lib/domain";
import type {
  Category,
  ChatMessage,
  DeliveryMethod,
  District,
  LedgerEntry,
  Listing,
  Offer,
  Order,
  Profile,
  Report,
  Review,
  ServiceRequest,
  ShippingPayer,
  ShopSettings,
  Wallet,
  WalletTopup,
  WalletWithdrawal,
  WantedPost,
} from "@/types/secondhand";

export interface SavedListingRow {
  profileId: string;
  listingId: string;
  createdAt: string;
  deletedAt: string | null;
}

export interface AdminLoginAttemptRecord {
  ipKey: string;
  failedCount: number;
  firstFailedAt: string;
  lockedUntil: string | null;
  updatedAt: string;
}

export interface AppDatabaseState {
  settings: ShopSettings;
  profiles: Profile[];
  wallets: Wallet[];
  walletTopups: WalletTopup[];
  walletWithdrawals: WalletWithdrawal[];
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
  adminAttempts?: Record<string, AdminLoginAttemptRecord>;
}

export type PublicUploadFolder = "listings" | "wanted" | "chat" | "handover" | "qr" | "services";

const LOCAL_DATA_DIR = path.join(process.cwd(), ".local-data");
const LOCAL_STATE_FILE = path.join(LOCAL_DATA_DIR, "secondhand.json");
const LOCAL_UPLOADS_DIR = path.join(LOCAL_DATA_DIR, "uploads");
const PUBLIC_BUCKET = "shop-assets";
const PRIVATE_BUCKET = "payment-proofs";

const ADMIN_MAX_PIN_ATTEMPTS = 5;
const ADMIN_LOCK_WINDOW_MS = 15 * 60 * 1000;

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

function assertDbOk(error: { message?: string } | null, action: string): void {
  if (error) {
    throw new Error(`Lỗi ${action}: ${error.message || "Không xác định"}`);
  }
}

export function createDefaultWallet(profileId: string, initialAvailable: number, nowIso: string): Wallet {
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
    withdrawPending: 0,
    withdrawPaid: 0,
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
    walletWithdrawals: [],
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
    adminAttempts: {},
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
    const parsed = JSON.parse(raw) as AppDatabaseState;
    parsed.walletWithdrawals ??= [];
    parsed.adminAttempts ??= {};
    return parsed;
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

async function mutateLocalState<T>(
  mutator: (state: AppDatabaseState) => T | Promise<T>
): Promise<T> {
  const run = async (): Promise<T> => {
    const state = await readLocalState();
    const result = await mutator(state);
    await writeLocalState(state);
    return result;
  };
  const task = localLock.then(run, run);
  localLock = task.catch(() => undefined);
  return task;
}

// ---------- Chuyển đổi snake_case <-> camelCase cho Supabase ----------

function mapSettingsFromDb(row: Record<string, unknown>): ShopSettings {
  return {
    id: String(row.id ?? "default"),
    shopName: String(row.shop_name ?? "Sạp đồ Si"),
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
    authUserId: (row.auth_user_id as string | null) ?? null,
    displayName: String(row.display_name),
    identifier: String(row.identifier),
    email: String(row.email ?? ""),
    phone: String(row.phone ?? ""),
    method: (row.method as Profile["method"]) ?? "email",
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
    withdrawPending: Number(row.withdraw_pending ?? 0),
    withdrawPaid: Number(row.withdraw_paid ?? 0),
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

function mapWithdrawalFromDb(row: Record<string, unknown>): WalletWithdrawal {
  return {
    id: String(row.id),
    profileId: String(row.profile_id),
    profileName: String(row.profile_name),
    amount: Number(row.amount),
    bankName: String(row.bank_name),
    bankAccountNumber: String(row.bank_account_number),
    bankAccountName: String(row.bank_account_name),
    note: String(row.note ?? ""),
    status: (row.status as WalletWithdrawal["status"]) ?? "pending",
    adminNote: String(row.admin_note ?? ""),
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
  const imageUrls = rawUrls.length > 0 ? rawUrls : imageUrl ? [imageUrl] : [];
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

async function seedDefaultSettingsIfEmpty(client: SupabaseClient): Promise<ShopSettings | null> {
  const { data: existing, error } = await client
    .from("shop_settings")
    .select("*")
    .eq("id", "default")
    .maybeSingle();
  assertDbOk(error, "đọc shop_settings");
  if (existing) {
    return mapSettingsFromDb(existing);
  }

  const seed = createSeedState().settings;
  const { error: upsertErr } = await client.from("shop_settings").upsert({
    id: seed.id,
    shop_name: seed.shopName,
    announcement: seed.announcement,
    bank_name: seed.bankName,
    bank_account_number: seed.bankAccountNumber,
    bank_account_name: seed.bankAccountName,
    qr_image_url: seed.qrImageUrl,
    updated_at: seed.updatedAt,
  });
  assertDbOk(upsertErr, "khởi tạo shop_settings");
  return seed;
}

async function readSupabaseState(client: SupabaseClient): Promise<AppDatabaseState> {
  const settingsData = (await seedDefaultSettingsIfEmpty(client)) ?? createSeedState().settings;

  const [
    profilesRes,
    walletsRes,
    topupsRes,
    withdrawalsRes,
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
    client.from("profiles").select("*").is("deleted_at", null),
    client.from("wallets").select("*").is("deleted_at", null),
    client
      .from("wallet_topups")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    client
      .from("wallet_withdrawals")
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

  assertDbOk(profilesRes.error, "đọc profiles");
  assertDbOk(walletsRes.error, "đọc wallets");
  assertDbOk(topupsRes.error, "đọc wallet_topups");
  assertDbOk(withdrawalsRes.error, "đọc wallet_withdrawals");
  assertDbOk(listingsRes.error, "đọc listings");
  assertDbOk(savedRes.error, "đọc saved_listings");
  assertDbOk(wantedRes.error, "đọc wanted_posts");
  assertDbOk(messagesRes.error, "đọc messages");
  assertDbOk(offersRes.error, "đọc offers");
  assertDbOk(ordersRes.error, "đọc orders");
  assertDbOk(servicesRes.error, "đọc service_requests");
  assertDbOk(reviewsRes.error, "đọc reviews");
  assertDbOk(reportsRes.error, "đọc reports");
  assertDbOk(ledgerRes.error, "đọc ledger_entries");

  if (settingsData.shopName === "Chợ Nhà Mình") {
    settingsData.shopName = "Sạp đồ Si";
  }

  return {
    settings: settingsData,
    profiles: (profilesRes.data ?? []).map(mapProfileFromDb),
    wallets: (walletsRes.data ?? []).map(mapWalletFromDb),
    walletTopups: (topupsRes.data ?? []).map(mapTopupFromDb),
    walletWithdrawals: (withdrawalsRes.data ?? []).map(mapWithdrawalFromDb),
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

export async function readDatabaseState(): Promise<AppDatabaseState> {
  const client = getSupabaseAdmin();
  if (client) {
    return readSupabaseState(client);
  }
  return readLocalState();
}

export function ensureProfileWallet(state: AppDatabaseState, profileId: string): Wallet {
  let wallet = state.wallets.find((w) => w.profileId === profileId);
  if (!wallet) {
    wallet = createDefaultWallet(profileId, 0, new Date().toISOString());
    state.wallets.push(wallet);
  }
  return wallet;
}

// ---------- Hồ sơ & Xác thực ----------

export async function findProfileByAuthUserId(authUserId: string): Promise<Profile | null> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data, error } = await client
      .from("profiles")
      .select("*")
      .eq("auth_user_id", authUserId)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(error, "tìm hồ sơ theo auth_user_id");
    return data ? mapProfileFromDb(data) : null;
  }
  const state = await readLocalState();
  return state.profiles.find((p) => !p.deletedAt && p.authUserId === authUserId) ?? null;
}

export async function findProfileById(profileId: string): Promise<Profile | null> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data, error } = await client
      .from("profiles")
      .select("*")
      .eq("id", profileId)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(error, "tìm hồ sơ theo id");
    return data ? mapProfileFromDb(data) : null;
  }
  const state = await readLocalState();
  return state.profiles.find((p) => !p.deletedAt && p.id === profileId) ?? null;
}

export async function findProfileByEmail(email: string): Promise<Profile | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const client = getSupabaseAdmin();
  if (client) {
    const { data, error } = await client
      .from("profiles")
      .select("*")
      .ilike("email", normalized)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(error, "tìm hồ sơ theo email");
    return data ? mapProfileFromDb(data) : null;
  }
  const state = await readLocalState();
  return (
    state.profiles.find(
      (p) =>
        !p.deletedAt &&
        ((p.email && p.email.toLowerCase() === normalized) ||
          p.identifier.toLowerCase() === normalized)
    ) ?? null
  );
}

export async function findProfileByPhone(phone: string): Promise<Profile | null> {
  const normalized = phone.trim();
  if (!normalized) return null;
  const client = getSupabaseAdmin();
  if (client) {
    const { data, error } = await client
      .from("profiles")
      .select("*")
      .eq("phone", normalized)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(error, "tìm hồ sơ theo số điện thoại");
    return data ? mapProfileFromDb(data) : null;
  }
  const state = await readLocalState();
  return (
    state.profiles.find(
      (p) => !p.deletedAt && (p.phone === normalized || p.identifier === normalized)
    ) ?? null
  );
}

export async function createProfileAndWallet(params: {
  id?: string;
  authUserId?: string | null;
  displayName: string;
  email: string;
  phone: string;
  district: District;
  method?: Profile["method"];
}): Promise<Profile> {
  const nowIso = new Date().toISOString();
  const id = params.id || `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const email = params.email.trim().toLowerCase();
  const phone = params.phone.trim();
  const profile: Profile = {
    id,
    authUserId: params.authUserId ?? null,
    displayName: params.displayName.trim(),
    identifier: email || phone,
    email,
    phone,
    method: params.method ?? (email ? "email" : "phone"),
    district: params.district,
    isVirtual: false,
    createdAt: nowIso,
    deletedAt: null,
  };

  const client = getSupabaseAdmin();
  if (client) {
    const { error: pErr } = await client.from("profiles").insert({
      id: profile.id,
      auth_user_id: profile.authUserId,
      display_name: profile.displayName,
      identifier: profile.identifier,
      email: profile.email,
      phone: profile.phone,
      method: profile.method,
      district: profile.district,
      is_virtual: false,
      created_at: profile.createdAt,
      deleted_at: null,
    });
    assertDbOk(pErr, "tạo hồ sơ người dùng");

    const { error: wErr } = await client.from("wallets").insert({
      profile_id: profile.id,
      updated_at: nowIso,
    });
    assertDbOk(wErr, "tạo ví người dùng");
    return profile;
  }

  return mutateLocalState((state) => {
    state.profiles.push(profile);
    ensureProfileWallet(state, profile.id);
    return profile;
  });
}

export async function findOrCreateOAuthProfile(params: {
  authUserId: string;
  email: string;
  displayName: string;
}): Promise<Profile> {
  const byAuth = await findProfileByAuthUserId(params.authUserId);
  if (byAuth) return byAuth;

  const cleanEmail = params.email.trim().toLowerCase();
  const byEmail = cleanEmail ? await findProfileByEmail(cleanEmail) : null;
  if (byEmail) {
    const client = getSupabaseAdmin();
    if (client && !byEmail.authUserId) {
      const { error } = await client
        .from("profiles")
        .update({ auth_user_id: params.authUserId })
        .eq("id", byEmail.id);
      assertDbOk(error, "liên kết tài khoản Google với hồ sơ");
      byEmail.authUserId = params.authUserId;
    }
    return byEmail;
  }

  const fallbackName =
    params.displayName.trim().slice(0, 50) ||
    cleanEmail.split("@")[0]?.slice(0, 50) ||
    "Hàng xóm mới";

  return createProfileAndWallet({
    authUserId: params.authUserId,
    displayName: fallbackName.length >= 2 ? fallbackName : "Hàng xóm mới",
    email: cleanEmail,
    phone: "",
    district: "Cầu Giấy",
    method: "email",
  });
}

export async function updateProfileAndSyncNames(params: {
  profileId: string;
  displayName: string;
  district: District;
  phone?: string;
}): Promise<Profile | null> {
  const client = getSupabaseAdmin();
  if (client) {
    const patch: Record<string, unknown> = {
      display_name: params.displayName,
      district: params.district,
    };
    if (params.phone !== undefined) {
      patch.phone = params.phone;
    }

    const { data, error } = await client
      .from("profiles")
      .update(patch)
      .eq("id", params.profileId)
      .is("deleted_at", null)
      .select("*")
      .maybeSingle();
    assertDbOk(error, "cập nhật hồ sơ");
    if (!data) return null;

    const { error: lstErr } = await client
      .from("listings")
      .update({ seller_name: params.displayName })
      .eq("seller_id", params.profileId)
      .is("deleted_at", null);
    assertDbOk(lstErr, "đồng bộ tên hiển thị trên tin bán");

    const { error: wErr } = await client
      .from("wanted_posts")
      .update({ poster_name: params.displayName })
      .eq("poster_id", params.profileId)
      .is("deleted_at", null);
    assertDbOk(wErr, "đồng bộ tên hiển thị trên tin cần mua");

    return mapProfileFromDb(data);
  }

  return mutateLocalState((state) => {
    const current = state.profiles.find((p) => p.id === params.profileId && !p.deletedAt);
    if (!current) return null;
    current.displayName = params.displayName;
    current.district = params.district;
    if (params.phone !== undefined) {
      current.phone = params.phone;
    }
    for (const item of state.listings) {
      if (item.sellerId === current.id) item.sellerName = params.displayName;
    }
    for (const wanted of state.wantedPosts) {
      if (wanted.posterId === current.id) wanted.posterName = params.displayName;
    }
    return current;
  });
}

// ---------- Các hàm khóa nguyên tử Postgres RPC ----------

export async function reconcileExpiredOffersAtomic(): Promise<number> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data, error } = await client.rpc("rpc_reconcile_expired_offers", {
      p_now: new Date().toISOString(),
    });
    assertDbOk(error, "đồng bộ đề nghị quá hạn");
    return Number(data ?? 0);
  }

  return mutateLocalState((state) => {
    const changed = reconcileExpiredOffersInContext(state);
    return changed ? 1 : 0;
  });
}

export async function acceptOfferAtomic(params: {
  offerId: string;
  actorId: string;
  mode: "seller_accept" | "buyer_accept_counter";
}): Promise<AcceptOfferResult> {
  const client = getSupabaseAdmin();
  if (client) {
    const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const orderCode = generateOrderCode();
    const { data, error } = await client.rpc("rpc_accept_offer", {
      p_offer_id: params.offerId,
      p_actor_id: params.actorId,
      p_mode: params.mode,
      p_order_id: orderId,
      p_order_code: orderCode,
      p_fee_rate: PLATFORM_FEE_RATE,
    });
    assertDbOk(error, "chấp nhận đề nghị");

    const res = data as { ok: boolean; orderId?: string; error?: string; offerCancelled?: boolean };
    if (!res.ok || !res.orderId) {
      return {
        ok: false,
        error: res.error || "Không thể chấp nhận đề nghị.",
        offerCancelled: Boolean(res.offerCancelled),
      };
    }

    const { data: orderRow, error: ordErr } = await client
      .from("orders")
      .select("*")
      .eq("id", res.orderId)
      .single();
    assertDbOk(ordErr, "đọc đơn hàng vừa tạo");
    return { ok: true, order: mapOrderFromDb(orderRow) };
  }

  return mutateLocalState((state) => {
    return tryAcceptOfferInContext(state, params.offerId, params.actorId, params.mode);
  });
}

export async function adminReviewTopupAtomic(params: {
  topupId: string;
  nextStatus: "manual_verified" | "needs_review" | "pending";
  billNote: string;
}): Promise<
  | { ok: true; topup: WalletTopup; wallet: Wallet }
  | { ok: false; error: string; status: 400 | 404 }
> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data, error } = await client.rpc("rpc_admin_review_topup", {
      p_topup_id: params.topupId,
      p_next_status: params.nextStatus,
      p_bill_note: params.billNote,
    });
    assertDbOk(error, "duyệt phiếu nạp ví");

    const res = data as { ok: boolean; error?: string; status?: number; topupId?: string };
    if (!res.ok) {
      return {
        ok: false,
        error: res.error || "Không thể duyệt bill.",
        status: res.status === 404 ? 404 : 400,
      };
    }

    const { data: topupRow, error: tErr } = await client
      .from("wallet_topups")
      .select("*")
      .eq("id", params.topupId)
      .single();
    assertDbOk(tErr, "đọc phiếu nạp sau khi duyệt");

    const topup = mapTopupFromDb(topupRow);
    const { data: walletRow, error: wErr } = await client
      .from("wallets")
      .select("*")
      .eq("profile_id", topup.profileId)
      .single();
    assertDbOk(wErr, "đọc ví sau khi duyệt bill");

    return { ok: true, topup, wallet: mapWalletFromDb(walletRow) };
  }

  return mutateLocalState((state) => {
    const topup = state.walletTopups.find((t) => t.id === params.topupId && !t.deletedAt);
    if (!topup) return { ok: false, error: "Không tìm thấy phiếu nạp ví.", status: 404 as const };
    if (topup.isSandboxCredit) {
      return {
        ok: false,
        error: "Giao dịch nạp thử mô phỏng không cần duyệt lại.",
        status: 400 as const,
      };
    }

    const prevStatus = topup.billStatus;
    const nowIso = new Date().toISOString();
    const wallet = ensureProfileWallet(state, topup.profileId);

    if (prevStatus !== "manual_verified" && params.nextStatus === "manual_verified") {
      wallet.available += topup.amount;
      wallet.updatedAt = nowIso;
      state.ledger.unshift({
        id: `led_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        profileId: topup.profileId,
        type: "wallet_topup_verified",
        text: `Admin đã duyệt bill nạp ví +${topup.amount.toLocaleString("vi-VN")}đ`,
        referenceId: topup.id,
        deltaAvailable: topup.amount,
        createdAt: nowIso,
      });
    } else if (prevStatus === "manual_verified" && params.nextStatus !== "manual_verified") {
      if (wallet.available < topup.amount) {
        return {
          ok: false,
          error:
            "Số dư khả dụng của người dùng đã thấp hơn khoản nạp nên không thể thu hồi trực tiếp.",
          status: 400 as const,
        };
      }
      wallet.available -= topup.amount;
      wallet.updatedAt = nowIso;
      state.ledger.unshift({
        id: `led_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        profileId: topup.profileId,
        type: "wallet_topup_reverted",
        text: `Admin hoàn tác duyệt bill -${topup.amount.toLocaleString("vi-VN")}đ`,
        referenceId: topup.id,
        deltaAvailable: -topup.amount,
        createdAt: nowIso,
      });
    }

    topup.billStatus = params.nextStatus;
    topup.billNote = params.billNote;
    topup.reviewedAt = nowIso;
    return { ok: true as const, topup, wallet };
  });
}

export async function requestWithdrawalAtomic(params: {
  profile: Profile;
  amount: number;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  note?: string;
}): Promise<
  | { ok: true; withdrawal: WalletWithdrawal; wallet: Wallet }
  | { ok: false; error: string; status: 400 }
> {
  const client = getSupabaseAdmin();
  if (client) {
    const withdrawalId = `wd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const { data, error } = await client.rpc("rpc_request_withdrawal", {
      p_withdrawal_id: withdrawalId,
      p_profile_id: params.profile.id,
      p_profile_name: params.profile.displayName,
      p_amount: params.amount,
      p_bank_name: params.bankName,
      p_bank_account_number: params.bankAccountNumber,
      p_bank_account_name: params.bankAccountName,
      p_note: params.note ?? "",
    });
    assertDbOk(error, "tạo lệnh rút tiền");

    const res = data as { ok: boolean; error?: string; withdrawalId?: string };
    if (!res.ok || !res.withdrawalId) {
      return { ok: false, error: res.error || "Không tạo được lệnh rút tiền.", status: 400 };
    }

    const [{ data: wdRow, error: wdErr }, { data: wRow, error: wErr }] = await Promise.all([
      client.from("wallet_withdrawals").select("*").eq("id", res.withdrawalId).single(),
      client.from("wallets").select("*").eq("profile_id", params.profile.id).single(),
    ]);
    assertDbOk(wdErr, "đọc lệnh rút vừa tạo");
    assertDbOk(wErr, "đọc ví sau khi tạo lệnh rút");

    return {
      ok: true,
      withdrawal: mapWithdrawalFromDb(wdRow),
      wallet: mapWalletFromDb(wRow),
    };
  }

  return mutateLocalState((state) => {
    try {
      const ctx: WithdrawalContext = {
        ...state,
        walletWithdrawals: state.walletWithdrawals,
      };
      ensureProfileWallet(state, params.profile.id);
      const withdrawal = requestWithdrawalInContext(ctx, {
        profile: params.profile,
        amount: params.amount,
        bankName: params.bankName,
        bankAccountNumber: params.bankAccountNumber,
        bankAccountName: params.bankAccountName,
        note: params.note,
      });
      const wallet = ensureProfileWallet(state, params.profile.id);
      return { ok: true as const, withdrawal, wallet };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : "Không thể tạo lệnh rút tiền.",
        status: 400 as const,
      };
    }
  });
}

export async function adminReviewWithdrawalAtomic(params: {
  withdrawalId: string;
  decision: "completed" | "rejected";
  adminNote: string;
}): Promise<
  | { ok: true; withdrawal: WalletWithdrawal; wallet: Wallet }
  | { ok: false; error: string; status: 400 | 404 }
> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data, error } = await client.rpc("rpc_admin_review_withdrawal", {
      p_withdrawal_id: params.withdrawalId,
      p_decision: params.decision,
      p_admin_note: params.adminNote,
    });
    assertDbOk(error, "duyệt lệnh rút tiền");

    const res = data as { ok: boolean; error?: string; status?: number };
    if (!res.ok) {
      return {
        ok: false,
        error: res.error || "Không thể xử lý lệnh rút.",
        status: res.status === 404 ? 404 : 400,
      };
    }

    const { data: wdRow, error: wdErr } = await client
      .from("wallet_withdrawals")
      .select("*")
      .eq("id", params.withdrawalId)
      .single();
    assertDbOk(wdErr, "đọc lệnh rút sau duyệt");

    const withdrawal = mapWithdrawalFromDb(wdRow);
    const { data: wRow, error: wErr } = await client
      .from("wallets")
      .select("*")
      .eq("profile_id", withdrawal.profileId)
      .single();
    assertDbOk(wErr, "đọc ví sau duyệt rút");

    return { ok: true, withdrawal, wallet: mapWalletFromDb(wRow) };
  }

  return mutateLocalState((state) => {
    try {
      const ctx: WithdrawalContext = {
        ...state,
        walletWithdrawals: state.walletWithdrawals,
      };
      const withdrawal = reviewWithdrawalInContext(ctx, {
        withdrawalId: params.withdrawalId,
        decision: params.decision,
        adminNote: params.adminNote,
      });
      const wallet = ensureProfileWallet(state, withdrawal.profileId);
      return { ok: true as const, withdrawal, wallet };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Không thể xử lý lệnh rút.";
      return {
        ok: false as const,
        error: message,
        status: message.includes("Không tìm thấy") ? (404 as const) : (400 as const),
      };
    }
  });
}

export async function settleOrderAtomic(params: {
  orderId: string;
  actorId: string;
  mode: "buyer_receive" | "admin_reconciliation";
  note?: string;
}): Promise<{ ok: true; order: Order } | { ok: false; error: string; status: 400 | 403 | 404 }> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data, error } = await client.rpc("rpc_settle_order", {
      p_order_id: params.orderId,
      p_actor_id: params.actorId,
      p_mode: params.mode,
      p_note: params.note ?? "",
      p_fee_rate: PLATFORM_FEE_RATE,
    });
    assertDbOk(error, "giải ngân đơn hàng");

    const res = data as { ok: boolean; error?: string; status?: number };
    if (!res.ok) {
      return {
        ok: false,
        error: res.error || "Không thể giải ngân đơn.",
        status: res.status === 404 ? 404 : res.status === 403 ? 403 : 400,
      };
    }

    const { data: orderRow, error: oErr } = await client
      .from("orders")
      .select("*")
      .eq("id", params.orderId)
      .single();
    assertDbOk(oErr, "đọc đơn hàng sau giải ngân");
    return { ok: true, order: mapOrderFromDb(orderRow) };
  }

  return mutateLocalState(async (state) => {
    const { receiveOrderInContext, resolveReconciliationInContext } = await import("@/lib/domain");
    try {
      const order =
        params.mode === "buyer_receive"
          ? receiveOrderInContext(state, params.orderId, params.actorId)
          : resolveReconciliationInContext(state, params.orderId, "complete", params.note ?? "");
      return { ok: true as const, order };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể giải ngân đơn.";
      return {
        ok: false as const,
        error: msg,
        status: msg.includes("Không tìm thấy")
          ? (404 as const)
          : msg.includes("Chỉ người mua")
            ? (403 as const)
            : (400 as const),
      };
    }
  });
}

export async function refundOrderAtomic(params: {
  orderId: string;
  actorId: string;
  mode:
    | "cancel_order"
    | "confirm_return"
    | "admin_reconciliation_refund"
    | "admin_dispute_waive_refund"
    | "admin_dispute_refund";
  reason?: string;
}): Promise<{ ok: true; order: Order } | { ok: false; error: string; status: 400 | 403 | 404 }> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data, error } = await client.rpc("rpc_refund_order", {
      p_order_id: params.orderId,
      p_actor_id: params.actorId,
      p_mode: params.mode,
      p_reason: params.reason ?? "",
      p_cancel_window_hours: CANCEL_WINDOW_HOURS,
    });
    assertDbOk(error, "hoàn tiền đơn hàng");

    const res = data as { ok: boolean; error?: string; status?: number };
    if (!res.ok) {
      return {
        ok: false,
        error: res.error || "Không thể hoàn tiền đơn.",
        status: res.status === 404 ? 404 : res.status === 403 ? 403 : 400,
      };
    }

    const { data: orderRow, error: oErr } = await client
      .from("orders")
      .select("*")
      .eq("id", params.orderId)
      .single();
    assertDbOk(oErr, "đọc đơn hàng sau hoàn tiền");
    return { ok: true, order: mapOrderFromDb(orderRow) };
  }

  return mutateLocalState(async (state) => {
    const {
      cancelOrderInContext,
      refundOrderHold,
      resolveReconciliationInContext,
    } = await import("@/lib/domain");
    try {
      const order = state.orders.find((o) => o.id === params.orderId && !o.deletedAt);
      if (!order) return { ok: false as const, error: "Không tìm thấy đơn hàng.", status: 404 as const };
      const nowIso = new Date().toISOString();

      if (params.mode === "cancel_order") {
        const updated = cancelOrderInContext(state, params.orderId, params.actorId, params.reason ?? "");
        return { ok: true as const, order: updated };
      }
      if (params.mode === "confirm_return") {
        if (
          params.actorId !== "__admin__" &&
          order.sellerId !== params.actorId &&
          !(order.sellerIsVirtual && order.buyerId === params.actorId)
        ) {
          return {
            ok: false as const,
            error: "Chỉ người bán nhận lại hàng mới được xác nhận.",
            status: 403 as const,
          };
        }
        if (order.status !== "return_in_transit" || !order.returnRequest) {
          return { ok: false as const, error: "Chưa có hàng trả đang chờ xác nhận.", status: 400 as const };
        }
        order.returnRequest.status = "confirmed";
        order.returnRequest.confirmedAt = nowIso;
        refundOrderHold(state, order, false, nowIso);
        return { ok: true as const, order };
      }
      if (params.mode === "admin_reconciliation_refund") {
        const updated = resolveReconciliationInContext(
          state,
          params.orderId,
          "refund",
          params.reason ?? ""
        );
        return { ok: true as const, order: updated };
      }
      if (params.mode === "admin_dispute_waive_refund") {
        const cleanReason = (params.reason ?? "").trim();
        if (!["disputed", "return_requested"].includes(order.status)) {
          return {
            ok: false as const,
            error: "Ngoại lệ không trả hàng chỉ áp dụng cho đơn đang tranh chấp/chờ trả.",
            status: 400 as const,
          };
        }
        if (!cleanReason) {
          return {
            ok: false as const,
            error: "Vui lòng ghi rõ lý do áp dụng ngoại lệ không trả hàng.",
            status: 400 as const,
          };
        }
        if (order.dispute) {
          order.dispute.status = "resolved";
          order.dispute.outcome = "refund";
          order.dispute.returnRequired = false;
          order.dispute.resolvedAt = nowIso;
        }
        if (order.returnRequest) {
          order.returnRequest.status = "waived";
          order.returnRequest.waivedAt = nowIso;
          order.returnRequest.decisionReason = cleanReason;
        }
        order.history.push({
          at: nowIso,
          text: `Admin xử lý ngoại lệ hoàn tiền không cần trả hàng: ${cleanReason}`,
        });
        refundOrderHold(state, order, false, nowIso);
        return { ok: true as const, order };
      }

      if (order.status !== "disputed" || !order.dispute) {
        return { ok: false as const, error: "Đơn không có tranh chấp đang mở.", status: 400 as const };
      }
      order.dispute.status = "resolved";
      order.dispute.outcome = "refund";
      order.dispute.resolvedAt = nowIso;
      refundOrderHold(state, order, false, nowIso);
      return { ok: true as const, order };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : "Không thể hoàn tiền đơn.",
        status: 400 as const,
      };
    }
  });
}

// ---------- CRUD đích danh từng dòng (kiểm tra lỗi đầy đủ mọi bảng) ----------

export async function createListingRecord(listing: Listing): Promise<Listing> {
  const client = getSupabaseAdmin();
  if (client) {
    const { error } = await client.from("listings").insert({
      id: listing.id,
      seller_id: listing.sellerId,
      seller_name: listing.sellerName,
      seller_is_virtual: listing.sellerIsVirtual,
      title: listing.title,
      description: listing.description,
      price: listing.price,
      category: listing.category,
      condition: listing.condition,
      district: listing.district,
      meetup_spot: listing.meetupSpot,
      negotiable: listing.negotiable,
      image_url: listing.imageUrl,
      image_urls: listing.imageUrls,
      status: listing.status,
      confirmed_at: listing.confirmedAt,
      urgent_fair: listing.urgentFair,
      allow_fair_rec: listing.allowFairRec,
      fair_dismissed_until: listing.fairDismissedUntil,
      created_at: listing.createdAt,
      updated_at: listing.updatedAt,
      deleted_at: null,
    });
    assertDbOk(error, "tạo tin đăng");
    return listing;
  }

  return mutateLocalState((state) => {
    state.listings.unshift(listing);
    return listing;
  });
}

async function releaseOffersForListingInSupabase(
  client: SupabaseClient,
  listingId: string,
  reasonText: string,
  nowIso: string
) {
  const { data: liveRows, error: readErr } = await client
    .from("offers")
    .select("*")
    .is("deleted_at", null)
    .in("status", ["pending", "countered"]);
  assertDbOk(readErr, "đọc đề nghị liên quan tin đăng");

  for (const row of liveRows ?? []) {
    const offer = mapOfferFromDb(row);
    if (!offer.listingIds.includes(listingId)) continue;
    const nextHistory = [...offer.history, { at: nowIso, text: reasonText }];
    const { error: updErr } = await client
      .from("offers")
      .update({
        status: "listing_changed",
        funding_deadline_at: null,
        updated_at: nowIso,
        history: nextHistory,
      })
      .eq("id", offer.id);
    assertDbOk(updErr, "hủy đề nghị khi tin đăng thay đổi");
  }
}

export async function updateListingRecord(params: {
  id: string;
  sellerId: string;
  body: Record<string, unknown>;
}): Promise<
  | { ok: true; listing: Listing }
  | { ok: false; error: string; status: 400 | 403 | 404 }
> {
  const applyPatch = (listing: Listing, body: Record<string, unknown>, nowIso: string) => {
    if (typeof body.title === "string") {
      const t = body.title.trim();
      if (t.length < 3 || t.length > 120) throw new Error("Tên món cần từ 3 đến 120 ký tự.");
      listing.title = t;
    }
    if (typeof body.description === "string") {
      const d = body.description.trim();
      if (d.length < 5 || d.length > 2000) throw new Error("Mô tả cần từ 5 đến 2000 ký tự.");
      listing.description = d;
    }
    if (body.price !== undefined) {
      listing.price = validatePositiveVnd(Number(body.price));
    }
    if (body.category !== undefined) {
      listing.category = normalizeCategory(body.category);
    }
    if (body.condition !== undefined) {
      listing.condition = normalizeCondition(body.condition);
    }
    if (body.district !== undefined) {
      listing.district = normalizeDistrict(body.district);
    }
    if (typeof body.meetupSpot === "string") {
      listing.meetupSpot = body.meetupSpot.trim().slice(0, 120);
    }
    if (body.negotiable !== undefined) {
      listing.negotiable = Boolean(body.negotiable);
    }
    if (body.status === "available" || body.status === "stopped") {
      listing.status = body.status;
    }
    listing.updatedAt = nowIso;
  };

  const client = getSupabaseAdmin();
  if (client) {
    const { data: row, error } = await client
      .from("listings")
      .select("*")
      .eq("id", params.id)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(error, "đọc tin đăng");
    if (!row) return { ok: false, error: "Không tìm thấy món.", status: 404 };

    const listing = mapListingFromDb(row);
    if (listing.sellerId !== params.sellerId) {
      return { ok: false, error: "Chỉ chủ bài mới được chỉnh sửa món này.", status: 403 };
    }
    if (listing.status === "reserved" || listing.status === "sold") {
      return { ok: false, error: "Không thể sửa món đang có đơn hoặc đã bán.", status: 400 };
    }

    const nowIso = new Date().toISOString();
    applyPatch(listing, params.body, nowIso);

    const { error: updErr } = await client
      .from("listings")
      .update({
        title: listing.title,
        description: listing.description,
        price: listing.price,
        category: listing.category,
        condition: listing.condition,
        district: listing.district,
        meetup_spot: listing.meetupSpot,
        negotiable: listing.negotiable,
        status: listing.status,
        updated_at: listing.updatedAt,
      })
      .eq("id", listing.id);
    assertDbOk(updErr, "cập nhật tin đăng");

    await releaseOffersForListingInSupabase(
      client,
      listing.id,
      "Chủ món vừa cập nhật hoặc ngừng tin đăng; hoàn tiền giữ về ví người mua.",
      nowIso
    );
    return { ok: true, listing };
  }

  return mutateLocalState((state) => {
    const listing = state.listings.find((l) => l.id === params.id && !l.deletedAt);
    if (!listing) return { ok: false as const, error: "Không tìm thấy món.", status: 404 as const };
    if (listing.sellerId !== params.sellerId) {
      return { ok: false as const, error: "Chỉ chủ bài mới được chỉnh sửa món này.", status: 403 as const };
    }
    if (listing.status === "reserved" || listing.status === "sold") {
      return { ok: false as const, error: "Không thể sửa món đang có đơn hoặc đã bán.", status: 400 as const };
    }
    const nowIso = new Date().toISOString();
    applyPatch(listing, params.body, nowIso);

    for (const offer of state.offers) {
      if (!offer.deletedAt && isLiveOffer(offer) && offer.listingIds.includes(listing.id)) {
        releaseOfferHold(
          state,
          offer,
          "listing_changed",
          "Chủ món vừa cập nhật hoặc ngừng tin đăng; hoàn tiền giữ về ví người mua.",
          nowIso
        );
      }
    }
    return { ok: true as const, listing };
  });
}

export async function confirmListingStockRecord(
  id: string,
  sellerId: string
): Promise<
  | { ok: true; listing: Listing }
  | { ok: false; error: string; status: 400 | 403 | 404 }
> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data: row, error } = await client
      .from("listings")
      .select("*")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(error, "đọc tin đăng");
    if (!row) return { ok: false, error: "Không tìm thấy món.", status: 404 };
    const listing = mapListingFromDb(row);
    if (listing.sellerId !== sellerId) {
      return { ok: false, error: "Chỉ chủ món mới được xác nhận còn hàng.", status: 403 };
    }
    if (listing.status !== "available") {
      return { ok: false, error: "Chỉ xác nhận còn hàng với món đang mở bán.", status: 400 };
    }
    const nowIso = new Date().toISOString();
    const { error: updErr } = await client
      .from("listings")
      .update({ confirmed_at: nowIso, updated_at: nowIso })
      .eq("id", id);
    assertDbOk(updErr, "xác nhận còn hàng");
    listing.confirmedAt = nowIso;
    listing.updatedAt = nowIso;
    return { ok: true, listing };
  }

  return mutateLocalState((state) => {
    const listing = state.listings.find((l) => l.id === id && !l.deletedAt);
    if (!listing) return { ok: false as const, error: "Không tìm thấy món.", status: 404 as const };
    if (listing.sellerId !== sellerId) {
      return { ok: false as const, error: "Chỉ chủ món mới được xác nhận còn hàng.", status: 403 as const };
    }
    if (listing.status !== "available") {
      return { ok: false as const, error: "Chỉ xác nhận còn hàng với món đang mở bán.", status: 400 as const };
    }
    const nowIso = new Date().toISOString();
    listing.confirmedAt = nowIso;
    listing.updatedAt = nowIso;
    return { ok: true as const, listing };
  });
}

export async function updateListingFairRecord(params: {
  listingId: string;
  sellerId: string;
  action: string;
  urgentFair?: boolean;
  allowFairRec?: boolean;
}): Promise<
  | { ok: true; listing: Listing }
  | { ok: false; error: string; status: 400 | 403 | 404 }
> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data: row, error } = await client
      .from("listings")
      .select("*")
      .eq("id", params.listingId)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(error, "đọc tin đăng");
    if (!row) return { ok: false, error: "Không tìm thấy món.", status: 404 };
    const listing = mapListingFromDb(row);
    if (listing.sellerId !== params.sellerId) {
      return {
        ok: false,
        error: "Chỉ chủ món mới được chỉnh tùy chọn Tối nay lên kệ.",
        status: 403,
      };
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    if (params.action === "dismiss") {
      listing.fairDismissedUntil = new Date(nowMs + 7 * 86_400_000).toISOString();
    } else {
      listing.urgentFair = Boolean(params.urgentFair);
      listing.allowFairRec = params.allowFairRec !== false;
      if (!listing.allowFairRec) listing.fairDismissedUntil = null;
    }
    listing.updatedAt = nowIso;

    const { error: updErr } = await client
      .from("listings")
      .update({
        urgent_fair: listing.urgentFair,
        allow_fair_rec: listing.allowFairRec,
        fair_dismissed_until: listing.fairDismissedUntil,
        updated_at: listing.updatedAt,
      })
      .eq("id", listing.id);
    assertDbOk(updErr, "cập nhật tùy chọn phiên chợ");
    return { ok: true, listing };
  }

  return mutateLocalState((state) => {
    const listing = state.listings.find((l) => l.id === params.listingId && !l.deletedAt);
    if (!listing) return { ok: false as const, error: "Không tìm thấy món.", status: 404 as const };
    if (listing.sellerId !== params.sellerId) {
      return {
        ok: false as const,
        error: "Chỉ chủ món mới được chỉnh tùy chọn Tối nay lên kệ.",
        status: 403 as const,
      };
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    if (params.action === "dismiss") {
      listing.fairDismissedUntil = new Date(nowMs + 7 * 86_400_000).toISOString();
    } else {
      listing.urgentFair = Boolean(params.urgentFair);
      listing.allowFairRec = params.allowFairRec !== false;
      if (!listing.allowFairRec) listing.fairDismissedUntil = null;
    }
    listing.updatedAt = nowIso;
    return { ok: true as const, listing };
  });
}

export async function softDeleteListingRecord(
  id: string,
  sellerId: string
): Promise<{ ok: true } | { ok: false; error: string; status: 400 | 403 | 404 }> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data: row, error } = await client
      .from("listings")
      .select("*")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(error, "đọc tin đăng");
    if (!row) return { ok: false, error: "Không tìm thấy món.", status: 404 };
    const listing = mapListingFromDb(row);
    if (listing.sellerId !== sellerId) {
      return { ok: false, error: "Chỉ chủ bài mới được xóa món này.", status: 403 };
    }
    if (listing.status === "reserved") {
      return { ok: false, error: "Món đang giữ trong đơn hàng, không thể xóa.", status: 400 };
    }

    const nowIso = new Date().toISOString();
    await releaseOffersForListingInSupabase(
      client,
      listing.id,
      "Tin đăng đã bị gỡ; hoàn tiền giữ về ví người mua.",
      nowIso
    );

    const { error: delErr } = await client
      .from("listings")
      .update({ deleted_at: nowIso, updated_at: nowIso })
      .eq("id", id);
    assertDbOk(delErr, "xóa tin đăng");
    return { ok: true };
  }

  return mutateLocalState((state) => {
    const listing = state.listings.find((l) => l.id === id && !l.deletedAt);
    if (!listing) return { ok: false as const, error: "Không tìm thấy món.", status: 404 as const };
    if (listing.sellerId !== sellerId) {
      return { ok: false as const, error: "Chỉ chủ bài mới được xóa món này.", status: 403 as const };
    }
    if (listing.status === "reserved") {
      return { ok: false as const, error: "Món đang giữ trong đơn hàng, không thể xóa.", status: 400 as const };
    }
    const nowIso = new Date().toISOString();
    for (const offer of state.offers) {
      if (!offer.deletedAt && isLiveOffer(offer) && offer.listingIds.includes(listing.id)) {
        releaseOfferHold(
          state,
          offer,
          "listing_changed",
          "Tin đăng đã bị gỡ; hoàn tiền giữ về ví người mua.",
          nowIso
        );
      }
    }
    listing.deletedAt = nowIso;
    listing.updatedAt = nowIso;
    return { ok: true as const };
  });
}

export async function toggleSavedListingRecord(
  profileId: string,
  listingId: string
): Promise<{ ok: true; saved: boolean } | { ok: false; error: string; status: 404 }> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data: item, error: lErr } = await client
      .from("listings")
      .select("id")
      .eq("id", listingId)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(lErr, "kiểm tra món lưu");
    if (!item) return { ok: false, error: "Không tìm thấy món.", status: 404 };

    const { data: existing, error: sErr } = await client
      .from("saved_listings")
      .select("*")
      .eq("profile_id", profileId)
      .eq("listing_id", listingId)
      .maybeSingle();
    assertDbOk(sErr, "kiểm tra trạng thái lưu món");

    const nowIso = new Date().toISOString();
    if (existing) {
      const nextDeletedAt = existing.deleted_at ? null : nowIso;
      const { error: uErr } = await client
        .from("saved_listings")
        .update({ deleted_at: nextDeletedAt })
        .eq("profile_id", profileId)
        .eq("listing_id", listingId);
      assertDbOk(uErr, "cập nhật danh sách lưu");
      return { ok: true, saved: nextDeletedAt === null };
    }

    const { error: iErr } = await client.from("saved_listings").insert({
      profile_id: profileId,
      listing_id: listingId,
      created_at: nowIso,
      deleted_at: null,
    });
    assertDbOk(iErr, "lưu món");
    return { ok: true, saved: true };
  }

  return mutateLocalState((state) => {
    const listing = state.listings.find((l) => l.id === listingId && !l.deletedAt);
    if (!listing) return { ok: false as const, error: "Không tìm thấy món.", status: 404 as const };

    const nowIso = new Date().toISOString();
    const existing = state.savedListings.find(
      (s) => s.profileId === profileId && s.listingId === listingId
    );
    if (existing) {
      existing.deletedAt = existing.deletedAt ? null : nowIso;
      return { ok: true as const, saved: existing.deletedAt === null };
    }
    state.savedListings.push({
      profileId,
      listingId,
      createdAt: nowIso,
      deletedAt: null,
    });
    return { ok: true as const, saved: true };
  });
}

export async function createWantedRecord(post: WantedPost): Promise<WantedPost> {
  const client = getSupabaseAdmin();
  if (client) {
    const { error } = await client.from("wanted_posts").insert({
      id: post.id,
      poster_id: post.posterId,
      poster_name: post.posterName,
      title: post.title,
      description: post.description,
      budget: post.budget,
      district: post.district,
      meetup_spot: post.meetupSpot,
      image_url: post.imageUrl,
      status: post.status,
      created_at: post.createdAt,
      updated_at: post.updatedAt,
      deleted_at: null,
    });
    assertDbOk(error, "tạo tin cần mua");
    return post;
  }

  return mutateLocalState((state) => {
    state.wantedPosts.unshift(post);
    return post;
  });
}

export async function updateWantedRecord(params: {
  id: string;
  posterId: string;
  body: Record<string, unknown>;
  removeImage: boolean;
  uploadedImageUrl?: string;
}): Promise<
  | { ok: true; wantedPost: WantedPost }
  | { ok: false; error: string; status: 400 | 403 | 404 }
> {
  const applyPatch = (post: WantedPost) => {
    if (typeof params.body.title === "string") {
      const t = params.body.title.trim();
      if (t.length < 3 || t.length > 120) throw new Error("Tiêu đề cần từ 3 đến 120 ký tự.");
      post.title = t;
    }
    if (typeof params.body.description === "string") {
      const d = params.body.description.trim();
      if (d.length < 5 || d.length > 1500) throw new Error("Mô tả cần từ 5 đến 1500 ký tự.");
      post.description = d;
    }
    if (params.body.budget !== undefined) {
      post.budget = validatePositiveVnd(Number(params.body.budget));
    }
    if (params.body.district !== undefined) {
      post.district = normalizeDistrict(params.body.district);
    }
    if (typeof params.body.meetupSpot === "string") {
      post.meetupSpot = params.body.meetupSpot.trim().slice(0, 120);
    }
    if (params.removeImage) post.imageUrl = "";
    else if (params.uploadedImageUrl !== undefined) post.imageUrl = params.uploadedImageUrl;
    if (params.body.status === "open" || params.body.status === "closed") {
      post.status = params.body.status;
    }
    post.updatedAt = new Date().toISOString();
  };

  const client = getSupabaseAdmin();
  if (client) {
    const { data: row, error } = await client
      .from("wanted_posts")
      .select("*")
      .eq("id", params.id)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(error, "đọc tin cần mua");
    if (!row) return { ok: false, error: "Không tìm thấy tin cần mua.", status: 404 };
    const post = mapWantedFromDb(row);
    if (post.posterId !== params.posterId) {
      return { ok: false, error: "Chỉ người đăng mới được sửa tin cần mua.", status: 403 };
    }
    applyPatch(post);

    const { error: updErr } = await client
      .from("wanted_posts")
      .update({
        title: post.title,
        description: post.description,
        budget: post.budget,
        district: post.district,
        meetup_spot: post.meetupSpot,
        image_url: post.imageUrl,
        status: post.status,
        updated_at: post.updatedAt,
      })
      .eq("id", post.id);
    assertDbOk(updErr, "cập nhật tin cần mua");
    return { ok: true, wantedPost: post };
  }

  return mutateLocalState((state) => {
    const post = state.wantedPosts.find((w) => w.id === params.id && !w.deletedAt);
    if (!post) return { ok: false as const, error: "Không tìm thấy tin cần mua.", status: 404 as const };
    if (post.posterId !== params.posterId) {
      return { ok: false as const, error: "Chỉ người đăng mới được sửa tin cần mua.", status: 403 as const };
    }
    applyPatch(post);
    return { ok: true as const, wantedPost: post };
  });
}

export async function softDeleteWantedRecord(
  id: string,
  posterId: string
): Promise<{ ok: true } | { ok: false; error: string; status: 403 | 404 }> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data: row, error } = await client
      .from("wanted_posts")
      .select("id, poster_id")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(error, "đọc tin cần mua");
    if (!row) return { ok: false, error: "Không tìm thấy tin cần mua.", status: 404 };
    if (String(row.poster_id) !== posterId) {
      return { ok: false, error: "Chỉ người đăng mới được xóa tin cần mua.", status: 403 };
    }
    const nowIso = new Date().toISOString();
    const { error: delErr } = await client
      .from("wanted_posts")
      .update({ deleted_at: nowIso, updated_at: nowIso })
      .eq("id", id);
    assertDbOk(delErr, "xóa tin cần mua");
    return { ok: true };
  }

  return mutateLocalState((state) => {
    const post = state.wantedPosts.find((w) => w.id === id && !w.deletedAt);
    if (!post) return { ok: false as const, error: "Không tìm thấy tin cần mua.", status: 404 as const };
    if (post.posterId !== posterId) {
      return { ok: false as const, error: "Chỉ người đăng mới được xóa tin cần mua.", status: 403 as const };
    }
    post.deletedAt = new Date().toISOString();
    return { ok: true as const };
  });
}

export async function createMessageRecord(params: {
  listingId: string | null;
  wantedId: string | null;
  peerId: string;
  currentUser: Profile;
  text: string;
  imageUrl: string;
  asVirtualSenderId: string | null;
}): Promise<{ ok: true; message: ChatMessage } | { ok: false; error: string; status: 400 | 404 }> {
  const client = getSupabaseAdmin();
  if (client) {
    let resolvedPeerId = params.peerId;
    if (params.listingId) {
      const { data: item, error: lErr } = await client
        .from("listings")
        .select("id, seller_id")
        .eq("id", params.listingId)
        .is("deleted_at", null)
        .maybeSingle();
      assertDbOk(lErr, "kiểm tra món khi gửi tin nhắn");
      if (!item) return { ok: false, error: "Không tìm thấy món này.", status: 404 };
      const sellerId = String(item.seller_id);
      if (!params.asVirtualSenderId && sellerId === params.currentUser.id && !resolvedPeerId) {
        return { ok: false, error: "Không thể tự nhắn tin với chính mình.", status: 400 };
      }
      if (!resolvedPeerId) resolvedPeerId = sellerId;
    }

    if (params.wantedId) {
      const { data: post, error: wErr } = await client
        .from("wanted_posts")
        .select("id, poster_id")
        .eq("id", params.wantedId)
        .is("deleted_at", null)
        .maybeSingle();
      assertDbOk(wErr, "kiểm tra tin cần mua khi gửi tin nhắn");
      if (!post) return { ok: false, error: "Không tìm thấy tin cần mua.", status: 404 };
      const posterId = String(post.poster_id);
      if (!params.asVirtualSenderId && posterId === params.currentUser.id && !resolvedPeerId) {
        return { ok: false, error: "Không thể tự nhắn tin cho tin của chính mình.", status: 400 };
      }
      if (!resolvedPeerId) resolvedPeerId = posterId;
    }

    let sender = params.currentUser;
    let isVirtual = false;
    if (params.asVirtualSenderId) {
      const vProfile = await findProfileById(params.asVirtualSenderId);
      if (!vProfile || !vProfile.isVirtual) {
        return { ok: false, error: "Đối tác ảo không hợp lệ.", status: 400 };
      }
      sender = vProfile;
      isVirtual = true;
    } else if (resolvedPeerId === params.currentUser.id) {
      return { ok: false, error: "Không thể tự gửi tin cho chính mình.", status: 400 };
    }

    const msg: ChatMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      listingId: params.listingId,
      wantedId: params.wantedId,
      peerId: resolvedPeerId,
      senderId: sender.id,
      senderName: sender.displayName,
      senderIsVirtual: isVirtual,
      text: params.text,
      imageUrl: params.imageUrl,
      createdAt: new Date().toISOString(),
      deletedAt: null,
    };

    const { error: mErr } = await client.from("messages").insert({
      id: msg.id,
      listing_id: msg.listingId,
      wanted_id: msg.wantedId,
      peer_id: msg.peerId,
      sender_id: msg.senderId,
      sender_name: msg.senderName,
      sender_is_virtual: msg.senderIsVirtual,
      text: msg.text,
      image_url: msg.imageUrl,
      created_at: msg.createdAt,
      deleted_at: null,
    });
    assertDbOk(mErr, "lưu tin nhắn");
    return { ok: true, message: msg };
  }

  return mutateLocalState((state) => {
    let resolvedPeerId = params.peerId;
    if (params.listingId) {
      const item = state.listings.find((l) => l.id === params.listingId && !l.deletedAt);
      if (!item) return { ok: false as const, error: "Không tìm thấy món này.", status: 404 as const };
      if (!params.asVirtualSenderId && item.sellerId === params.currentUser.id && !resolvedPeerId) {
        return { ok: false as const, error: "Không thể tự nhắn tin với chính mình.", status: 400 as const };
      }
      if (!resolvedPeerId) resolvedPeerId = item.sellerId;
    }
    if (params.wantedId) {
      const post = state.wantedPosts.find((w) => w.id === params.wantedId && !w.deletedAt);
      if (!post) return { ok: false as const, error: "Không tìm thấy tin cần mua.", status: 404 as const };
      if (!params.asVirtualSenderId && post.posterId === params.currentUser.id && !resolvedPeerId) {
        return { ok: false as const, error: "Không thể tự nhắn tin cho tin của chính mình.", status: 400 as const };
      }
      if (!resolvedPeerId) resolvedPeerId = post.posterId;
    }

    let sender = params.currentUser;
    let isVirtual = false;
    if (params.asVirtualSenderId) {
      const vProfile = state.profiles.find(
        (p) => p.id === params.asVirtualSenderId && p.isVirtual && !p.deletedAt
      );
      if (!vProfile) {
        return { ok: false as const, error: "Đối tác ảo không hợp lệ.", status: 400 as const };
      }
      sender = vProfile;
      isVirtual = true;
    } else if (resolvedPeerId === params.currentUser.id) {
      return { ok: false as const, error: "Không thể tự gửi tin cho chính mình.", status: 400 as const };
    }

    const msg: ChatMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      listingId: params.listingId,
      wantedId: params.wantedId,
      peerId: resolvedPeerId,
      senderId: sender.id,
      senderName: sender.displayName,
      senderIsVirtual: isVirtual,
      text: params.text,
      imageUrl: params.imageUrl,
      createdAt: new Date().toISOString(),
      deletedAt: null,
    };
    state.messages.push(msg);
    return { ok: true as const, message: msg };
  });
}

export async function createOfferRecord(params: {
  buyer: Profile;
  listingIds: string[];
  amount: number;
}): Promise<{ ok: true; offer: Offer; shortfall: number } | { ok: false; error: string; status: 400 }> {
  const client = getSupabaseAdmin();
  if (client) {
    await reconcileExpiredOffersAtomic();
    const uniqueIds = Array.from(new Set(params.listingIds.filter(Boolean)));
    if (uniqueIds.length === 0 || uniqueIds.length > 50) {
      return { ok: false, error: "Cần chọn ít nhất 1 món hợp lệ để gửi đề nghị.", status: 400 };
    }

    const [listingsRes, walletRes, liveOffersRes] = await Promise.all([
      client.from("listings").select("*").in("id", uniqueIds).is("deleted_at", null),
      client.from("wallets").select("*").eq("profile_id", params.buyer.id).maybeSingle(),
      client
        .from("offers")
        .select("*")
        .eq("buyer_id", params.buyer.id)
        .in("status", ["pending", "countered"])
        .is("deleted_at", null),
    ]);
    assertDbOk(listingsRes.error, "đọc món cho đề nghị");
    assertDbOk(walletRes.error, "đọc ví người mua");
    assertDbOk(liveOffersRes.error, "kiểm tra đề nghị trùng");

    const listings = (listingsRes.data ?? []).map(mapListingFromDb);
    const wallet = walletRes.data
      ? mapWalletFromDb(walletRes.data)
      : createDefaultWallet(params.buyer.id, 0, new Date().toISOString());

    const tempCtx = {
      profiles: [params.buyer],
      wallets: [wallet],
      listings,
      offers: (liveOffersRes.data ?? []).map(mapOfferFromDb),
      orders: [],
      ledger: [],
    };
    const offer = createOfferInContext(tempCtx, params);

    const { error: insErr } = await client.from("offers").insert({
      id: offer.id,
      buyer_id: offer.buyerId,
      buyer_name: offer.buyerName,
      seller_id: offer.sellerId,
      seller_name: offer.sellerName,
      listing_ids: offer.listingIds,
      primary_listing_id: offer.primaryListingId,
      amount: offer.amount,
      counter_amount: offer.counterAmount,
      status: offer.status,
      withdraw_reason: offer.withdrawReason,
      order_id: offer.orderId,
      snapshots: offer.snapshots,
      funding_deadline_at: offer.fundingDeadlineAt ?? null,
      expires_at: offer.expiresAt,
      history: offer.history,
      created_at: offer.createdAt,
      updated_at: offer.updatedAt,
      deleted_at: null,
    });
    assertDbOk(insErr, "lưu đề nghị giá");
    return {
      ok: true,
      offer,
      shortfall: Math.max(0, offer.amount - wallet.available),
    };
  }

  return mutateLocalState((state) => {
    const wallet = ensureProfileWallet(state, params.buyer.id);
    const offer = createOfferInContext(state, params);
    return {
      ok: true as const,
      offer,
      shortfall: Math.max(0, offer.amount - wallet.available),
    };
  });
}

export async function counterOfferRecord(params: {
  offerId: string;
  sellerId: string;
  amount: number;
}): Promise<{ ok: true; offer: Offer } | { ok: false; error: string; status: 400 | 404 }> {
  const client = getSupabaseAdmin();
  if (client) {
    await reconcileExpiredOffersAtomic();
    const { data: row, error: oErr } = await client
      .from("offers")
      .select("*")
      .eq("id", params.offerId)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(oErr, "đọc đề nghị");
    if (!row) return { ok: false, error: "Không tìm thấy đề nghị.", status: 404 };

    const offer = mapOfferFromDb(row);
    const { data: wRow, error: wErr } = await client
      .from("wallets")
      .select("*")
      .eq("profile_id", offer.buyerId)
      .maybeSingle();
    assertDbOk(wErr, "đọc ví người mua");

    const wallet = wRow
      ? mapWalletFromDb(wRow)
      : createDefaultWallet(offer.buyerId, 0, new Date().toISOString());

    const updated = counterOfferInContext(
      {
        profiles: [],
        wallets: [wallet],
        listings: [],
        offers: [offer],
        orders: [],
        ledger: [],
      },
      params.offerId,
      params.sellerId,
      params.amount
    );

    const { error: uErr } = await client
      .from("offers")
      .update({
        counter_amount: updated.counterAmount,
        status: updated.status,
        funding_deadline_at: updated.fundingDeadlineAt ?? null,
        updated_at: updated.updatedAt,
        history: updated.history,
      })
      .eq("id", updated.id);
    assertDbOk(uErr, "cập nhật đề nghị giá lại");
    return { ok: true, offer: updated };
  }

  return mutateLocalState((state) => {
    const offer = counterOfferInContext(state, params.offerId, params.sellerId, params.amount);
    return { ok: true as const, offer };
  });
}

export async function withdrawOrRejectOfferRecord(params: {
  offerId: string;
  actorId: string;
  mode: "withdraw" | "reject" | "decline_counter";
  reason?: string;
}): Promise<{ ok: true; offer: Offer } | { ok: false; error: string; status: 400 | 404 }> {
  const client = getSupabaseAdmin();
  if (client) {
    await reconcileExpiredOffersAtomic();
    const { data: row, error: oErr } = await client
      .from("offers")
      .select("*")
      .eq("id", params.offerId)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(oErr, "đọc đề nghị");
    if (!row) return { ok: false, error: "Không tìm thấy đề nghị.", status: 404 };

    const offer = mapOfferFromDb(row);
    const { data: wRow, error: wErr } = await client
      .from("wallets")
      .select("*")
      .eq("profile_id", offer.buyerId)
      .maybeSingle();
    assertDbOk(wErr, "đọc ví người mua");

    const wallet = wRow
      ? mapWalletFromDb(wRow)
      : createDefaultWallet(offer.buyerId, 0, new Date().toISOString());
    const tempLedger: LedgerEntry[] = [];

    const updated = withdrawOrRejectOfferInContext(
      {
        profiles: [],
        wallets: [wallet],
        listings: [],
        offers: [offer],
        orders: [],
        ledger: tempLedger,
      },
      params.offerId,
      params.actorId,
      params.mode,
      params.reason
    );

    const { error: uErr } = await client
      .from("offers")
      .update({
        status: updated.status,
        counter_amount: updated.counterAmount,
        withdraw_reason: updated.withdrawReason,
        funding_deadline_at: updated.fundingDeadlineAt ?? null,
        updated_at: updated.updatedAt,
        history: updated.history,
      })
      .eq("id", updated.id);
    assertDbOk(uErr, "cập nhật trạng thái đề nghị");

    if (tempLedger.length > 0) {
      const { error: wUpdErr } = await client
        .from("wallets")
        .update({
          held_offers: wallet.heldOffers,
          available: wallet.available,
          updated_at: wallet.updatedAt,
        })
        .eq("profile_id", wallet.profileId);
      assertDbOk(wUpdErr, "cập nhật hoàn giữ đề nghị");

      const { error: lErr } = await client.from("ledger_entries").insert(
        tempLedger.map((l) => ({
          id: l.id,
          profile_id: l.profileId,
          type: l.type,
          text: l.text,
          reference_id: l.referenceId,
          delta_available: l.deltaAvailable,
          created_at: l.createdAt,
        }))
      );
      assertDbOk(lErr, "ghi sổ hoàn đề nghị");
    }

    return { ok: true, offer: updated };
  }

  return mutateLocalState((state) => {
    const offer = withdrawOrRejectOfferInContext(
      state,
      params.offerId,
      params.actorId,
      params.mode,
      params.reason
    );
    return { ok: true as const, offer };
  });
}

export async function mutateOrderNonFinancialRecord(params: {
  orderId: string;
  actorId: string;
  action:
    | "confirm_buy"
    | "set_delivery"
    | "ship_order"
    | "virtual_ship"
    | "open_dispute"
    | "request_reconciliation"
    | "request_return"
    | "mark_returned"
    | "admin_approve_return"
    | "admin_reopen_dispute";
  actorName?: string;
  delivery?: {
    method: DeliveryMethod;
    meetupSpot?: string;
    meetupTime?: string;
    senderAddress?: string;
    recipientAddress?: string;
    payer?: ShippingPayer;
    agreedInChat?: boolean;
  };
  handoverImageUrl?: string;
  reason?: string;
}): Promise<{ ok: true; order: Order } | { ok: false; error: string; status: 400 | 403 | 404 }> {
  const applyOrderMutation = (
    order: Order,
    stateForDomain?: AppDatabaseState
  ): { ok: true; order: Order } | { ok: false; error: string; status: 400 | 403 } => {
    const nowIso = new Date().toISOString();
    const ctx = stateForDomain ?? {
      profiles: [],
      wallets: [],
      listings: [],
      offers: [],
      orders: [order],
      ledger: [],
    };

    switch (params.action) {
      case "confirm_buy":
        return { ok: true, order: confirmBuyInContext(ctx, params.orderId, params.actorId) };
      case "set_delivery":
        return {
          ok: true,
          order: setOrderDeliveryInContext(ctx, {
            orderId: params.orderId,
            actorId: params.actorId,
            method: params.delivery!.method,
            meetupSpot: params.delivery?.meetupSpot,
            meetupTime: params.delivery?.meetupTime,
            senderAddress: params.delivery?.senderAddress,
            recipientAddress: params.delivery?.recipientAddress,
            payer: params.delivery?.payer,
            agreedInChat: params.delivery?.agreedInChat,
          }),
        };
      case "ship_order":
        return {
          ok: true,
          order: shipOrderInContext(
            ctx,
            params.orderId,
            params.actorId,
            params.handoverImageUrl ?? "",
            false
          ),
        };
      case "virtual_ship":
        if (order.buyerId !== params.actorId) {
          return {
            ok: false,
            error: "Chỉ người mua đơn đối tác ảo mới bấm bước mô phỏng này.",
            status: 403,
          };
        }
        return {
          ok: true,
          order: shipOrderInContext(
            ctx,
            params.orderId,
            params.actorId,
            params.handoverImageUrl || "/virtual-handover.svg",
            true
          ),
        };
      case "open_dispute":
        return {
          ok: true,
          order: openDisputeInContext(ctx, params.orderId, params.actorId, params.reason ?? ""),
        };
      case "request_reconciliation":
        return {
          ok: true,
          order: requestReconciliationInContext(
            ctx,
            params.orderId,
            params.actorId,
            params.actorName ?? "",
            params.reason ?? ""
          ),
        };
      case "request_return": {
        if (order.buyerId !== params.actorId) {
          return { ok: false, error: "Chỉ người mua mới được yêu cầu trả hàng.", status: 403 };
        }
        if (order.status !== "shipped") {
          return {
            ok: false,
            error: "Chỉ yêu cầu trả hàng khi đơn đã bàn giao và chưa hoàn tất.",
            status: 400,
          };
        }
        const reason = (params.reason ?? "").trim();
        if (!reason) return { ok: false, error: "Vui lòng nhập lý do trả hàng.", status: 400 };
        order.status = "return_requested";
        order.returnRequest = { reason, status: "requested", requestedAt: nowIso };
        order.updatedAt = nowIso;
        order.history.push({
          at: nowIso,
          text: `Người mua yêu cầu hoàn hàng (${reason}); tạm khóa giải ngân.`,
        });
        return { ok: true, order };
      }
      case "mark_returned": {
        if (order.buyerId !== params.actorId) {
          return { ok: false, error: "Chỉ người mua mới xác nhận đã gửi trả.", status: 403 };
        }
        if (order.status !== "return_approved" || !order.returnRequest) {
          return { ok: false, error: "Yêu cầu trả hàng chưa được duyệt.", status: 400 };
        }
        order.status = "return_in_transit";
        order.returnRequest.status = "in_transit";
        order.returnRequest.returnedAt = nowIso;
        order.updatedAt = nowIso;
        order.history.push({
          at: nowIso,
          text: "Người mua đã bàn giao trả hàng; chờ người bán/admin xác nhận nhận lại.",
        });
        return { ok: true, order };
      }
      case "admin_approve_return": {
        if (order.status !== "return_requested" || !order.returnRequest) {
          return {
            ok: false,
            error: "Đơn không ở trạng thái chờ duyệt trả hàng.",
            status: 400,
          };
        }
        order.status = "return_approved";
        order.returnRequest.status = "approved";
        order.returnRequest.approvedAt = nowIso;
        order.updatedAt = nowIso;
        order.history.push({
          at: nowIso,
          text: "Admin duyệt yêu cầu trả hàng; chờ người mua gửi trả và xác nhận nhận lại.",
        });
        return { ok: true, order };
      }
      case "admin_reopen_dispute": {
        if (order.status !== "disputed" || !order.dispute) {
          return { ok: false, error: "Đơn không có tranh chấp đang mở.", status: 400 };
        }
        order.dispute.status = "resolved";
        order.dispute.outcome = "complete";
        order.dispute.resolvedAt = nowIso;
        order.status = order.previousStatus ?? "ready";
        order.updatedAt = nowIso;
        order.history.push({
          at: nowIso,
          text: "Admin xử lý xong tranh chấp; mở lại luồng để người mua tự xác nhận nhận hàng (chưa giải ngân tự động).",
        });
        return { ok: true, order };
      }
    }
  };

  const client = getSupabaseAdmin();
  if (client) {
    const { data: row, error } = await client
      .from("orders")
      .select("*")
      .eq("id", params.orderId)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(error, "đọc đơn hàng");
    if (!row) return { ok: false, error: "Không tìm thấy đơn hàng.", status: 404 };

    const order = mapOrderFromDb(row);
    const outcome = applyOrderMutation(order);
    if (!outcome.ok) {
      return outcome;
    }

    const updated = outcome.order;
    const { error: uErr } = await client
      .from("orders")
      .update({
        status: updated.status,
        previous_status: updated.previousStatus,
        buy_confirmed_at: updated.buyConfirmedAt,
        shipped_at: updated.shippedAt,
        handover_image_url: updated.handoverImageUrl,
        delivery: updated.delivery,
        dispute: updated.dispute,
        return_request: updated.returnRequest,
        history: updated.history,
        updated_at: updated.updatedAt,
      })
      .eq("id", updated.id);
    assertDbOk(uErr, "cập nhật đơn hàng");
    return { ok: true, order: updated };
  }

  return mutateLocalState((state) => {
    const order = state.orders.find((o) => o.id === params.orderId && !o.deletedAt);
    if (!order) return { ok: false as const, error: "Không tìm thấy đơn hàng.", status: 404 as const };
    const outcome = applyOrderMutation(order, state);
    if (!outcome.ok) {
      return outcome;
    }
    return { ok: true as const, order: outcome.order };
  });
}

export async function adminTransitionDisputeToReturnApproved(
  orderId: string
): Promise<{ ok: true; order: Order } | { ok: false; error: string; status: 400 | 404 }> {
  const client = getSupabaseAdmin();
  if (client) {
    const { data: row, error } = await client
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .is("deleted_at", null)
      .maybeSingle();
    assertDbOk(error, "đọc đơn hàng tranh chấp");
    if (!row) return { ok: false, error: "Không tìm thấy đơn hàng.", status: 404 };
    const order = mapOrderFromDb(row);
    if (order.status !== "disputed" || !order.dispute) {
      return { ok: false, error: "Đơn không có tranh chấp đang mở.", status: 400 };
    }
    const nowIso = new Date().toISOString();
    order.dispute.status = "resolved";
    order.dispute.outcome = "refund";
    order.dispute.resolvedAt = nowIso;
    order.status = "return_approved";
    order.returnRequest = {
      reason: order.dispute.reason,
      status: "approved",
      requestedAt: nowIso,
      approvedAt: nowIso,
    };
    order.updatedAt = nowIso;
    order.history.push({
      at: nowIso,
      text: "Admin duyệt hoàn tiền sau khi trả hàng; chờ người mua gửi lại món.",
    });

    const { error: uErr } = await client
      .from("orders")
      .update({
        status: order.status,
        dispute: order.dispute,
        return_request: order.returnRequest,
        history: order.history,
        updated_at: order.updatedAt,
      })
      .eq("id", order.id);
    assertDbOk(uErr, "chuyển đơn tranh chấp sang duyệt trả hàng");
    return { ok: true, order };
  }

  return mutateLocalState((state) => {
    const order = state.orders.find((o) => o.id === orderId && !o.deletedAt);
    if (!order) return { ok: false as const, error: "Không tìm thấy đơn hàng.", status: 404 as const };
    if (order.status !== "disputed" || !order.dispute) {
      return { ok: false as const, error: "Đơn không có tranh chấp đang mở.", status: 400 as const };
    }
    const nowIso = new Date().toISOString();
    order.dispute.status = "resolved";
    order.dispute.outcome = "refund";
    order.dispute.resolvedAt = nowIso;
    order.status = "return_approved";
    order.returnRequest = {
      reason: order.dispute.reason,
      status: "approved",
      requestedAt: nowIso,
      approvedAt: nowIso,
    };
    order.updatedAt = nowIso;
    order.history.push({
      at: nowIso,
      text: "Admin duyệt hoàn tiền sau khi trả hàng; chờ người mua gửi lại món.",
    });
    return { ok: true as const, order };
  });
}

export async function createOrderReviewRecord(params: {
  orderId: string;
  buyer: Profile;
  rating: number;
  text: string;
}): Promise<{ ok: true; review: Review } | { ok: false; error: string; status: 400 | 403 | 404 }> {
  const client = getSupabaseAdmin();
  if (client) {
    const [{ data: ordRow, error: oErr }, { data: revRow, error: rErr }] = await Promise.all([
      client.from("orders").select("*").eq("id", params.orderId).is("deleted_at", null).maybeSingle(),
      client
        .from("reviews")
        .select("id")
        .eq("order_id", params.orderId)
        .is("deleted_at", null)
        .maybeSingle(),
    ]);
    assertDbOk(oErr, "đọc đơn hàng khi đánh giá");
    assertDbOk(rErr, "kiểm tra đánh giá trùng");
    if (!ordRow) return { ok: false, error: "Không tìm thấy đơn hàng.", status: 404 };
    const order = mapOrderFromDb(ordRow);
    if (order.buyerId !== params.buyer.id) {
      return { ok: false, error: "Chỉ người mua của đơn mới được đánh giá.", status: 403 };
    }
    if (order.status !== "completed") {
      return { ok: false, error: "Chỉ đánh giá sau khi đơn đã hoàn tất.", status: 400 };
    }
    if (revRow) {
      return { ok: false, error: "Đơn này đã được đánh giá trước đó.", status: 400 };
    }

    const review: Review = {
      id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      orderId: order.id,
      listingId: order.listingIds[0] ?? "",
      sellerId: order.sellerId,
      buyerId: params.buyer.id,
      buyerName: params.buyer.displayName,
      rating: params.rating,
      text: params.text,
      createdAt: new Date().toISOString(),
      deletedAt: null,
    };

    const { error: insErr } = await client.from("reviews").insert({
      id: review.id,
      order_id: review.orderId,
      listing_id: review.listingId,
      seller_id: review.sellerId,
      buyer_id: review.buyerId,
      buyer_name: review.buyerName,
      rating: review.rating,
      text: review.text,
      created_at: review.createdAt,
      deleted_at: null,
    });
    assertDbOk(insErr, "lưu đánh giá");
    return { ok: true, review };
  }

  return mutateLocalState((state) => {
    const order = state.orders.find((o) => o.id === params.orderId && !o.deletedAt);
    if (!order) return { ok: false as const, error: "Không tìm thấy đơn hàng.", status: 404 as const };
    if (order.buyerId !== params.buyer.id) {
      return { ok: false as const, error: "Chỉ người mua của đơn mới được đánh giá.", status: 403 as const };
    }
    if (order.status !== "completed") {
      return { ok: false as const, error: "Chỉ đánh giá sau khi đơn đã hoàn tất.", status: 400 as const };
    }
    if (state.reviews.some((r) => r.orderId === order.id && !r.deletedAt)) {
      return { ok: false as const, error: "Đơn này đã được đánh giá trước đó.", status: 400 as const };
    }
    const review: Review = {
      id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      orderId: order.id,
      listingId: order.listingIds[0] ?? "",
      sellerId: order.sellerId,
      buyerId: params.buyer.id,
      buyerName: params.buyer.displayName,
      rating: params.rating,
      text: params.text,
      createdAt: new Date().toISOString(),
      deletedAt: null,
    };
    state.reviews.unshift(review);
    return { ok: true as const, review };
  });
}

export async function createWalletTopupRecord(params: {
  profile: Profile;
  amount: number;
  proofImagePath: string | null;
  billNote: string;
  sandbox: boolean;
}): Promise<{ topup: WalletTopup; wallet: Wallet }> {
  const client = getSupabaseAdmin();
  const nowIso = new Date().toISOString();

  if (client) {
    const { error: wEnsureErr } = await client
      .from("wallets")
      .upsert({ profile_id: params.profile.id, updated_at: nowIso }, { onConflict: "profile_id", ignoreDuplicates: true });
    assertDbOk(wEnsureErr, "khởi tạo ví người nạp");

    if (params.sandbox) {
      // Nạp thử chỉ bật ở sandboxMode; đọc và cộng trong bảng wallets
      const { data: wRow, error: wReadErr } = await client
        .from("wallets")
        .select("*")
        .eq("profile_id", params.profile.id)
        .single();
      assertDbOk(wReadErr, "đọc ví nạp thử");
      const wallet = mapWalletFromDb(wRow);
      wallet.available += params.amount;
      wallet.updatedAt = nowIso;

      const { error: wUpdErr } = await client
        .from("wallets")
        .update({ available: wallet.available, updated_at: nowIso })
        .eq("profile_id", params.profile.id);
      assertDbOk(wUpdErr, "cộng ví nạp thử");

      const topup: WalletTopup = {
        id: `top_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        profileId: params.profile.id,
        profileName: params.profile.displayName,
        amount: params.amount,
        proofImagePath: null,
        billStatus: "manual_verified",
        billNote: params.billNote || "Nạp thử mô phỏng (không phải tiền thật)",
        isSandboxCredit: true,
        createdAt: nowIso,
        reviewedAt: nowIso,
        deletedAt: null,
      };
      const { error: tErr } = await client.from("wallet_topups").insert({
        id: topup.id,
        profile_id: topup.profileId,
        profile_name: topup.profileName,
        amount: topup.amount,
        proof_image_path: null,
        bill_status: topup.billStatus,
        bill_note: topup.billNote,
        is_sandbox_credit: true,
        created_at: topup.createdAt,
        reviewed_at: topup.reviewedAt,
        deleted_at: null,
      });
      assertDbOk(tErr, "lưu phiếu nạp thử");

      const { error: lErr } = await client.from("ledger_entries").insert({
        id: `led_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        profile_id: params.profile.id,
        type: "sandbox_top_up",
        text: `Nạp thử (Mô phỏng) +${params.amount.toLocaleString("vi-VN")}đ vào ví`,
        reference_id: topup.id,
        delta_available: params.amount,
        created_at: nowIso,
      });
      assertDbOk(lErr, "ghi sổ nạp thử");
      return { topup, wallet };
    }

    const topup: WalletTopup = {
      id: `top_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      profileId: params.profile.id,
      profileName: params.profile.displayName,
      amount: params.amount,
      proofImagePath: params.proofImagePath,
      billStatus: "pending",
      billNote: params.billNote,
      isSandboxCredit: false,
      createdAt: nowIso,
      reviewedAt: null,
      deletedAt: null,
    };

    const [{ error: tErr }, { data: wRow, error: wErr }] = await Promise.all([
      client.from("wallet_topups").insert({
        id: topup.id,
        profile_id: topup.profileId,
        profile_name: topup.profileName,
        amount: topup.amount,
        proof_image_path: topup.proofImagePath,
        bill_status: topup.billStatus,
        bill_note: topup.billNote,
        is_sandbox_credit: false,
        created_at: topup.createdAt,
        reviewed_at: null,
        deleted_at: null,
      }),
      client.from("wallets").select("*").eq("profile_id", params.profile.id).single(),
    ]);
    assertDbOk(tErr, "lưu phiếu nạp ví");
    assertDbOk(wErr, "đọc ví hiện tại");
    return { topup, wallet: mapWalletFromDb(wRow) };
  }

  return mutateLocalState((state) => {
    const wallet = ensureProfileWallet(state, params.profile.id);
    if (params.sandbox) {
      wallet.available += params.amount;
      wallet.updatedAt = nowIso;
      const topup: WalletTopup = {
        id: `top_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        profileId: params.profile.id,
        profileName: params.profile.displayName,
        amount: params.amount,
        proofImagePath: null,
        billStatus: "manual_verified",
        billNote: params.billNote || "Nạp thử mô phỏng (không phải tiền thật)",
        isSandboxCredit: true,
        createdAt: nowIso,
        reviewedAt: nowIso,
        deletedAt: null,
      };
      state.walletTopups.unshift(topup);
      state.ledger.unshift({
        id: `led_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        profileId: params.profile.id,
        type: "sandbox_top_up",
        text: `Nạp thử (Mô phỏng) +${params.amount.toLocaleString("vi-VN")}đ vào ví`,
        referenceId: topup.id,
        deltaAvailable: params.amount,
        createdAt: nowIso,
      });
      return { topup, wallet };
    }

    const topup: WalletTopup = {
      id: `top_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      profileId: params.profile.id,
      profileName: params.profile.displayName,
      amount: params.amount,
      proofImagePath: params.proofImagePath,
      billStatus: "pending",
      billNote: params.billNote,
      isSandboxCredit: false,
      createdAt: nowIso,
      reviewedAt: null,
      deletedAt: null,
    };
    state.walletTopups.unshift(topup);
    return { topup, wallet };
  });
}

export async function createServiceRequestRecord(
  reqRow: ServiceRequest,
  checkOrderOwnership: boolean
): Promise<{ ok: true; serviceRequest: ServiceRequest } | { ok: false; error: string; status: 400 }> {
  const client = getSupabaseAdmin();
  if (client) {
    if (checkOrderOwnership && reqRow.orderId) {
      const { data: ord, error: oErr } = await client
        .from("orders")
        .select("id, buyer_id, seller_id")
        .eq("id", reqRow.orderId)
        .is("deleted_at", null)
        .maybeSingle();
      assertDbOk(oErr, "kiểm tra đơn hàng dịch vụ");
      if (
        !ord ||
        (String(ord.buyer_id) !== reqRow.profileId && String(ord.seller_id) !== reqRow.profileId)
      ) {
        return {
          ok: false,
          error: "Không tìm thấy đơn đã chốt thuộc tài khoản của bạn.",
          status: 400,
        };
      }
    }

    const { error } = await client.from("service_requests").insert({
      id: reqRow.id,
      profile_id: reqRow.profileId,
      profile_name: reqRow.profileName,
      type: reqRow.type,
      order_id: reqRow.orderId,
      item_title: reqRow.itemTitle,
      packing: reqRow.packing,
      warehouse_id: reqRow.warehouseId,
      warehouse_mode: reqRow.warehouseMode,
      sender_address: reqRow.senderAddress,
      recipient_address: reqRow.recipientAddress,
      note: reqRow.note,
      item_image_url: reqRow.itemImageUrl,
      deal_image_url: reqRow.dealImageUrl,
      shipping_quote: reqRow.shippingQuote,
      status: reqRow.status,
      created_at: reqRow.createdAt,
      deleted_at: null,
    });
    assertDbOk(error, "lưu yêu cầu dịch vụ");
    return { ok: true, serviceRequest: reqRow };
  }

  return mutateLocalState((state) => {
    if (checkOrderOwnership && reqRow.orderId) {
      const order = state.orders.find(
        (o) =>
          o.id === reqRow.orderId &&
          !o.deletedAt &&
          (o.buyerId === reqRow.profileId || o.sellerId === reqRow.profileId)
      );
      if (!order) {
        return {
          ok: false as const,
          error: "Không tìm thấy đơn đã chốt thuộc tài khoản của bạn.",
          status: 400 as const,
        };
      }
    }
    state.serviceRequests.unshift(reqRow);
    return { ok: true as const, serviceRequest: reqRow };
  });
}

export async function createReportRecord(params: {
  reporter: Profile;
  kind: "product" | "user";
  targetId: string;
  reason: string;
}): Promise<{ ok: true; report: Report } | { ok: false; error: string; status: 404 }> {
  const client = getSupabaseAdmin();
  if (client) {
    let targetLabel = params.targetId;
    if (params.kind === "product") {
      const { data: item, error: lErr } = await client
        .from("listings")
        .select("title, seller_name")
        .eq("id", params.targetId)
        .is("deleted_at", null)
        .maybeSingle();
      assertDbOk(lErr, "đọc món bị báo cáo");
      if (!item) return { ok: false, error: "Không tìm thấy món bị báo cáo.", status: 404 };
      targetLabel = `${String(item.title)} (${String(item.seller_name)})`;
    } else {
      const { data: u, error: uErr } = await client
        .from("profiles")
        .select("display_name")
        .eq("id", params.targetId)
        .is("deleted_at", null)
        .maybeSingle();
      assertDbOk(uErr, "đọc tài khoản bị báo cáo");
      if (!u) return { ok: false, error: "Không tìm thấy tài khoản bị báo cáo.", status: 404 };
      targetLabel = String(u.display_name);
    }

    const report: Report = {
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      reporterId: params.reporter.id,
      reporterName: params.reporter.displayName,
      kind: params.kind,
      targetId: params.targetId,
      targetLabel,
      reason: params.reason,
      status: "open",
      note: "",
      createdAt: new Date().toISOString(),
      reviewedAt: null,
      deletedAt: null,
    };

    const { error } = await client.from("reports").insert({
      id: report.id,
      reporter_id: report.reporterId,
      reporter_name: report.reporterName,
      kind: report.kind,
      target_id: report.targetId,
      target_label: report.targetLabel,
      reason: report.reason,
      status: report.status,
      note: report.note,
      created_at: report.createdAt,
      reviewed_at: null,
      deleted_at: null,
    });
    assertDbOk(error, "lưu báo cáo");
    return { ok: true, report };
  }

  return mutateLocalState((state) => {
    let targetLabel = params.targetId;
    if (params.kind === "product") {
      const item = state.listings.find((l) => l.id === params.targetId && !l.deletedAt);
      if (!item) return { ok: false as const, error: "Không tìm thấy món bị báo cáo.", status: 404 as const };
      targetLabel = `${item.title} (${item.sellerName})`;
    } else {
      const targetUser = state.profiles.find((p) => p.id === params.targetId && !p.deletedAt);
      if (!targetUser) {
        return { ok: false as const, error: "Không tìm thấy tài khoản bị báo cáo.", status: 404 as const };
      }
      targetLabel = targetUser.displayName;
    }
    const report: Report = {
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      reporterId: params.reporter.id,
      reporterName: params.reporter.displayName,
      kind: params.kind,
      targetId: params.targetId,
      targetLabel,
      reason: params.reason,
      status: "open",
      note: "",
      createdAt: new Date().toISOString(),
      reviewedAt: null,
      deletedAt: null,
    };
    state.reports.unshift(report);
    return { ok: true as const, report };
  });
}

export async function updateReportStatusRecord(params: {
  id: string;
  status: Report["status"];
  note: string;
}): Promise<{ ok: true; report: Report } | { ok: false; error: string; status: 404 }> {
  const client = getSupabaseAdmin();
  if (client) {
    const reviewedAt = params.status === "open" ? null : new Date().toISOString();
    const { data, error } = await client
      .from("reports")
      .update({
        status: params.status,
        note: params.note,
        reviewed_at: reviewedAt,
      })
      .eq("id", params.id)
      .is("deleted_at", null)
      .select("*")
      .maybeSingle();
    assertDbOk(error, "cập nhật trạng thái báo cáo");
    if (!data) return { ok: false, error: "Không tìm thấy báo cáo.", status: 404 };
    return { ok: true, report: mapReportFromDb(data) };
  }

  return mutateLocalState((state) => {
    const report = state.reports.find((r) => r.id === params.id && !r.deletedAt);
    if (!report) return { ok: false as const, error: "Không tìm thấy báo cáo.", status: 404 as const };
    report.status = params.status;
    report.note = params.note;
    report.reviewedAt = params.status === "open" ? null : new Date().toISOString();
    return { ok: true as const, report };
  });
}

export async function updateShopSettingsRecord(
  patch: Partial<Omit<ShopSettings, "id" | "updatedAt">>
): Promise<ShopSettings> {
  const client = getSupabaseAdmin();
  if (client) {
    const current = (await seedDefaultSettingsIfEmpty(client)) ?? createSeedState().settings;
    const next: ShopSettings = {
      ...current,
      ...(patch.shopName ? { shopName: patch.shopName } : {}),
      ...(patch.announcement !== undefined ? { announcement: patch.announcement } : {}),
      ...(patch.bankName !== undefined ? { bankName: patch.bankName } : {}),
      ...(patch.bankAccountNumber !== undefined
        ? { bankAccountNumber: patch.bankAccountNumber }
        : {}),
      ...(patch.bankAccountName !== undefined ? { bankAccountName: patch.bankAccountName } : {}),
      ...(patch.qrImageUrl ? { qrImageUrl: patch.qrImageUrl } : {}),
      updatedAt: new Date().toISOString(),
    };
    const { error } = await client.from("shop_settings").upsert({
      id: "default",
      shop_name: next.shopName,
      announcement: next.announcement,
      bank_name: next.bankName,
      bank_account_number: next.bankAccountNumber,
      bank_account_name: next.bankAccountName,
      qr_image_url: next.qrImageUrl,
      updated_at: next.updatedAt,
    });
    assertDbOk(error, "cập nhật shop_settings");
    return next;
  }

  return mutateLocalState((state) => {
    if (patch.shopName) state.settings.shopName = patch.shopName;
    if (patch.announcement !== undefined) state.settings.announcement = patch.announcement;
    if (patch.bankName !== undefined) state.settings.bankName = patch.bankName;
    if (patch.bankAccountNumber !== undefined) {
      state.settings.bankAccountNumber = patch.bankAccountNumber;
    }
    if (patch.bankAccountName !== undefined) state.settings.bankAccountName = patch.bankAccountName;
    if (patch.qrImageUrl) state.settings.qrImageUrl = patch.qrImageUrl;
    state.settings.updatedAt = new Date().toISOString();
    return state.settings;
  });
}

// ---------- Rate-limit chống dò mã PIN /admin ----------

export async function checkAdminRateLimit(
  ipKey: string
): Promise<{ locked: boolean; retryAfterSeconds: number }> {
  const nowMs = Date.now();
  const client = getSupabaseAdmin();
  if (client) {
    const { data, error } = await client
      .from("admin_login_attempts")
      .select("*")
      .eq("ip_key", ipKey)
      .maybeSingle();
    assertDbOk(error, "kiểm tra giới hạn đăng nhập quản trị");
    if (!data || !data.locked_until) return { locked: false, retryAfterSeconds: 0 };
    const lockedUntilMs = new Date(String(data.locked_until)).getTime();
    if (lockedUntilMs > nowMs) {
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
      };
    }
    return { locked: false, retryAfterSeconds: 0 };
  }

  const state = await readLocalState();
  const rec = state.adminAttempts?.[ipKey];
  if (!rec?.lockedUntil) return { locked: false, retryAfterSeconds: 0 };
  const lockedUntilMs = new Date(rec.lockedUntil).getTime();
  if (lockedUntilMs > nowMs) {
    return {
      locked: true,
      retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
    };
  }
  return { locked: false, retryAfterSeconds: 0 };
}

export async function recordAdminPinFailure(ipKey: string): Promise<{
  locked: boolean;
  remainingAttempts: number;
  retryAfterSeconds: number;
}> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const computeNext = (prev?: AdminLoginAttemptRecord | null): AdminLoginAttemptRecord => {
    const firstMs = prev ? new Date(prev.firstFailedAt).getTime() : nowMs;
    const windowExpired = !prev || nowMs - firstMs > ADMIN_LOCK_WINDOW_MS;
    const nextFailedCount = windowExpired ? 1 : prev.failedCount + 1;
    const shouldLock = nextFailedCount >= ADMIN_MAX_PIN_ATTEMPTS;
    const lockedUntil = shouldLock
      ? new Date(nowMs + ADMIN_LOCK_WINDOW_MS).toISOString()
      : null;

    return {
      ipKey,
      failedCount: nextFailedCount,
      firstFailedAt: windowExpired ? nowIso : prev.firstFailedAt,
      lockedUntil,
      updatedAt: nowIso,
    };
  };

  const client = getSupabaseAdmin();
  if (client) {
    const { data, error } = await client
      .from("admin_login_attempts")
      .select("*")
      .eq("ip_key", ipKey)
      .maybeSingle();
    assertDbOk(error, "đọc số lần sai PIN");

    const prev: AdminLoginAttemptRecord | null = data
      ? {
          ipKey: String(data.ip_key),
          failedCount: Number(data.failed_count ?? 0),
          firstFailedAt: String(data.first_failed_at ?? nowIso),
          lockedUntil: (data.locked_until as string | null) ?? null,
          updatedAt: String(data.updated_at ?? nowIso),
        }
      : null;

    const next = computeNext(prev);
    const { error: uErr } = await client.from("admin_login_attempts").upsert({
      ip_key: next.ipKey,
      failed_count: next.failedCount,
      first_failed_at: next.firstFailedAt,
      locked_until: next.lockedUntil,
      updated_at: next.updatedAt,
    });
    assertDbOk(uErr, "ghi nhận lần sai PIN");

    const retryAfterSeconds = next.lockedUntil
      ? Math.max(1, Math.ceil((new Date(next.lockedUntil).getTime() - nowMs) / 1000))
      : 0;
    return {
      locked: Boolean(next.lockedUntil),
      remainingAttempts: Math.max(0, ADMIN_MAX_PIN_ATTEMPTS - next.failedCount),
      retryAfterSeconds,
    };
  }

  return mutateLocalState((state) => {
    state.adminAttempts ??= {};
    const next = computeNext(state.adminAttempts[ipKey]);
    state.adminAttempts[ipKey] = next;
    const retryAfterSeconds = next.lockedUntil
      ? Math.max(1, Math.ceil((new Date(next.lockedUntil).getTime() - nowMs) / 1000))
      : 0;
    return {
      locked: Boolean(next.lockedUntil),
      remainingAttempts: Math.max(0, ADMIN_MAX_PIN_ATTEMPTS - next.failedCount),
      retryAfterSeconds,
    };
  });
}

export async function clearAdminPinFailures(ipKey: string): Promise<void> {
  const client = getSupabaseAdmin();
  if (client) {
    const { error } = await client.from("admin_login_attempts").delete().eq("ip_key", ipKey);
    assertDbOk(error, "xóa bộ đếm sai PIN");
    return;
  }

  await mutateLocalState((state) => {
    if (state.adminAttempts) {
      delete state.adminAttempts[ipKey];
    }
  });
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
