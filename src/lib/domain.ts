import {
  CANCEL_WINDOW_HOURS,
  OFFER_EXPIRY_HOURS,
  computePlatformFee,
  computeSellerNet,
  generateOrderCode,
  toCleanSnapshot,
} from "@/lib/catalog";
import { estimateShipping } from "@/lib/shipping";
import type {
  DeliveryMethod,
  LedgerEntry,
  Listing,
  Offer,
  Order,
  Profile,
  Wallet,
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
  // sellerEarnings là thống kê doanh thu tích lũy (tiền thật đã cộng vào available khi giải ngân),
  // sellerEarningsVirtual là thống kê doanh thu của đối tác ảo. Không cộng trùng vào tổng tiền lưu thông.
  return (
    wallet.available +
    wallet.heldOffers +
    wallet.heldOrders +
    wallet.platformFees +
    wallet.shippingPaid +
    wallet.refundPending +
    wallet.refundPaid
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

export function releaseOfferHold(
  ctx: DomainContext,
  offer: Offer,
  nextStatus: Offer["status"],
  reasonText: string,
  nowIso: string
) {
  const buyerWallet = requireWallet(ctx.wallets, offer.buyerId);
  if (buyerWallet.heldOffers < offer.amount) {
    throw new Error("Khoản đang giữ cho đề nghị không khớp với số dư ví.");
  }
  buyerWallet.heldOffers -= offer.amount;
  buyerWallet.available += offer.amount;
  buyerWallet.updatedAt = nowIso;
  offer.status = nextStatus;
  pushOfferHistory(offer, reasonText, nowIso);
  appendLedger(
    ctx,
    {
      profileId: offer.buyerId,
      type: `offer_${nextStatus}`,
      text: `${reasonText} (+${offer.amount.toLocaleString("vi-VN")}đ về khả dụng)`,
      referenceId: offer.id,
      deltaAvailable: offer.amount,
    },
    nowIso
  );
}

/**
 * Tạo đề nghị mua (1 món hoặc mua gộp nhiều món của cùng 1 người bán).
 * Chỉ giữ tiền hàng từ số dư khả dụng của người mua; cước giao nhận tính riêng sau.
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
  if (buyerWallet.available < amount) {
    throw new Error("Số dư khả dụng trong ví chưa đủ để giữ tiền cho đề nghị này.");
  }

  buyerWallet.available -= amount;
  buyerWallet.heldOffers += amount;
  buyerWallet.updatedAt = nowIso;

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
    expiresAt,
    history: [{ at: nowIso, text: "Giữ riêng tiền hàng cho đề nghị (chưa gồm cước giao)." }],
    createdAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
  };

  ctx.offers.unshift(offer);
  appendLedger(
    ctx,
    {
      profileId: params.buyer.id,
      type: "offer_hold",
      text: `Giữ tiền hàng đề nghị mua (${offer.snapshots.map((s) => s.title).join(", ")})`,
      referenceId: offer.id,
      deltaAvailable: -amount,
    },
    nowIso
  );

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
  const offer = ctx.offers.find((o) => o.id === offerId && !o.deletedAt);
  if (!offer) throw new Error("Không tìm thấy đề nghị.");
  if (offer.sellerId !== sellerId) throw new Error("Chỉ người bán mới được đề nghị giá lại.");
  if (!isLiveOffer(offer)) throw new Error("Đề nghị đã đóng.");
  if (nowMs >= new Date(offer.expiresAt).getTime()) {
    throw new Error("Đề nghị đã hết hạn.");
  }

  const counterAmount = validatePositiveVnd(newAmount);
  offer.counterAmount = counterAmount;
  offer.status = "countered";
  pushOfferHistory(
    offer,
    `Người bán đề nghị giá mới ${counterAmount.toLocaleString("vi-VN")}đ; chưa đổi khoản đang giữ.`,
    nowIso
  );
  return offer;
}

/**
 * Chấp nhận đề nghị giá (khóa nguyên tử tất cả món -> reserved, hủy & hoàn tiền các offer giao cắt, tạo đơn).
 */
export function acceptOfferInContext(
  ctx: DomainContext,
  offerId: string,
  actorId: string,
  mode: "seller_accept" | "buyer_accept_counter",
  nowMs = Date.now()
): Order {
  const nowIso = new Date(nowMs).toISOString();
  const offer = ctx.offers.find((o) => o.id === offerId && !o.deletedAt);
  if (!offer) throw new Error("Không tìm thấy đề nghị.");
  if (!isLiveOffer(offer)) throw new Error("Đề nghị này đã được xử lý trước đó.");
  if (nowMs >= new Date(offer.expiresAt).getTime()) {
    throw new Error("Đề nghị đã quá hạn 24 giờ.");
  }

  const buyerWallet = requireWallet(ctx.wallets, offer.buyerId);

  if (mode === "seller_accept") {
    if (offer.sellerId !== actorId) {
      throw new Error("Chỉ chủ món mới được chấp nhận đề nghị.");
    }
    if (offer.status === "countered") {
      throw new Error("Đang chờ người mua phản hồi giá mới bạn vừa đề xuất.");
    }
  } else {
    if (offer.buyerId !== actorId) {
      throw new Error("Chỉ người mua mới được đồng ý mức giá đề xuất lại.");
    }
    if (offer.status !== "countered" || offer.counterAmount === null) {
      throw new Error("Không có đề xuất giá mới để đồng ý.");
    }
    const delta = offer.counterAmount - offer.amount;
    if (delta > 0 && buyerWallet.available < delta) {
      throw new Error("Số dư khả dụng trong ví không đủ để bù chênh lệch giá mới.");
    }
    if (delta !== 0) {
      buyerWallet.available -= delta;
      buyerWallet.heldOffers += delta;
      buyerWallet.updatedAt = nowIso;
      appendLedger(
        ctx,
        {
          profileId: offer.buyerId,
          type: "counter_adjust",
          text: "Điều chỉnh tiền giữ theo mức giá người bán đề nghị",
          referenceId: offer.id,
          deltaAvailable: -delta,
        },
        nowIso
      );
    }
    offer.amount = offer.counterAmount;
    offer.counterAmount = null;
  }

  // Kiểm tra và khóa nguyên tử tất cả món trong đề nghị
  const items = offer.listingIds.map((pid) => {
    const found = ctx.listings.find((l) => l.id === pid && !l.deletedAt);
    if (!found || found.status !== "available") {
      throw new Error("Một món trong đề nghị không còn khả dụng để chốt đơn.");
    }
    return found;
  });

  for (const item of items) {
    item.status = "reserved";
    item.updatedAt = nowIso;
  }

  if (buyerWallet.heldOffers < offer.amount) {
    throw new Error("Số tiền đang giữ không khớp với đề nghị.");
  }
  buyerWallet.heldOffers -= offer.amount;
  buyerWallet.heldOrders += offer.amount;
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
    amount: offer.amount,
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
        text: "Đã chốt đề nghị và chuyển tiền hàng sang giữ cho đơn; chờ thống nhất giao nhận.",
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
  };

  ctx.orders.unshift(order);
  offer.status = "accepted";
  offer.orderId = order.id;
  pushOfferHistory(offer, `Đã chốt thành đơn ${order.orderCode}.`, nowIso);

  appendLedger(
    ctx,
    {
      profileId: offer.buyerId,
      type: "order_lock",
      text: `Chuyển khoản giữ sang đơn ${order.orderCode} (không trừ tiền lần hai)`,
      referenceId: order.id,
      deltaAvailable: 0,
    },
    nowIso
  );

  // Tự động hủy & hoàn tiền cho mọi đề nghị sống khác có giao cắt món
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
        "Món trong đề nghị đã có người chốt đơn; hoàn tiền giữ về ví người mua.",
        nowIso
      );
    }
  }

  return order;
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
  pushOfferHistory(offer, "Người mua giữ mức giá ban đầu, chưa đồng ý giá đề xuất lại.", nowIso);
  return offer;
}

export function setOrderDeliveryInContext(
  ctx: DomainContext,
  params: {
    orderId: string;
    actorId: string;
    method: DeliveryMethod;
    senderAddress?: string;
    recipientAddress?: string;
    payer?: "buyer" | "seller";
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
  if (order.delivery?.paymentStatus === "paid_demo") {
    throw new Error("Cước đã thanh toán mô phỏng; nếu muốn đổi cần hủy đơn trước bàn giao.");
  }

  if (params.method === "platform") {
    if (!params.agreedInChat) {
      throw new Error("Cần xác nhận đã thống nhất trong chat trước khi chọn sàn giao.");
    }
    const payer = params.payer;
    if (payer !== "buyer" && payer !== "seller") {
      throw new Error("Chọn bên trả cước (người mua hoặc người bán).");
    }
    const senderAddress = params.senderAddress?.trim() ?? "";
    const recipientAddress = params.recipientAddress?.trim() ?? "";
    const shipping = estimateShipping({ senderAddress, recipientAddress });

    order.delivery = {
      method: "platform",
      senderAddress,
      recipientAddress,
      payer,
      fee: shipping.quote,
      shipping,
      agreedInChat: true,
      paymentStatus: shipping.quote === 0 ? "not_required" : "unpaid_demo",
      status: "awaiting_payment",
    };
    pushOrderHistory(
      order,
      "Đã ghi thỏa thuận dùng dịch vụ giao của sàn (cước tách riêng với tiền hàng).",
      nowIso
    );
  } else {
    order.delivery = {
      method: params.method,
      payer: "none",
      fee: 0,
      paymentStatus: "not_required",
      status: "arranged",
    };
    pushOrderHistory(
      order,
      params.method === "pickup"
        ? "Đã chọn người mua tự đến lấy trực tiếp."
        : "Đã chọn người bán tự giao trực tiếp.",
      nowIso
    );
  }

  order.status = "ready";
  return order;
}

export function payOrderDeliveryInContext(
  ctx: DomainContext,
  orderId: string,
  actorId: string,
  nowMs = Date.now()
): Order {
  const nowIso = new Date(nowMs).toISOString();
  const order = ctx.orders.find((o) => o.id === orderId && !o.deletedAt);
  if (!order) throw new Error("Không tìm thấy đơn hàng.");
  const delivery = order.delivery;
  if (order.status !== "ready" || !delivery || delivery.method !== "platform") {
    throw new Error("Đơn chưa chọn phương án dịch vụ giao của sàn.");
  }
  if (delivery.paymentStatus !== "unpaid_demo") {
    throw new Error("Cước đã thanh toán hoặc không cần thanh toán.");
  }
  if (delivery.fee === null || delivery.fee < 0) {
    throw new Error("Tuyến đường chưa đo được cước mẫu; không thể thanh toán mô phỏng.");
  }

  const payerId = delivery.payer === "buyer" ? order.buyerId : order.sellerId;
  const payerProfile = ctx.profiles.find((p) => p.id === payerId);
  if (actorId !== payerId && !(payerProfile?.isVirtual && (actorId === order.buyerId || actorId === order.sellerId))) {
    throw new Error("Chỉ bên chịu cước mới thực hiện trả cước.");
  }

  const payerWallet = requireWallet(ctx.wallets, payerId);
  if (payerWallet.available < delivery.fee) {
    throw new Error("Ví của bên chịu cước không đủ số dư khả dụng.");
  }

  payerWallet.available -= delivery.fee;
  payerWallet.shippingPaid += delivery.fee;
  payerWallet.updatedAt = nowIso;

  delivery.payment = {
    payer: delivery.payer as "buyer" | "seller",
    sourceId: payerId,
    amount: delivery.fee,
    paidAt: nowIso,
    isSimulation: true,
  };
  delivery.paymentStatus = "paid_demo";

  pushOrderHistory(order, "Đã trả riêng cước vận chuyển mô phỏng; tiền hàng vẫn giữ an toàn.", nowIso);
  appendLedger(
    ctx,
    {
      profileId: payerId,
      type: "delivery_payment",
      text: `Trả cước giao mô phỏng cho đơn ${order.orderCode}`,
      referenceId: order.id,
      deltaAvailable: -delivery.fee,
    },
    nowIso
  );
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
      "Người mua đã xác nhận tiếp tục mua (lưu ý: bước này KHÔNG giải ngân cho người bán).",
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
    throw new Error("Cần có xác nhận tiếp tục mua và chọn phương thức giao trước khi bàn giao.");
  }
  if (
    order.delivery.method === "platform" &&
    !["paid_demo", "not_required"].includes(order.delivery.paymentStatus)
  ) {
    throw new Error("Cần thanh toán cước dịch vụ giao trước khi bàn giao.");
  }
  const cleanImage = handoverImageUrl.trim();
  if (!cleanImage) {
    throw new Error("Người bán bắt buộc tải lên ảnh bàn giao hàng.");
  }

  order.handoverImageUrl = cleanImage;
  order.shippedAt = nowIso;
  order.status = "shipped";
  if (order.delivery.method === "platform") {
    order.delivery.status = "handed_over";
  }
  pushOrderHistory(
    order,
    isVirtualStep
      ? "Đối tác ảo đã bàn giao hàng kèm ảnh minh họa."
      : "Người bán đã bàn giao hàng kèm ảnh xác nhận.",
    nowIso
  );
  return order;
}

/**
 * CHỈ hàm này mới giải ngân 97% cho người bán và 3% phí sàn.
 * Tuyệt đối từ chối nếu đơn chưa bàn giao hoặc đang disputed / return_*.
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
    throw new Error("Đơn chưa bàn giao hoặc đang có tranh chấp/hoàn trả nên bị chặn giải ngân.");
  }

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

  pushOrderHistory(
    order,
    `Người mua xác nhận đã nhận hàng: giải ngân ${sellerNet.toLocaleString("vi-VN")}đ cho người bán và ${fee.toLocaleString("vi-VN")}đ phí sàn (3%).`,
    nowIso
  );

  appendLedger(
    ctx,
    {
      profileId: order.sellerId,
      type: "order_settle",
      text: `Nhận tiền bán đơn ${order.orderCode} (97% sau phí sàn 3%)`,
      referenceId: order.id,
      deltaAvailable: order.sellerIsVirtual ? 0 : sellerNet,
    },
    nowIso
  );

  return order;
}

function refundPreHandoverDelivery(ctx: DomainContext, order: Order, nowIso: string) {
  const delivery = order.delivery;
  const handedOver =
    Boolean(order.shippedAt) ||
    Boolean(order.handoverImageUrl) ||
    ["shipped", "return_requested", "return_approved", "return_in_transit", "completed"].includes(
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

  // Nếu đã bàn giao -> chuyển sang yêu cầu hoàn trả thay vì hủy trực tiếp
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
    reason: cleanReason,
    status: "open",
    openedAt: nowIso,
  };
  pushOrderHistory(order, `Đã mở tranh chấp (${cleanReason}); tạm khóa giải ngân.`, nowIso);
  return order;
}
