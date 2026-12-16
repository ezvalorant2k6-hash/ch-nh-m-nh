/**
 * Kiểu dữ liệu cốt lõi cho Sàn đồ cũ siêu cục bộ Sạp đồ Si.
 */

export type District =
  | "Ba Đình"
  | "Đống Đa"
  | "Cầu Giấy"
  | "Tây Hồ"
  | "Thanh Xuân"
  | "Hai Bà Trưng";

export type Category =
  | "Thời trang & phụ kiện"
  | "Điện thoại & phụ kiện"
  | "Máy tính & thiết bị văn phòng"
  | "Điện tử, âm thanh & máy ảnh"
  | "Đồ gia dụng"
  | "Nhà bếp"
  | "Nội thất"
  | "Trang trí & đồ dùng nhà cửa"
  | "Sách & học tập"
  | "Đồ cho bé"
  | "Đồ chơi & sưu tầm"
  | "Thể thao & dã ngoại"
  | "Nhạc cụ & sở thích"
  | "Dụng cụ & làm vườn"
  | "Đồ dùng thú cưng"
  | "Khác";

export type ItemCondition = "Còn mới" | "Đã sử dụng";

export type ListingStatus = "available" | "reserved" | "sold" | "stopped";

export type OfferStatus =
  | "pending"
  | "countered"
  | "accepted"
  | "rejected"
  | "withdrawn"
  | "expired"
  | "superseded"
  | "listing_changed"
  | "insufficient_balance";

export type OrderStatus =
  | "awaiting_delivery"
  | "ready"
  | "shipped"
  | "completed"
  | "cancelled"
  | "disputed"
  | "needs_reconciliation"
  | "refunded"
  | "return_requested"
  | "return_approved"
  | "return_in_transit";

export type DeliveryMethod = "pickup" | "seller" | "platform";

export type ShippingPayer = "buyer" | "seller" | "split" | "none";

export type BillStatus = "pending" | "manual_verified" | "needs_review";

export type WithdrawalStatus = "pending" | "completed" | "rejected";

export interface Profile {
  id: string;
  authUserId?: string | null;
  displayName: string;
  identifier: string; // Email hoặc SĐT đã chuẩn hóa
  email?: string;
  phone?: string;
  method: "phone" | "email" | "virtual";
  district: District;
  isVirtual: boolean;
  createdAt: string;
  deletedAt: string | null;
}

export interface Wallet {
  profileId: string;
  available: number;
  heldOffers: number;
  heldOrders: number;
  sellerEarnings: number;
  sellerEarningsVirtual: number;
  platformFees: number;
  shippingPaid: number;
  refundPending: number;
  refundPaid: number;
  withdrawPending?: number;
  withdrawPaid?: number;
  updatedAt: string;
}

export interface WalletWithdrawal {
  id: string;
  profileId: string;
  profileName: string;
  amount: number;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  note: string;
  status: WithdrawalStatus;
  adminNote: string;
  createdAt: string;
  reviewedAt: string | null;
  deletedAt: string | null;
}

export interface WalletTopup {
  id: string;
  profileId: string;
  profileName: string;
  amount: number;
  proofImagePath: string | null;
  billStatus: BillStatus;
  billNote: string;
  isSandboxCredit: boolean;
  createdAt: string;
  reviewedAt: string | null;
  deletedAt: string | null;
}

export interface Listing {
  id: string;
  sellerId: string;
  sellerName: string;
  sellerIsVirtual: boolean;
  title: string;
  description: string;
  price: number;
  category: Category;
  condition: ItemCondition;
  district: District;
  meetupSpot: string;
  negotiable: boolean;
  imageUrl: string;
  imageUrls: string[];
  status: ListingStatus;
  confirmedAt: string;
  urgentFair: boolean;
  allowFairRec: boolean;
  fairDismissedUntil: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface WantedPost {
  id: string;
  posterId: string;
  posterName: string;
  title: string;
  description: string;
  budget: number;
  district: District;
  meetupSpot: string;
  imageUrl: string;
  status: "open" | "closed";
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ChatMessage {
  id: string;
  listingId: string | null;
  wantedId: string | null;
  peerId: string;
  senderId: string;
  senderName: string;
  senderIsVirtual: boolean;
  text: string;
  imageUrl: string;
  createdAt: string;
  deletedAt: string | null;
}

export interface OrderProductSnapshot {
  id: string;
  title: string;
  price: number;
  category: Category;
  condition: ItemCondition;
  district: District;
  imageUrl: string; // Chỉ giữ URL hợp lệ, tuyệt đối không giữ data:image base64
}

export interface TimelineEvent {
  at: string;
  text: string;
}

export interface Offer {
  id: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  listingIds: string[];
  primaryListingId: string;
  amount: number;
  counterAmount: number | null;
  status: OfferStatus;
  withdrawReason: string | null;
  orderId: string | null;
  snapshots: OrderProductSnapshot[];
  needsTopup?: boolean;
  fundingDeadlineAt?: string | null;
  expiresAt: string;
  history: TimelineEvent[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ShippingQuote {
  status: "demo_estimate" | "pending_measurement";
  quote: number | null;
  ratePerKm: number;
  loadedLegs: Array<{ from: string; to: string; km: number | null }>;
  totalKm: number | null;
  isDemo: boolean;
  label: string;
  mapsUrl: string;
}

export interface OrderDelivery {
  method: DeliveryMethod;
  meetupSpot?: string;
  meetupTime?: string;
  senderAddress?: string;
  recipientAddress?: string;
  payer: ShippingPayer;
  fee: number | null;
  shipping?: ShippingQuote | null;
  agreedInChat?: boolean;
  paymentStatus:
    | "not_required"
    | "outside_platform"
    | "unpaid_demo"
    | "paid_demo"
    | "refunded_demo";
  payment?: {
    payer: "buyer" | "seller";
    sourceId: string;
    amount: number;
    paidAt: string;
    refundedAt?: string;
    isSimulation: true;
  };
  status: "arranged" | "awaiting_payment" | "pickup_requested" | "handed_over" | "cancelled";
  requestedAt?: string;
}

export interface Order {
  id: string;
  orderCode: string;
  offerId: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  sellerIsVirtual: boolean;
  listingIds: string[];
  productSnapshots: OrderProductSnapshot[];
  amount: number;
  fee: number | null;
  sellerNet: number | null;
  status: OrderStatus;
  previousStatus: OrderStatus | null;
  buyConfirmedAt: string | null;
  acceptedAt: string;
  shippedAt: string | null;
  receivedAt: string | null;
  handoverImageUrl: string;
  delivery: OrderDelivery | null;
  reminders: number[];
  cancelReason: string | null;
  dispute: {
    kind?: "dispute" | "reconciliation";
    reason: string;
    status: "open" | "resolved";
    outcome?: "refund" | "complete";
    returnRequired?: boolean;
    requestedBy?: string;
    requestedByName?: string;
    openedAt: string;
    resolvedAt?: string;
  } | null;
  returnRequest: {
    reason: string;
    status: "requested" | "approved" | "in_transit" | "confirmed" | "waived";
    requestedAt: string;
    approvedAt?: string;
    returnedAt?: string;
    confirmedAt?: string;
    waivedAt?: string;
    decisionReason?: string;
  } | null;
  history: TimelineEvent[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ServiceRequest {
  id: string;
  profileId: string;
  profileName: string;
  type: "forward" | "storage";
  orderId: string | null;
  itemTitle: string;
  packing: boolean;
  warehouseId: string | null;
  warehouseMode: "pickup" | "selfdrop" | null;
  senderAddress: string;
  recipientAddress: string;
  note: string;
  itemImageUrl: string;
  dealImageUrl: string;
  shippingQuote: ShippingQuote | null;
  status: "submitted_demo";
  createdAt: string;
  deletedAt: string | null;
}

export interface Review {
  id: string;
  orderId: string;
  listingId: string;
  sellerId: string;
  buyerId: string;
  buyerName: string;
  rating: number;
  text: string;
  createdAt: string;
  deletedAt: string | null;
}

export interface Report {
  id: string;
  reporterId: string;
  reporterName: string;
  kind: "product" | "user";
  targetId: string;
  targetLabel: string;
  reason: string;
  status: "open" | "reviewed" | "dismissed";
  note: string;
  createdAt: string;
  reviewedAt: string | null;
  deletedAt: string | null;
}

export interface ShopSettings {
  id: string;
  shopName: string;
  announcement: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  qrImageUrl: string;
  updatedAt: string;
}

export interface LedgerEntry {
  id: string;
  profileId: string;
  type: string;
  text: string;
  referenceId: string | null;
  deltaAvailable: number;
  createdAt: string;
}

export interface SellerStats {
  completedCount: number;
  lastActiveAt: string | null;
  responseRate: number | null;
}

export interface MarketplaceStats {
  savedCountByListing: Record<string, number>;
  inquiryCountByListing: Record<string, number>;
  sellerStatsByProfile: Record<string, SellerStats>;
}

export interface BootstrapPayload {
  storageMode: "supabase" | "local";
  sandboxMode: boolean;
  googleOAuthEnabled?: boolean;
  feedbackFormUrl: string;
  isAdmin: boolean;
  currentUser: Profile | null;
  wallet: Wallet | null;
  settings: ShopSettings;
  listings: Listing[];
  savedListingIds: string[];
  wantedPosts: WantedPost[];
  messages: ChatMessage[];
  offers: Offer[];
  orders: Order[];
  topups: WalletTopup[];
  withdrawals?: WalletWithdrawal[];
  serviceRequests: ServiceRequest[];
  reviews: Review[];
  ledger: LedgerEntry[];
  virtualPartners: Profile[];
  peerNames?: Record<string, string>;
  stats: MarketplaceStats;
}
