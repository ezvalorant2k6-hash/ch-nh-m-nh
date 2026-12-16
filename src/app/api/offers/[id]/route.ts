import { NextRequest, NextResponse } from "next/server";
import {
  jsonError,
  requireUserPhone,
  resolveAuthenticatedProfile,
} from "@/lib/api-helpers";
import { isSandboxModeEnabled } from "@/lib/catalog";
import {
  acceptOfferAtomic,
  counterOfferRecord,
  readDatabaseState,
  withdrawOrRejectOfferRecord,
} from "@/lib/storage";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await resolveAuthenticatedProfile();
    if (!user) return jsonError("Vui lòng đăng nhập.", 401);

    const { id } = await context.params;
    const body = (await req.json()) as {
      action?: unknown;
      amount?: unknown;
      reason?: unknown;
    };
    const action = String(body.action ?? "");

    if (action === "accept" || action === "accept_counter" || action === "counter") {
      const phoneErr = requireUserPhone(user);
      if (phoneErr) return jsonError(phoneErr, 400);
    }

    switch (action) {
      case "counter": {
        const res = await counterOfferRecord({
          offerId: id,
          sellerId: user.id,
          amount: Number(body.amount ?? 0),
        });
        if (!res.ok) return jsonError(res.error, res.status);
        return NextResponse.json({ ok: true, offer: res.offer });
      }
      case "accept_counter": {
        const accepted = await acceptOfferAtomic({
          offerId: id,
          actorId: user.id,
          mode: "buyer_accept_counter",
        });
        if (!accepted.ok) return jsonError(accepted.error, 400);
        return NextResponse.json({ ok: true, order: accepted.order });
      }
      case "decline_counter": {
        const res = await withdrawOrRejectOfferRecord({
          offerId: id,
          actorId: user.id,
          mode: "decline_counter",
        });
        if (!res.ok) return jsonError(res.error, res.status);
        return NextResponse.json({ ok: true, offer: res.offer });
      }
      case "accept": {
        const accepted = await acceptOfferAtomic({
          offerId: id,
          actorId: user.id,
          mode: "seller_accept",
        });
        if (!accepted.ok) return jsonError(accepted.error, 400);
        return NextResponse.json({ ok: true, order: accepted.order });
      }
      case "reject": {
        const res = await withdrawOrRejectOfferRecord({
          offerId: id,
          actorId: user.id,
          mode: "reject",
        });
        if (!res.ok) return jsonError(res.error, res.status);
        return NextResponse.json({ ok: true, offer: res.offer });
      }
      case "withdraw": {
        const res = await withdrawOrRejectOfferRecord({
          offerId: id,
          actorId: user.id,
          mode: "withdraw",
          reason: String(body.reason ?? ""),
        });
        if (!res.ok) return jsonError(res.error, res.status);
        return NextResponse.json({ ok: true, offer: res.offer });
      }
      case "virtual_accept": {
        if (!isSandboxModeEnabled()) {
          return jsonError("Chức năng mô phỏng đang tắt.", 403);
        }
        const state = await readDatabaseState();
        const targetOffer = state.offers.find((o) => o.id === id && !o.deletedAt);
        if (!targetOffer) return jsonError("Không tìm thấy đề nghị.", 404);
        const sellerProfile = state.profiles.find((p) => p.id === targetOffer.sellerId);
        if (!sellerProfile?.isVirtual) {
          return jsonError("Chỉ đối tác ảo mới dùng được thao tác giả lập này.", 400);
        }
        if (targetOffer.buyerId !== user.id) {
          return jsonError("Bạn không phải người gửi đề nghị này.", 403);
        }
        const accepted = await acceptOfferAtomic({
          offerId: id,
          actorId: sellerProfile.id,
          mode: "seller_accept",
        });
        if (!accepted.ok) return jsonError(accepted.error, 400);
        return NextResponse.json({ ok: true, order: accepted.order });
      }
      default:
        return jsonError("Thao tác đề nghị chưa được hỗ trợ.", 400);
    }
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể xử lý đề nghị.");
  }
}
