import {
  CANCEL_WINDOW_HOURS,
  OFFER_EXPIRY_HOURS,
  OFFER_TOPUP_GRACE_HOURS,
  RECONCILIATION_HOURS,
  computePlatformFee,
  computeSellerNet,
  generateOrderCode,
  toCleanSnapshot,
} from "@/lib/catalog";
import type {
  DeliveryMethod,
  LedgerEntry,
  Listing,
  Offer,
  Order,
  Profile,
  ShippingPayer,
  Wallet,
  WalletWithdrawal,
} from "@/types/secondhand";

export interface DomainContext {
  profiles: Profile[];
  wallets: Wallet[];
  listings: Listing[];
  offers: Offer[];
  orders: Order[];
  ledger: LedgerEntry[];
}

export function isLiveOffer(offer: Offer): boolean {
  return offer.status === "pending" || offer.status === "countered";
}

export function validatePositiveVnd(value: unknown, allowZero = false): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new Error("Số tiền phải là số nguyên VND hợp lệ.");
  }
  if (value < (allowZero ? 0 : 1) || value > 1_000_000_000) {
    throw new Error("Số tiền vượt quá giới hạn cho phép.");
  }
  return value;
}

export function requireWallet(wallets: Wallet[], profileId: string): Wallet {
  const w = wallets.find((item) => item.profileId === profileId);
  if (!w) {
    throw new Error("Không tìm thấy ví của tài khoản này.");
  }
  return w;
}

export function totalWalletMoney(wallet: Wallet): number {
  return (
    wallet.available +
    wallet.heldOffers +
    wallet.heldOrders +
    wallet.platformFees +
    wallet.shippingPaid +
    wallet.refundPending +
    wallet.refundPaid +
    (wallet.withdrawPending ?? 0) +
    (wallet.withdrawPaid ?? 0)
  );
}

export function sumAllWallets(wallets: Wallet[]): number {
  return wallets.reduce((sum, w) => sum + totalWalletMoney(w), 0);
}

function appendLedger(
  ctx: DomainContext,
  entry: Omit<LedgerEntry, "id" | "createdAt">,
  nowIso: string
) {
  ctx.ledger.unshift({
    id: `led_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: nowIso,
    ...entry,
  });
}

function pushOfferHistory(offer: Offer, text: string, nowIso: string) {
  offer.updatedAt = nowIso;
  offer.history.push({ at: nowIso, text });
}

function pushOrderHistory(order: Order, text: string, nowIso: string) {
  order.updatedAt = nowIso;
  order.history.push({ at: nowIso, text });
}

function releaseLegacyHeldOfferIfAny(
  ctx: DomainContext,
  offer: Offer,
  nowIso: string
): number {
  const buyerWallet = ctx.wallets.find((w) => w.profileId === offer.buyerId);
  if (!buyerWallet || buyerWallet.heldOffers <= 0) return 0;
  const legacyAmount = Math.min(buyerWallet.heldOffers, offer.amount);
  if (legacyAmount > 0) {
    buyerWallet.heldOffers -= legacyAmount;
    buyerWallet.available += legacyAmount;
    buyerWallet.updatedAt = nowIso;
  }
  return legacyAmount;
}

export function releaseOfferHold(
  ctx: DomainContext,
  offer: Offer,
  nextStatus: Offer["status"],
  reasonText: string,
  nowIso: string
) {
  const releasedLegacy = releaseLegacyHeldOfferIfAny(ctx, offer, nowIso);
  offer.status = nextStatus;
  offer.needsTopup = false;
  offer.fundingDeadlineAt = null;
  pushOfferHistory(offer, reasonText, nowIso);

  if (releasedLegacy > 0) {
    appendLedger(
      ctx,
      {
        profileId: offer.buyerId,
        type: `offer_${nextStatus}`,
        text: `${reasonText} (+${releasedLegacy.toLocaleString("vi-VN")}đ về khả dụng)`,
        referenceId: offer.id,
        deltaAvailable: releasedLegacy,
      },
      nowIso
    );
  }
}

/**
 * Kiểm tra định kỳ các đề nghị quá hạn 24h hoặc quá hạn 1 giờ nạp bổ sung ví.
 * Trả về true nếu có ít nhất 1 đề nghị thay đổi trạng thái.
 */
export function reconcileExpiredOffersInContext(
  ctx: DomainContext,
  nowMs = Date.now()
): boolean {
  const nowIso = new Date(nowMs).toISOString();
  let changed = false;

  for (const offer of ctx.offers) {
    if (offer.deletedAt || !isLiveOffer(offer)) continue;

    if (nowMs >= new Date(offer.expiresAt).getTime()) {
      releaseOfferHold(
        ctx,
        offer,
        "expired",
        "Đề nghị đã hết hạn 24 giờ.",
        nowIso
      );
      changed = true;
      continue;
    }

    if (offer.fundingDeadlineAt) {
      const buyerWallet = ctx.wallets.find((w) => w.profileId === offer.buyerId);
      const requiredAmount =
        offer.status === "countered" && offer.counterAmount !== null
          ? offer.counterAmount
          : offer.amount;
      const available = (buyerWallet?.available ?? 0) + Math.min(buyerWallet?.heldOffers ?? 0, offer.amount);

      if (available >= requiredAmount) {
        offer.needsTopup = false;
        offer.fundingDeadlineAt = null;
        pushOfferHistory(
          offer,
          "Ví đã đủ số dư trong thời hạn 1 giờ; đề nghị tiếp tục có hiệu lực.",
          nowIso
        );
        changed = true;
      } else if (nowMs >= new Date(offer.fundingDeadlineAt).getTime()) {
        releaseOfferHold(
          ctx,
          offer,
          "insufficient_balance",
          "Quá hạn 1 giờ nạp ví nhưng số dư vẫn chưa đủ; hệ thống đã tự động hủy đề nghị.",
          nowIso
        );
        changed = true;
      }
    }
  }

  return changed;
}

/**
 * Tạo đề nghị mua (1 món hoặc mua gộp nhiều món của cùng 1 người bán).
 * KHÔNG khóa tiền khi gửi; nếu ví chưa đủ tiền, cho phép nạp bổ sung trong vòng 1 giờ.
 */
export function createOfferInContext(
  ctx: DomainContext,
  params: {
    buyer: Profile;
    listingIds: string[];
    amount: number;
    nowMs?: number;
  }
): Offer {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  reconcileExpiredOffersInContext(ctx, nowMs);

  const amount = validatePositiveVnd(params.amount);

  const uniqueIds = Array.from(new Set(params.listingIds.filter(Boolean)));
  if (uniqueIds.length === 0 || uniqueIds.length > 50) {
    throw new Error("Cần chọn ít nhất 1 món hợp lệ để gửi đề nghị.");
  }

  const items = uniqueIds.map((id) => {
    const found = ctx.listings.find((l) => l.id === id && !l.deletedAt);
    if (!found) throw new Error("Không tìm thấy món bạn chọn.");
    return found;
  });

  if (items.some((item) => item.status !== "available")) {
    throw new Error("Có món đã được giữ đơn hoặc đã bán.");
  }

  const sellerId = items[0].sellerId;
  if (items.some((item) => item.sellerId !== sellerId)) {
    throw new Error("Chỉ có thể mua gộp nhiều món thuộc cùng một người bán.");
  }
  if (sellerId === params.buyer.id) {
    throw new Error("Không thể gửi đề nghị mua món do chính bạn đăng.");
  }

  const duplicateLive = ctx.offers.some(
    (o) =>
      !o.deletedAt &&
      isLiveOffer(o) &&
      o.buyerId === params.buyer.id &&
      o.listingIds.some((pid) => uniqueIds.includes(pid))
  );
  if (duplicateLive) {
    throw new Error("Bạn đã có một đề nghị đang mở cho món này rồi.");
  }

  const buyerWallet = requireWallet(ctx.wallets, params.buyer.id);
  const shortfall = Math.max(0, amount - buyerWallet.available);
  const needsTopup = shortfall > 0;
  const fundingDeadlineAt = needsTopup
    ? new Date(nowMs + OFFER_TOPUP_GRACE_HOURS * 3_600_000).toISOString()
    : null;

  const expiresAt = new Date(nowMs + OFFER_EXPIRY_HOURS * 3_600_000).toISOString();
  const offer: Offer = {
    id: `off_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    buyerId: params.buyer.id,
    buyerName: params.buyer.displayName,
    sellerId,
    sellerName: items[0].sellerName,
    listingIds: uniqueIds,
    primaryListingId: uniqueIds[0],
    amount,
    counterAmount: null,
    status: "pending",
    withdrawReason: null,
    orderId: null,
    snapshots: items.map(toCleanSnapshot),
    needsTopup,
    fundingDeadlineAt,
    expiresAt,
    history: [
      {
        at: nowIso,
        text: needsTopup
          ? `Đã gửi đề nghị giá (chưa khóa tiền). Ví thiếu ${shortfall.toLocaleString("vi-VN")}đ — vui lòng nạp đủ trong vòng 1 giờ để giữ hiệu lực.`
          : "Đã gửi đề nghị giá (chưa khóa tiền — chỉ giữ tiền khi người bán bấm nhận đề nghị).",
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
  };

  ctx.offers.unshift(offer);
  return offer;
}

export function counterOfferInContext(
  ctx: DomainContext,
  offerId: string,
  sellerId: string,
  newAmount: number,
  nowMs = Date.now()
): Offer {
  const nowIso = new Date(nowMs).toISOString();
  reconcileExpiredOffersInContext(ctx, nowMs);

  const offer = ctx.offers.find((o) => o.id === offerId && !o.deletedAt);
  if (!offer) throw new Error("Không tìm thấy đề nghị.");
  if (offer.sellerId !== sellerId) throw new Error("Chỉ người bán mới được đề nghị giá lại.");
  if (!isLiveOffer(offer)) throw new Error("Đề nghị đã đóng.");

  const counterAmount = validatePositiveVnd(newAmount);
  offer.counterAmount = counterAmount;
  offer.status = "countered";

  const buyerWallet = requireWallet(ctx.wallets, offer.buyerId);
  if (buyerWallet.available < counterAmount) {
    offer.needsTopup = true;
    offer.fundingDeadlineAt = new Date(
      nowMs + OFFER_TOPUP_GRACE_HOURS * 3_600_000
    ).toISOString();
  } else {
    offer.needsTopup = false;
    offer.fundingDeadlineAt = null;
  }

  pushOfferHistory(
    offer,
    `Người bán đề nghị giá mới ${counterAmount.toLocaleString("vi-VN")}đ (chưa khóa tiền).`,
    nowIso
  );
  return offer;
}

export type AcceptOfferResult =
  | { ok: true; order: Order }
  | { ok: false; error: string; offerCancelled: boolean };

/**
 * Chấp nhận đề nghị giá (trả kết quả cấu trúc để caller vẫn lưu được trạng thái hủy khi ví thiếu).
 */
export function tryAcceptOfferInContext(
  ctx: DomainContext,
  offerId: string,
  actorId: string,
  mode: "seller_accept" | "buyer_accept_counter",
  nowMs = Date.now()
): AcceptOfferResult {
  const nowIso = new Date(nowMs).toISOString();
  reconcileExpiredOffersInContext(ctx, nowMs);

  const offer = ctx.offers.find((o) => o.id === offerId && !o.deletedAt);
  if (!offer) {
    return { ok: false, error: "Không tìm thấy đề nghị.", offerCancelled: false };
  }
  if (!isLiveOffer(offer)) {
    return {
      ok: false,
      error:
        offer.status === "insufficient_balance"
          ? "Đề nghị đã tự hủy do ví người mua không đủ số dư trong thời hạn quy định."
          : "Đề nghị này đã được xử lý hoặc hết hạn trước đó.",
      offerCancelled: false,
    };
  }

  const buyerWallet = requireWallet(ctx.wallets, offer.buyerId);
  // Nếu là dữ liệu legacy có giữ sẵn trong heldOffers thì trả về available trước khi trừ
  releaseLegacyHeldOfferIfAny(ctx, offer, nowIso);

  let finalAmount = offer.amount;
  if (mode === "seller_accept") {
    if (offer.sellerId !== actorId) {
      return { ok: false, error: "Chỉ chủ món mới được chấp nhận đề nghị.", offerCancelled: false };
    }
    if (offer.status === "countered") {
      return {
        ok: false,
        error: "Đang chờ người mua phản hồi giá mới bạn vừa đề xuất.",
        offerCancelled: false,
      };
    }
  } else {
    if (offer.buyerId !== actorId) {
      return {
        ok: false,
        error: "Chỉ người mua mới được đồng ý mức giá đề xuất lại.",
        offerCancelled: false,
      };
    }
    if (offer.status !== "countered" || offer.counterAmount === null) {
      return { ok: false, error: "Không có đề xuất giá mới để đồng ý.", offerCancelled: false };
    }
    finalAmount = offer.counterAmount;
  }

  // Kiểm tra số dư khả dụng của người mua ngay tại thời điểm chốt đơn
  if (buyerWallet.available < finalAmount) {
    if (offer.fundingDeadlineAt && nowMs < new Date(offer.fundingDeadlineAt).getTime()) {
      const shortfall = finalAmount - buyerWallet.available;
      return {
        ok: false,
        offerCancelled: false,
        error: `Ví người mua đang thiếu ${shortfall.toLocaleString("vi-VN")}đ và đang trong thời hạn 1 giờ nạp thêm tiền.`,
      };
    }

    releaseOfferHold(
      ctx,
      offer,
      "insufficient_balance",
      "Số dư khả dụng của người mua không đủ tại thời điểm chốt; hệ thống đã tự động hủy đề nghị.",
      nowIso
    );
    return {
      ok: false,
      offerCancelled: true,
      error: "Số dư khả dụng trong ví người mua không đủ để giữ tiền; đề nghị đã được tự động hủy.",
    };
  }

  // Kiểm tra và khóa nguyên tử tất cả món trong đề nghị
  const items: Listing[] = [];
  for (const pid of offer.listingIds) {
    const found = ctx.listings.find((l) => l.id === pid && !l.deletedAt);
    if (!found || found.status !== "available") {
      return {
        ok: false,
        offerCancelled: false,
        error: "Một món trong đề nghị không còn khả dụng để chốt đơn.",
      };
    }
    items.push(found);
  }

  for (const item of items) {
    item.status = "reserved";
    item.updatedAt = nowIso;
  }

  if (mode === "buyer_accept_counter") {
    offer.amount = finalAmount;
    offer.counterAmount = null;
  }

  buyerWallet.available -= finalAmount;
  buyerWallet.heldOrders += finalAmount;
  buyerWallet.updatedAt = nowIso;

  const sellerProfile = ctx.profiles.find((p) => p.id === offer.sellerId);
  const snapshots = items.map(toCleanSnapshot);

  const order: Order = {
    id: `ord_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    orderCode: generateOrderCode(),
    offerId: offer.id,
    buyerId: offer.buyerId,
    buyerName: offer.buyerName,
    sellerId: offer.sellerId,
    sellerName: offer.sellerName,
    sellerIsVirtual: Boolean(sellerProfile?.isVirtual),
    listingIds: [...offer.listingIds],
    productSnapshots: snapshots,
    amount: finalAmount,
    fee: null,
    sellerNet: null,
    status: "awaiting_delivery",
    previousStatus: null,
    buyConfirmedAt: null,
    acceptedAt: nowIso,
    shippedAt: null,
    receivedAt: null,
    handoverImageUrl: "",
    delivery: null,
    reminders: [],
    cancelReason: null,
    dispute: null,
    returnRequest: null,
    history: [
      {
        at: nowIso,
        text: "Đã chốt đề nghị và giữ tiền hàng an toàn cho đơn; chờ thống nhất giao nhận.",
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
  };

  ctx.orders.unshift(order);
  offer.status = "accepted";
  offer.orderId = order.id;
  offer.needsTopup = false;
  offer.fundingDeadlineAt = null;
  pushOfferHistory(offer, `Đã chốt thành đơn ${order.orderCode}.`, nowIso);

  appendLedger(
    ctx,
    {
      profileId: offer.buyerId,
      type: "order_lock",
      text: `Giữ tiền hàng cho đơn ${order.orderCode}`,
      referenceId: order.id,
      deltaAvailable: -finalAmount,
    },
    nowIso
  );

  // Tự động hủy các đề nghị sống khác giao cắt món
  for (const competing of ctx.offers) {
    if (competing.id === offer.id || competing.deletedAt || !isLiveOffer(competing)) {
      continue;
    }
    const intersects = competing.listingIds.some((pid) => offer.listingIds.includes(pid));
    if (intersects) {
      releaseOfferHold(
        ctx,
        competing,
        "superseded",
        "Món trong đề nghị đã có người chốt đơn trước.",
        nowIso
      );
      continue;
    }

    // Tự động hủy các đề nghị khác của CÙNG người mua nếu số dư khả dụng còn lại không đủ
    if (competing.buyerId === offer.buyerId && !competing.fundingDeadlineAt) {
      const needed =
        competing.status === "countered" && competing.counterAmount !== null
          ? competing.counterAmount
          : competing.amount;
      if (buyerWallet.available < needed) {
        releaseOfferHold(
          ctx,
          competing,
          "insufficient_balance",
          "Hệ thống tự hủy do số dư khả dụng còn lại không đủ sau khi chốt đơn khác.",
          nowIso
        );
      }
    }
  }

  return { ok: true, order };
}

/**
 * Chấp nhận đề nghị giá (ném lỗi nếu thất bại — dùng trong unit test hoặc caller kiểm soát ngoại lệ).
 */
export function acceptOfferInContext(
  ctx: DomainContext,
  offerId: string,
  actorId: string,
  mode: "seller_accept" | "buyer_accept_counter",
  nowMs = Date.now()
): Order {
  const res = tryAcceptOfferInContext(ctx, offerId, actorId, mode, nowMs);
  if (!res.ok) {
    throw new Error(res.error);
  }
  return res.order;
}

export function withdrawOrRejectOfferInContext(
  ctx: DomainContext,
  offerId: string,
  actorId: string,
  mode: "withdraw" | "reject" | "decline_counter",
  reason?: string,
  nowMs = Date.now()
): Offer {
  const nowIso = new Date(nowMs).toISOString();
  reconcileExpiredOffersInContext(ctx, nowMs);

  const offer = ctx.offers.find((o) => o.id === offerId && !o.deletedAt);
  if (!offer) throw new Error("Không tìm thấy đề nghị.");
  if (!isLiveOffer(offer)) throw new Error("Đề nghị đã đóng.");

  if (mode === "withdraw") {
    if (offer.buyerId !== actorId) throw new Error("Chỉ người gửi mới được rút đề nghị.");
    const cleanReason = reason?.trim();
    if (!cleanReason) throw new Error("Vui lòng nhập lý do rút đề nghị.");
    offer.withdrawReason = cleanReason;
    releaseOfferHold(ctx, offer, "withdrawn", `Người mua rút đề nghị (${cleanReason}).`, nowIso);
    return offer;
  }

  if (mode === "reject") {
    if (offer.sellerId !== actorId) throw new Error("Chỉ chủ món mới được từ chối đề nghị.");
    releaseOfferHold(ctx, offer, "rejected", "Người bán từ chối đề nghị.", nowIso);
    return offer;
  }

  if (offer.buyerId !== actorId) {
    throw new Error("Chỉ người mua mới được từ chối giá đề xuất lại.");
  }
  if (offer.status !== "countered") {
    throw new Error("Đề nghị chưa có giá đề xuất lại.");
  }
  offer.counterAmount = null;
  offer.status = "pending";
  const buyerWallet = requireWallet(ctx.wallets, offer.buyerId);
  if (buyerWallet.available >= offer.amount) {
    offer.needsTopup = false;
    offer.fundingDeadlineAt = null;
  }
  pushOfferHistory(offer, "Người mua giữ mức giá ban đầu, chưa đồng ý giá đề xuất lại.", nowIso);
  return offer;
}

export function setOrderDeliveryInContext(
  ctx: DomainContext,
  params: {
    orderId: string;
    actorId: string;
    method: DeliveryMethod;
    meetupSpot?: string;
    meetupTime?: string;
    senderAddress?: string;
    recipientAddress?: string;
    payer?: ShippingPayer;
    agreedInChat?: boolean;
    nowMs?: number;
  }
): Order {
  const nowIso = new Date(params.nowMs ?? Date.now()).toISOString();
  const order = ctx.orders.find((o) => o.id === params.orderId && !o.deletedAt);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  if (order.buyerId !== params.actorId && order.sellerId !== params.actorId) {
    throw new Error("Bạn không thuộc đơn hàng này.");
  }
  if (order.status !== "awaiting_delivery" && order.status !== "ready") {
    throw new Error("Không thể đổi phương án giao nhận ở trạng thái hiện tại.");
  }

  const meetupSpot = params.meetupSpot?.trim() ?? "";
  const meetupTime = params.meetupTime?.trim() ?? "";

  if (params.method === "pickup") {
    order.delivery = {
      method: "pickup",
      meetupSpot,
      meetupTime,
      payer: "none",
      fee: 0,
      paymentStatus: "not_required",
      status: "arranged",
    };
    pushOrderHistory(
      order,
      `Đã chốt tự lấy tại sảnh / đầu ngõ${meetupSpot ? ` (${meetupSpot})` : ""}${meetupTime ? ` · ${meetupTime}` : ""}.`,
      nowIso
    );
  } else {
    const payer: ShippingPayer =
      params.payer === "buyer" || params.payer === "seller" || params.payer === "split"
        ? params.payer
        : "buyer";
    const payerLabel =
      payer === "buyer" ? "Người mua" : payer === "seller" ? "Người bán" : "Chia đôi";
    const methodLabel =
      params.method === "seller" ? "Tự giao quanh khu" : "Giao qua hãng";

    order.delivery = {
      method: params.method,
      meetupSpot,
      meetupTime,
      senderAddress: params.senderAddress?.trim() ?? "",
      recipientAddress: params.recipientAddress?.trim() ?? "",
      payer,
      fee: 0,
      agreedInChat: params.agreedInChat ?? true,
      paymentStatus: "outside_platform",
      status: "arranged",
    };
    pushOrderHistory(
      order,
      `Đã chốt ${methodLabel} · Bên chịu phí ship: ${payerLabel} (thanh toán ngoài sàn, không trừ vào tiền hàng).`,
      nowIso
    );
  }

  order.status = "ready";
  return order;
}

export function confirmBuyInContext(
  ctx: DomainContext,
  orderId: string,
  buyerId: string,
  nowMs = Date.now()
): Order {
  const nowIso = new Date(nowMs).toISOString();
  const order = ctx.orders.find((o) => o.id === orderId && !o.deletedAt);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  if (order.buyerId !== buyerId) throw new Error("Chỉ người mua mới được xác nhận tiếp tục mua.");
  if (!["awaiting_delivery", "ready", "shipped"].includes(order.status)) {
    throw new Error("Đơn không còn ở trạng thái chờ xác nhận mua.");
  }
  if (!order.buyConfirmedAt) {
    order.buyConfirmedAt = nowIso;
    pushOrderHistory(
      order,
      "Người mua đã xác nhận tiếp tục mua (bước này KHÔNG giải ngân cho người bán).",
      nowIso
    );
  }
  return order;
}

export function shipOrderInContext(
  ctx: DomainContext,
  orderId: string,
  actorId: string,
  handoverImageUrl: string,
  isVirtualStep = false,
  nowMs = Date.now()
): Order {
  const nowIso = new Date(nowMs).toISOString();
  const order = ctx.orders.find((o) => o.id === orderId && !o.deletedAt);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  if (!isVirtualStep && order.sellerId !== actorId) {
    throw new Error("Chỉ người bán mới được xác nhận bàn giao.");
  }
  if (isVirtualStep && !order.sellerIsVirtual) {
    throw new Error("Chỉ áp dụng bước bàn giao mẫu cho đối tác ảo.");
  }
  if (order.status !== "ready" || !order.delivery || !order.buyConfirmedAt) {
    throw new Error("Cần xác nhận tiếp tục mua và chọn hình thức giao nhận trước khi bàn giao.");
  }
  const cleanImage = handoverImageUrl.trim();
  if (!cleanImage) {
    throw new Error("Người bán bắt buộc tải lên ảnh bàn giao hàng.");
  }

  order.handoverImageUrl = cleanImage;
  order.shippedAt = nowIso;
  order.status = "shipped";
  order.delivery.status = "handed_over";

  pushOrderHistory(
    order,
    "Người bán đã bàn giao hàng kèm ảnh xác nhận.",
    nowIso
  );
  return order;
}

function settleOrderToSeller(
  ctx: DomainContext,
  order: Order,
  nowIso: string,
  historyPrefix: string
): Order {
  const buyerWallet = requireWallet(ctx.wallets, order.buyerId);
  const sellerWallet = requireWallet(ctx.wallets, order.sellerId);
  if (buyerWallet.heldOrders < order.amount) {
    throw new Error("Số tiền đang giữ của đơn không khớp.");
  }

  const fee = computePlatformFee(order.amount);
  const sellerNet = computeSellerNet(order.amount);

  buyerWallet.heldOrders -= order.amount;
  buyerWallet.updatedAt = nowIso;

  sellerWallet.platformFees += fee;
  if (order.sellerIsVirtual) {
    sellerWallet.sellerEarningsVirtual += sellerNet;
  } else {
    sellerWallet.sellerEarnings += sellerNet;
    sellerWallet.available += sellerNet;
  }
  sellerWallet.updatedAt = nowIso;

  order.fee = fee;
  order.sellerNet = sellerNet;
  order.status = "completed";
  order.receivedAt = nowIso;

  for (const pid of order.listingIds) {
    const item = ctx.listings.find((l) => l.id === pid);
    if (item) {
      item.status = "sold";
      item.updatedAt = nowIso;
    }
  }

  const feeNote =
    fee === 0
      ? "Phí bảo vệ 0đ (Ưu đãi thử nghiệm)"
      : `Phí sàn ${fee.toLocaleString("vi-VN")}đ`;

  pushOrderHistory(
    order,
    `${historyPrefix}: giải ngân ${sellerNet.toLocaleString("vi-VN")}đ cho người bán (${feeNote}).`,
    nowIso
  );

  appendLedger(
    ctx,
    {
      profileId: order.sellerId,
      type: "order_settle",
      text: `Nhận tiền bán đơn ${order.orderCode} (${feeNote})`,
      referenceId: order.id,
      deltaAvailable: order.sellerIsVirtual ? 0 : sellerNet,
    },
    nowIso
  );

  return order;
}

/**
 * CHỈ hàm này mới cho phép người mua giải ngân sau khi nhận & kiểm tra hàng.
 * Tuyệt đối từ chối nếu đơn chưa bàn giao hoặc đang disputed / needs_reconciliation / return_*.
 */
export function receiveOrderInContext(
  ctx: DomainContext,
  orderId: string,
  buyerId: string,
  nowMs = Date.now()
): Order {
  const nowIso = new Date(nowMs).toISOString();
  const order = ctx.orders.find((o) => o.id === orderId && !o.deletedAt);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  if (order.buyerId !== buyerId) {
    throw new Error("Chỉ người mua mới có quyền xác nhận đã nhận và kiểm tra hàng.");
  }
  if (order.status !== "shipped") {
    throw new Error("Đơn chưa bàn giao hoặc đang tranh chấp/đối soát nên bị chặn giải ngân.");
  }

  return settleOrderToSeller(ctx, order, nowIso, "Người mua xác nhận đã nhận hàng");
}

function refundPreHandoverDelivery(ctx: DomainContext, order: Order, nowIso: string) {
  const delivery = order.delivery;
  const handedOver =
    Boolean(order.shippedAt) ||
    Boolean(order.handoverImageUrl) ||
    ["shipped", "needs_reconciliation", "return_requested", "return_approved", "return_in_transit", "completed"].includes(
      order.status
    );
  if (!handedOver && delivery?.payment && delivery.paymentStatus === "paid_demo") {
    const payerWallet = requireWallet(ctx.wallets, delivery.payment.sourceId);
    payerWallet.shippingPaid -= delivery.payment.amount;
    payerWallet.available += delivery.payment.amount;
    payerWallet.updatedAt = nowIso;
    delivery.paymentStatus = "refunded_demo";
    delivery.payment.refundedAt = nowIso;
    delivery.status = "cancelled";
    appendLedger(
      ctx,
      {
        profileId: delivery.payment.sourceId,
        type: "delivery_refund",
        text: `Hoàn cước trước bàn giao đơn ${order.orderCode}`,
        referenceId: order.id,
        deltaAvailable: delivery.payment.amount,
      },
      nowIso
    );
  }
}

export function refundOrderHold(
  ctx: DomainContext,
  order: Order,
  reopenListing: boolean,
  nowIso: string
) {
  refundPreHandoverDelivery(ctx, order, nowIso);
  const buyerWallet = requireWallet(ctx.wallets, order.buyerId);
  if (buyerWallet.heldOrders < order.amount) {
    throw new Error("Số tiền đang giữ của đơn không khớp để hoàn.");
  }
  buyerWallet.heldOrders -= order.amount;
  buyerWallet.available += order.amount;
  buyerWallet.updatedAt = nowIso;

  order.status = reopenListing ? "cancelled" : "refunded";
  for (const pid of order.listingIds) {
    const item = ctx.listings.find((l) => l.id === pid);
    if (item) {
      item.status = reopenListing ? "available" : "reserved";
      item.updatedAt = nowIso;
    }
  }
  pushOrderHistory(
    order,
    reopenListing
      ? "Đã hủy đơn, hoàn tiền hàng về ví người mua và mở bán lại món."
      : "Đã hoàn tiền hàng về ví người mua.",
    nowIso
  );
  appendLedger(
    ctx,
    {
      profileId: order.buyerId,
      type: reopenListing ? "order_cancel_refund" : "order_refund",
      text: `Hoàn tiền hàng đơn ${order.orderCode}`,
      referenceId: order.id,
      deltaAvailable: order.amount,
    },
    nowIso
  );
}

export function cancelOrderInContext(
  ctx: DomainContext,
  orderId: string,
  actorId: string,
  reason: string,
  nowMs = Date.now()
): Order {
  const nowIso = new Date(nowMs).toISOString();
  const order = ctx.orders.find((o) => o.id === orderId && !o.deletedAt);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  if (order.buyerId !== actorId && order.sellerId !== actorId) {
    throw new Error("Bạn không có quyền thao tác đơn này.");
  }
  const cleanReason = reason.trim();
  if (!cleanReason) throw new Error("Vui lòng nhập lý do hủy.");

  if (order.status === "shipped") {
    order.status = "return_requested";
    order.returnRequest = {
      reason: cleanReason,
      status: "requested",
      requestedAt: nowIso,
    };
    pushOrderHistory(order, `Đã bàn giao nên chuyển thành yêu cầu hoàn trả: ${cleanReason}`, nowIso);
    return order;
  }

  if (order.status !== "awaiting_delivery" && order.status !== "ready") {
    throw new Error("Đơn không thể hủy trực tiếp ở trạng thái hiện tại.");
  }

  const acceptedMs = new Date(order.acceptedAt).getTime();
  if (nowMs - acceptedMs > CANCEL_WINDOW_HOURS * 3_600_000) {
    throw new Error("Đã quá cửa sổ hủy trực tiếp 6 giờ; vui lòng mở tranh chấp/hỗ trợ.");
  }

  order.cancelReason = cleanReason;
  refundOrderHold(ctx, order, true, nowIso);
  return order;
}

export function openDisputeInContext(
  ctx: DomainContext,
  orderId: string,
  actorId: string,
  reason: string,
  nowMs = Date.now()
): Order {
  const nowIso = new Date(nowMs).toISOString();
  const order = ctx.orders.find((o) => o.id === orderId && !o.deletedAt);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  if (order.buyerId !== actorId && order.sellerId !== actorId) {
    throw new Error("Bạn không thuộc đơn hàng này.");
  }
  if (!["awaiting_delivery", "ready", "shipped"].includes(order.status)) {
    throw new Error("Không thể mở tranh chấp cho đơn ở trạng thái này.");
  }
  const cleanReason = reason.trim();
  if (!cleanReason) throw new Error("Vui lòng nhập lý do tranh chấp.");

  order.previousStatus = order.status;
  order.status = "disputed";
  order.dispute = {
    kind: "dispute",
    reason: cleanReason,
    status: "open",
    requestedBy: actorId,
    openedAt: nowIso,
  };
  pushOrderHistory(order, `Đã mở tranh chấp (${cleanReason}); tạm khóa giải ngân.`, nowIso);
  return order;
}

/**
 * Yêu cầu sàn hỗ trợ đối soát sau 48 giờ kể từ khi người bán bàn giao (áp dụng cho cả người mua và người bán).
 */
export function requestReconciliationInContext(
  ctx: DomainContext,
  orderId: string,
  actorId: string,
  actorName: string,
  reason = "",
  nowMs = Date.now()
): Order {
  const nowIso = new Date(nowMs).toISOString();
  const order = ctx.orders.find((o) => o.id === orderId && !o.deletedAt);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  if (order.buyerId !== actorId && order.sellerId !== actorId) {
    throw new Error("Bạn không thuộc đơn hàng này.");
  }
  if (order.status !== "shipped" || !order.shippedAt) {
    throw new Error("Chỉ yêu cầu đối soát khi đơn đã bàn giao và đang chờ xác nhận nhận hàng.");
  }

  const shippedMs = new Date(order.shippedAt).getTime();
  if (nowMs - shippedMs < RECONCILIATION_HOURS * 3_600_000) {
    throw new Error(
      `Chỉ có thể yêu cầu sàn hỗ trợ đối soát sau ${RECONCILIATION_HOURS} giờ kể từ lúc bàn giao.`
    );
  }

  const cleanReason =
    reason.trim() ||
    `Quá ${RECONCILIATION_HOURS} giờ kể từ lúc bàn giao nhưng chưa hoàn tất xác nhận nhận hàng.`;

  order.previousStatus = order.status;
  order.status = "needs_reconciliation";
  order.dispute = {
    kind: "reconciliation",
    reason: cleanReason,
    status: "open",
    requestedBy: actorId,
    requestedByName: actorName,
    openedAt: nowIso,
  };

  pushOrderHistory(
    order,
    `${actorName} đã gửi yêu cầu sàn hỗ trợ đối soát sau 48 giờ (${cleanReason}).`,
    nowIso
  );
  return order;
}

/**
 * Admin chốt kết quả đối soát: giải ngân cho người bán hoặc hoàn tiền cho người mua.
 */
export function resolveReconciliationInContext(
  ctx: DomainContext,
  orderId: string,
  outcome: "complete" | "refund",
  note = "",
  nowMs = Date.now()
): Order {
  const nowIso = new Date(nowMs).toISOString();
  const order = ctx.orders.find((o) => o.id === orderId && !o.deletedAt);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  if (order.status !== "needs_reconciliation") {
    throw new Error("Đơn không ở trạng thái chờ hỗ trợ đối soát.");
  }

  const cleanNote = note.trim();
  if (order.dispute) {
    order.dispute.status = "resolved";
    order.dispute.outcome = outcome;
    order.dispute.resolvedAt = nowIso;
  }

  if (outcome === "complete") {
    return settleOrderToSeller(
      ctx,
      order,
      nowIso,
      `Admin đối soát hoàn tất${cleanNote ? ` (${cleanNote})` : ""}`
    );
  }

  refundOrderHold(ctx, order, false, nowIso);
  if (cleanNote) {
    pushOrderHistory(order, `Admin đối soát hoàn tiền cho người mua: ${cleanNote}`, nowIso);
  }
  return order;
}

export interface WithdrawalContext extends DomainContext {
  walletWithdrawals: WalletWithdrawal[];
}

export function requestWithdrawalInContext(
  ctx: WithdrawalContext,
  params: {
    profile: Profile;
    amount: number;
    bankName: string;
    bankAccountNumber: string;
    bankAccountName: string;
    note?: string;
    nowMs?: number;
  }
): WalletWithdrawal {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const amount = validatePositiveVnd(params.amount);
  if (amount < 20_000 || amount > 20_000_000) {
    throw new Error("Số tiền rút mỗi lần từ 20.000đ đến 20.000.000đ.");
  }

  const bankName = params.bankName.trim();
  const bankAccountNumber = params.bankAccountNumber.trim();
  const bankAccountName = params.bankAccountName.trim();
  if (bankName.length < 2 || bankAccountNumber.length < 5 || bankAccountName.length < 2) {
    throw new Error("Vui lòng nhập đầy đủ thông tin tài khoản ngân hàng nhận tiền.");
  }

  const wallet = requireWallet(ctx.wallets, params.profile.id);
  if (wallet.available < amount) {
    throw new Error("Số dư khả dụng chưa đủ để tạo lệnh rút.");
  }

  wallet.available -= amount;
  wallet.withdrawPending = (wallet.withdrawPending ?? 0) + amount;
  wallet.updatedAt = nowIso;

  const withdrawal: WalletWithdrawal = {
    id: `wd_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    profileId: params.profile.id,
    profileName: params.profile.displayName,
    amount,
    bankName,
    bankAccountNumber,
    bankAccountName,
    note: (params.note ?? "").trim().slice(0, 300),
    status: "pending",
    adminNote: "",
    createdAt: nowIso,
    reviewedAt: null,
    deletedAt: null,
  };
  ctx.walletWithdrawals.unshift(withdrawal);

  appendLedger(
    ctx,
    {
      profileId: params.profile.id,
      type: "wallet_withdraw_request",
      text: `Tạo lệnh rút tiền về ${bankName} (${bankAccountNumber})`,
      referenceId: withdrawal.id,
      deltaAvailable: -amount,
    },
    nowIso
  );

  return withdrawal;
}

export function reviewWithdrawalInContext(
  ctx: WithdrawalContext,
  params: {
    withdrawalId: string;
    decision: "completed" | "rejected";
    adminNote?: string;
    nowMs?: number;
  }
): WalletWithdrawal {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const wd = ctx.walletWithdrawals.find((w) => w.id === params.withdrawalId && !w.deletedAt);
  if (!wd) throw new Error("Không tìm thấy lệnh rút tiền.");
  if (wd.status !== "pending") {
    throw new Error("Lệnh rút tiền này đã được xử lý trước đó.");
  }

  const wallet = requireWallet(ctx.wallets, wd.profileId);
  const currentPending = wallet.withdrawPending ?? 0;
  if (currentPending < wd.amount) {
    throw new Error("Số dư chờ rút của ví không khớp.");
  }

  const cleanNote = (params.adminNote ?? "").trim().slice(0, 400);
  wallet.withdrawPending = currentPending - wd.amount;
  wallet.updatedAt = nowIso;

  if (params.decision === "completed") {
    wallet.withdrawPaid = (wallet.withdrawPaid ?? 0) + wd.amount;
    appendLedger(
      ctx,
      {
        profileId: wd.profileId,
        type: "wallet_withdraw_completed",
        text: `Đã chuyển khoản rút tiền ${wd.amount.toLocaleString("vi-VN")}đ${cleanNote ? ` (${cleanNote})` : ""}`,
        referenceId: wd.id,
        deltaAvailable: 0,
      },
      nowIso
    );
  } else {
    wallet.available += wd.amount;
    appendLedger(
      ctx,
      {
        profileId: wd.profileId,
        type: "wallet_withdraw_rejected",
        text: `Hoàn lại tiền do lệnh rút chưa được duyệt${cleanNote ? ` (${cleanNote})` : ""}`,
        referenceId: wd.id,
        deltaAvailable: wd.amount,
      },
      nowIso
    );
  }

  wd.status = params.decision;
  wd.adminNote = cleanNote;
  wd.reviewedAt = nowIso;
  return wd;
}
