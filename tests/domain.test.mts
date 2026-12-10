import assert from "node:assert/strict";
import test from "node:test";
import {
  acceptOfferInContext,
  cancelOrderInContext,
  confirmBuyInContext,
  createOfferInContext,
  openDisputeInContext,
  receiveOrderInContext,
  sumAllWallets,
  withdrawOrRejectOfferInContext,
  type DomainContext,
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
    negotiable: true,
    imageUrl: "data:image/png;base64,AAAA",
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
    ],
    offers: [],
    orders: [],
    ledger: [],
  };
  return { ctx, buyerA, buyerB, seller };
}

test("Bảo toàn tổng tiền ví khi gửi đề nghị, mua gộp và hoàn tiền đề nghị giao cắt", () => {
  const { ctx, buyerA, buyerB, seller } = buildContext();
  const initialTotal = sumAllWallets(ctx.wallets);

  // Buyer A gửi đề nghị 1 món (item-1)
  const offerA = createOfferInContext(ctx, {
    buyer: buyerA,
    listingIds: ["item-1"],
    amount: 180_000,
  });

  // Buyer B gửi đề nghị mua gộp (item-1 + item-2)
  const offerB = createOfferInContext(ctx, {
    buyer: buyerB,
    listingIds: ["item-1", "item-2"],
    amount: 450_000,
  });

  assert.equal(ctx.wallets[0].available, 820_000);
  assert.equal(ctx.wallets[0].heldOffers, 180_000);
  assert.equal(ctx.wallets[1].available, 550_000);
  assert.equal(ctx.wallets[1].heldOffers, 450_000);
  assert.equal(sumAllWallets(ctx.wallets), initialTotal);

  // Người bán chấp nhận đề nghị mua gộp của Buyer B -> khóa nguyên tử item-1 & item-2, tự hoàn tiền Buyer A
  const order = acceptOfferInContext(ctx, offerB.id, seller.id, "seller_accept");

  assert.equal(offerA.status, "superseded");
  assert.equal(ctx.wallets[0].available, 1_000_000);
  assert.equal(ctx.wallets[0].heldOffers, 0);
  assert.equal(ctx.wallets[1].heldOffers, 0);
  assert.equal(ctx.wallets[1].heldOrders, 450_000);
  assert.equal(ctx.listings[0].status, "reserved");
  assert.equal(ctx.listings[1].status, "reserved");
  assert.equal(sumAllWallets(ctx.wallets), initialTotal);

  // Kiểm tra snapshot đơn hàng không giữ chuỗi data:image base64
  assert.equal(order.productSnapshots[0].imageUrl, "");
});

test("Tách bạch Xác nhận mua và Đã nhận hàng, tính đúng phí sàn 3% khi hoàn tất", () => {
  const { ctx, buyerA, seller } = buildContext();
  const initialTotal = sumAllWallets(ctx.wallets);

  const offer = createOfferInContext(ctx, {
    buyer: buyerA,
    listingIds: ["item-1"],
    amount: 200_000,
  });
  const order = acceptOfferInContext(ctx, offer.id, seller.id, "seller_accept");

  // Confirm buy KHÔNG được giải ngân
  confirmBuyInContext(ctx, order.id, buyerA.id);
  assert.equal(order.status, "awaiting_delivery");
  assert.equal(ctx.wallets[2].sellerEarnings, 0);

  // Giả lập chọn giao nhận và bàn giao
  order.delivery = {
    method: "pickup",
    payer: "none",
    fee: 0,
    paymentStatus: "not_required",
    status: "arranged",
  };
  order.status = "ready";
  order.handoverImageUrl = "/virtual-handover.svg";
  order.shippedAt = new Date().toISOString();
  order.status = "shipped";

  // Chỉ receive_order mới giải ngân 97% / 3%
  receiveOrderInContext(ctx, order.id, buyerA.id);
  assert.equal(order.status, "completed");
  assert.equal(order.fee, 6_000);
  assert.equal(order.sellerNet, 194_000);
  assert.equal(ctx.wallets[2].sellerEarnings, 194_000);
  assert.equal(ctx.wallets[2].platformFees, 6_000);
  assert.equal(ctx.wallets[0].heldOrders, 0);
  assert.equal(ctx.listings[0].status, "sold");
  assert.equal(sumAllWallets(ctx.wallets), initialTotal);
});

test("Cửa sổ hủy 6 giờ, rút đề nghị kèm lý do, và tranh chấp chặn giải ngân", () => {
  const { ctx, buyerA, seller } = buildContext();
  const now = 1_750_000_000_000;

  const offWithdraw = createOfferInContext(ctx, {
    buyer: buyerA,
    listingIds: ["item-2"],
    amount: 250_000,
    nowMs: now,
  });
  assert.throws(
    () => withdrawOrRejectOfferInContext(ctx, offWithdraw.id, buyerA.id, "withdraw", ""),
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

  // Sau 7 giờ không được hủy trực tiếp
  assert.throws(
    () => cancelOrderInContext(ctx, order.id, buyerA.id, "Hủy muộn", now + 7 * 3_600_000),
    /6 giờ/
  );

  // Mở tranh chấp sẽ chặn giải ngân
  order.status = "shipped";
  openDisputeInContext(ctx, order.id, buyerA.id, "Hàng sai mô tả", now + 7 * 3_600_000);
  assert.equal(order.status, "disputed");
  assert.throws(() => receiveOrderInContext(ctx, order.id, buyerA.id), /tranh chấp|chặn/);
});

test("Ước tính cước Gửi hộ chỉ tính chặng có hàng 6.000đ/km và trả null với địa chỉ ngoài bảng mẫu", () => {
  const q1 = estimateShipping({
    senderAddress: "Điểm gửi mẫu A, Hà Nội (địa chỉ hư cấu)",
    recipientAddress: "Điểm nhận mẫu B, Hà Nội (địa chỉ hư cấu)",
    packing: true,
    warehouseId: "warehouse-kimvan",
    warehouseMode: "pickup",
  });
  assert.equal(q1.totalKm, 8);
  assert.equal(q1.quote, 48_000);

  const qUnknown = estimateShipping({
    senderAddress: "Số 10 Xuân Thủy, Cầu Giấy",
    recipientAddress: "Số 20 Tây Sơn, Đống Đa",
    packing: false,
  });
  assert.equal(qUnknown.quote, null);
  assert.equal(qUnknown.status, "pending_measurement");
  assert.ok(qUnknown.mapsUrl.startsWith("https://www.google.com/maps/dir/?"));
});
