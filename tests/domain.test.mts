import assert from "node:assert/strict";
import test from "node:test";
import {
  acceptOfferInContext,
  cancelOrderInContext,
  confirmBuyInContext,
  createOfferInContext,
  openDisputeInContext,
  receiveOrderInContext,
  reconcileExpiredOffersInContext,
  requestReconciliationInContext,
  requestWithdrawalInContext,
  resolveReconciliationInContext,
  reviewWithdrawalInContext,
  setOrderDeliveryInContext,
  sumAllWallets,
  tryAcceptOfferInContext,
  withdrawOrRejectOfferInContext,
  type DomainContext,
  type WithdrawalContext,
} from "@/lib/domain";
import { estimateShipping } from "@/lib/shipping";
import type { Listing, Profile, Wallet } from "@/types/secondhand";

function makeProfile(id: string, name: string, isVirtual = false): Profile {
  const nowIso = new Date().toISOString();
  return {
    id,
    displayName: name,
    identifier: `${id}@test.local`,
    method: isVirtual ? "virtual" : "email",
    district: "Cầu Giấy",
    isVirtual,
    createdAt: nowIso,
    deletedAt: null,
  };
}

function makeWallet(profileId: string, available: number): Wallet {
  return {
    profileId,
    available,
    heldOffers: 0,
    heldOrders: 0,
    sellerEarnings: 0,
    sellerEarningsVirtual: 0,
    platformFees: 0,
    shippingPaid: 0,
    refundPending: 0,
    refundPaid: 0,
    updatedAt: new Date().toISOString(),
  };
}

function makeListing(id: string, seller: Profile, price: number): Listing {
  const nowIso = new Date().toISOString();
  return {
    id,
    sellerId: seller.id,
    sellerName: seller.displayName,
    sellerIsVirtual: seller.isVirtual,
    title: `Món ${id}`,
    description: "Mô tả hợp lệ để test",
    price,
    category: "Nội thất",
    condition: "Đã sử dụng",
    district: "Cầu Giấy",
    meetupSpot: "Sảnh R4 Royal City",
    negotiable: true,
    imageUrl: "data:image/png;base64,AAAA",
    imageUrls: [],
    status: "available",
    confirmedAt: nowIso,
    urgentFair: false,
    allowFairRec: true,
    fairDismissedUntil: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
  };
}

function buildContext(): {
  ctx: DomainContext;
  buyerA: Profile;
  buyerB: Profile;
  seller: Profile;
} {
  const buyerA = makeProfile("buyer-a", "Người mua A");
  const buyerB = makeProfile("buyer-b", "Người mua B");
  const seller = makeProfile("seller-real", "Người bán thật");
  const ctx: DomainContext = {
    profiles: [buyerA, buyerB, seller],
    wallets: [
      makeWallet(buyerA.id, 1_000_000),
      makeWallet(buyerB.id, 1_000_000),
      makeWallet(seller.id, 0),
    ],
    listings: [
      makeListing("item-1", seller, 200_000),
      makeListing("item-2", seller, 300_000),
      makeListing("item-3", seller, 700_000),
    ],
    offers: [],
    orders: [],
    ledger: [],
  };
  return { ctx, buyerA, buyerB, seller };
}

test("Offer KHÔNG khóa tiền trước; chỉ giữ tiền khi người bán nhận, tự hủy offer giao cắt & offer khác khi thiếu số dư", () => {
  const { ctx, buyerA, buyerB, seller } = buildContext();
  const initialTotal = sumAllWallets(ctx.wallets);

  // Buyer A gửi offer cho item-1 và một offer khác cho item-3 (tổng 180k + 650k = 830k < 1tr)
  const offerA = createOfferInContext(ctx, {
    buyer: buyerA,
    listingIds: ["item-1"],
    amount: 180_000,
  });
  // Buyer B gửi offer mua gộp item-1 + item-2 và 1 offer khác cho item-3
  const offerB = createOfferInContext(ctx, {
    buyer: buyerB,
    listingIds: ["item-1", "item-2"],
    amount: 450_000,
  });
  const offerB2 = createOfferInContext(ctx, {
    buyer: buyerB,
    listingIds: ["item-3"],
    amount: 650_000,
  });

  // Ví của cả 2 người mua chưa bị trừ tiền
  assert.equal(ctx.wallets[0].available, 1_000_000);
  assert.equal(ctx.wallets[0].heldOffers, 0);
  assert.equal(ctx.wallets[1].available, 1_000_000);
  assert.equal(ctx.wallets[1].heldOffers, 0);
  assert.equal(sumAllWallets(ctx.wallets), initialTotal);

  // Người bán chấp nhận offerB (450k): khóa tiền Buyer B (còn 550k), khóa item-1 & item-2,
  // tự hủy offerA (superseded) và tự hủy offerB2 (650k > 550k còn lại của Buyer B)
  const order = acceptOfferInContext(ctx, offerB.id, seller.id, "seller_accept");

  assert.equal(offerA.status, "superseded");
  assert.equal(offerB2.status, "insufficient_balance");
  assert.equal(ctx.wallets[0].available, 1_000_000);
  assert.equal(ctx.wallets[1].available, 550_000);
  assert.equal(ctx.wallets[1].heldOrders, 450_000);
  assert.equal(ctx.listings[0].status, "reserved");
  assert.equal(ctx.listings[1].status, "reserved");
  assert.ok(order.orderCode.startsWith("SDS-"));
  assert.equal(sumAllWallets(ctx.wallets), initialTotal);
  assert.equal(order.productSnapshots[0].imageUrl, "");
});

test("Cho phép gửi offer khi thiếu ví trong thời hạn 1 giờ nạp bổ sung; quá 1 giờ vẫn thiếu thì tự hủy", () => {
  const { ctx, seller } = buildContext();
  const poorBuyer = makeProfile("buyer-poor", "Người mua ví mỏng");
  ctx.profiles.push(poorBuyer);
  ctx.wallets.push(makeWallet(poorBuyer.id, 50_000));

  const t0 = 1_750_000_000_000;
  const offer = createOfferInContext(ctx, {
    buyer: poorBuyer,
    listingIds: ["item-1"],
    amount: 200_000,
    nowMs: t0,
  });
  assert.equal(offer.needsTopup, true);
  assert.ok(offer.fundingDeadlineAt);

  // Trong hạn 1 giờ (phút thứ 30) nếu seller bấm accept vẫn chưa bị hủy, báo chờ nạp
  const midRes = tryAcceptOfferInContext(ctx, offer.id, seller.id, "seller_accept", t0 + 30 * 60_000);
  assert.equal(midRes.ok, false);
  assert.equal(midRes.offerCancelled, false);
  assert.equal(offer.status, "pending");

  // Quá 1 giờ (phút thứ 65) chưa nạp đủ -> tự hủy insufficient_balance
  const changed = reconcileExpiredOffersInContext(ctx, t0 + 65 * 60_000);
  assert.equal(changed, true);
  assert.equal(offer.status, "insufficient_balance");

  // Trường hợp nạp đủ tiền trong vòng 1 giờ -> chấp nhận thành công
  const offer2 = createOfferInContext(ctx, {
    buyer: poorBuyer,
    listingIds: ["item-1"],
    amount: 200_000,
    nowMs: t0 + 70 * 60_000,
  });
  ctx.wallets[3].available += 150_000; // đủ 200_000đ
  const order = acceptOfferInContext(ctx, offer2.id, seller.id, "seller_accept", t0 + 90 * 60_000);
  assert.equal(offer2.status, "accepted");
  assert.equal(order.amount, 200_000);
  assert.equal(ctx.wallets[3].available, 0);
  assert.equal(ctx.wallets[3].heldOrders, 200_000);
});

test("Tách bạch Xác nhận mua và Đã nhận hàng; phí bảo vệ Beta 0đ (người bán nhận 100%) & ship ngoài sàn", () => {
  const { ctx, buyerA, seller } = buildContext();
  const initialTotal = sumAllWallets(ctx.wallets);

  const offer = createOfferInContext(ctx, {
    buyer: buyerA,
    listingIds: ["item-1"],
    amount: 200_000,
  });
  const order = acceptOfferInContext(ctx, offer.id, seller.id, "seller_accept");

  // Confirm buy KHÔNG giải ngân
  confirmBuyInContext(ctx, order.id, buyerA.id);
  assert.equal(order.status, "awaiting_delivery");
  assert.equal(ctx.wallets[2].sellerEarnings, 0);

  // Thỏa thuận ship chia đôi ngoài sàn -> không trừ ví tiền hàng
  setOrderDeliveryInContext(ctx, {
    orderId: order.id,
    actorId: buyerA.id,
    method: "platform",
    payer: "split",
    meetupSpot: "Sảnh R4 Royal City",
    meetupTime: "19:30 tối nay",
  });
  assert.equal(order.status, "ready");
  assert.equal(order.delivery?.payer, "split");
  assert.equal(order.delivery?.paymentStatus, "outside_platform");
  assert.equal(ctx.wallets[0].shippingPaid, 0);

  order.handoverImageUrl = "/brand/empty-order.png";
  order.shippedAt = new Date().toISOString();
  order.status = "shipped";

  // Chỉ receive_order mới giải ngân (Beta 0đ phí sàn)
  receiveOrderInContext(ctx, order.id, buyerA.id);
  assert.equal(order.status, "completed");
  assert.equal(order.fee, 0);
  assert.equal(order.sellerNet, 200_000);
  assert.equal(ctx.wallets[2].sellerEarnings, 200_000);
  assert.equal(ctx.wallets[2].platformFees, 0);
  assert.equal(ctx.wallets[0].heldOrders, 0);
  assert.equal(ctx.listings[0].status, "sold");
  assert.equal(sumAllWallets(ctx.wallets), initialTotal);
});

test("Cửa sổ hủy 6 giờ, rút đề nghị kèm lý do, tranh chấp và đối soát sau 48 giờ", () => {
  const { ctx, buyerA, seller } = buildContext();
  const initialTotal = sumAllWallets(ctx.wallets);
  const now = 1_750_000_000_000;

  const offWithdraw = createOfferInContext(ctx, {
    buyer: buyerA,
    listingIds: ["item-2"],
    amount: 250_000,
    nowMs: now,
  });
  assert.throws(
    () => withdrawOrRejectOfferInContext(ctx, offWithdraw.id, buyerA.id, "withdraw", "", now + 500),
    /lý do/i
  );
  withdrawOrRejectOfferInContext(ctx, offWithdraw.id, buyerA.id, "withdraw", "Đổi ý", now + 1000);
  assert.equal(ctx.wallets[0].available, 1_000_000);

  const offOrder = createOfferInContext(ctx, {
    buyer: buyerA,
    listingIds: ["item-1"],
    amount: 200_000,
    nowMs: now,
  });
  const order = acceptOfferInContext(ctx, offOrder.id, seller.id, "seller_accept", now);

  assert.throws(
    () => cancelOrderInContext(ctx, order.id, buyerA.id, "Hủy muộn", now + 7 * 3_600_000),
    /6 giờ/
  );

  // Chuyển sang đã bàn giao
  order.status = "shipped";
  order.shippedAt = new Date(now + 8 * 3_600_000).toISOString();

  // Trước 48h không được yêu cầu đối soát
  assert.throws(
    () =>
      requestReconciliationInContext(
        ctx,
        order.id,
        seller.id,
        seller.displayName,
        "",
        now + 20 * 3_600_000
      ),
    /48 giờ/
  );

  // Sau 48h người bán (hoặc người mua) gửi yêu cầu đối soát -> chặn tự giải ngân -> Admin chốt giải ngân
  requestReconciliationInContext(
    ctx,
    order.id,
    seller.id,
    seller.displayName,
    "Người mua chưa bấm xác nhận sau 48h",
    now + 57 * 3_600_000
  );
  assert.equal(order.status, "needs_reconciliation");
  assert.throws(() => receiveOrderInContext(ctx, order.id, buyerA.id), /chặn|đối soát/);

  resolveReconciliationInContext(ctx, order.id, "complete", "Đã kiểm tra ảnh bàn giao hợp lệ");
  assert.equal(order.status, "completed");
  assert.equal(ctx.wallets[2].available, 200_000);
  assert.equal(sumAllWallets(ctx.wallets), initialTotal);

  // Test mở tranh chấp ở đơn khác
  const offOrder2 = createOfferInContext(ctx, {
    buyer: buyerA,
    listingIds: ["item-2"],
    amount: 300_000,
    nowMs: now + 60 * 3_600_000,
  });
  const order2 = acceptOfferInContext(ctx, offOrder2.id, seller.id, "seller_accept", now + 60 * 3_600_000);
  order2.status = "shipped";
  openDisputeInContext(ctx, order2.id, buyerA.id, "Hàng sai mô tả", now + 61 * 3_600_000);
  assert.equal(order2.status, "disputed");
  assert.throws(() => receiveOrderInContext(ctx, order2.id, buyerA.id), /tranh chấp|chặn/);
});

test("Ước tính cước Gửi hộ giữ nguyên hàm lõi tương thích", () => {
  const q1 = estimateShipping({
    senderAddress: "Điểm gửi mẫu A, Hà Nội (địa chỉ hư cấu)",
    recipientAddress: "Điểm nhận mẫu B, Hà Nội (địa chỉ hư cấu)",
    packing: true,
    warehouseId: "warehouse-kimvan",
    warehouseMode: "pickup",
  });
  assert.equal(q1.totalKm, 8);
  assert.equal(q1.quote, 48_000);
});

test("Rút tiền ví khóa nguyên tử: chống rút đúp, duyệt rút & từ chối hoàn ví bảo toàn tổng tiền", () => {
  const { ctx, buyerA } = buildContext();
  const wCtx: WithdrawalContext = { ...ctx, walletWithdrawals: [] };
  const initialTotal = sumAllWallets(wCtx.wallets);

  // Rút 600k (khả dụng còn 400k, đang chờ rút 600k)
  const wd1 = requestWithdrawalInContext(wCtx, {
    profile: buyerA,
    amount: 600_000,
    bankName: "Vietcombank",
    bankAccountNumber: "001100999888",
    bankAccountName: "NGUYEN VAN A",
  });
  assert.equal(wd1.status, "pending");
  assert.equal(wCtx.wallets[0].available, 400_000);
  assert.equal(wCtx.wallets[0].withdrawPending, 600_000);
  assert.equal(sumAllWallets(wCtx.wallets), initialTotal);

  // Bấm đúp rút thêm 600k nữa -> phải bị chặn vì available chỉ còn 400k
  assert.throws(
    () =>
      requestWithdrawalInContext(wCtx, {
        profile: buyerA,
        amount: 600_000,
        bankName: "Vietcombank",
        bankAccountNumber: "001100999888",
        bankAccountName: "NGUYEN VAN A",
      }),
    /chưa đủ/i
  );

  // Admin từ chối -> hoàn lại đúng 600k về available
  reviewWithdrawalInContext(wCtx, {
    withdrawalId: wd1.id,
    decision: "rejected",
    adminNote: "Sai tên chủ tài khoản",
  });
  assert.equal(wd1.status, "rejected");
  assert.equal(wCtx.wallets[0].available, 1_000_000);
  assert.equal(wCtx.wallets[0].withdrawPending, 0);
  assert.equal(sumAllWallets(wCtx.wallets), initialTotal);

  // Chặn duyệt lại lệnh đã xử lý
  assert.throws(
    () =>
      reviewWithdrawalInContext(wCtx, {
        withdrawalId: wd1.id,
        decision: "completed",
      }),
    /đã được xử lý/i
  );

  // Tạo lệnh rút mới 300k & Admin duyệt hoàn tất
  const wd2 = requestWithdrawalInContext(wCtx, {
    profile: buyerA,
    amount: 300_000,
    bankName: "Techcombank",
    bankAccountNumber: "190333444555",
    bankAccountName: "NGUYEN VAN A",
  });
  reviewWithdrawalInContext(wCtx, {
    withdrawalId: wd2.id,
    decision: "completed",
    adminNote: "FT123456",
  });
  assert.equal(wd2.status, "completed");
  assert.equal(wCtx.wallets[0].available, 700_000);
  assert.equal(wCtx.wallets[0].withdrawPending, 0);
  assert.equal(wCtx.wallets[0].withdrawPaid, 300_000);
  assert.equal(sumAllWallets(wCtx.wallets), initialTotal);
});
