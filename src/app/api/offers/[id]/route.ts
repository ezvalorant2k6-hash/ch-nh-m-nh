import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import { isSandboxModeEnabled } from "@/lib/catalog";
import {
  counterOfferInContext,
  tryAcceptOfferInContext,
  withdrawOrRejectOfferInContext,
} from "@/lib/domain";
import { mutateDatabaseState } from "@/lib/storage";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      action?: unknown;
      amount?: unknown;
      reason?: unknown;
    };
    const action = String(body.action ?? "");

    const result = await mutateDatabaseState(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return { error: "Vui lòng đăng nhập.", status: 401 as const };

      const targetOffer = state.offers.find((o) => o.id === id && !o.deletedAt);
      if (!targetOffer) return { error: "Không tìm thấy đề nghị.", status: 404 as const };

      switch (action) {
        case "counter": {
          const offer = counterOfferInContext(state, id, user.id, Number(body.amount ?? 0));
          return { offer };
        }
        case "accept_counter": {
          const accepted = tryAcceptOfferInContext(state, id, user.id, "buyer_accept_counter");
          if (!accepted.ok) {
            return { error: accepted.error, status: 400 as const };
          }
          return { order: accepted.order };
        }
        case "decline_counter": {
          const offer = withdrawOrRejectOfferInContext(state, id, user.id, "decline_counter");
          return { offer };
        }
        case "accept": {
          const accepted = tryAcceptOfferInContext(state, id, user.id, "seller_accept");
          if (!accepted.ok) {
            return { error: accepted.error, status: 400 as const };
          }
          return { order: accepted.order };
        }
        case "reject": {
          const offer = withdrawOrRejectOfferInContext(state, id, user.id, "reject");
          return { offer };
        }
        case "withdraw": {
          const offer = withdrawOrRejectOfferInContext(
            state,
            id,
            user.id,
            "withdraw",
            String(body.reason ?? "")
          );
          return { offer };
        }
        case "virtual_accept": {
          if (!isSandboxModeEnabled()) {
            return { error: "Chức năng mô phỏng đang tắt.", status: 403 as const };
          }
          const sellerProfile = state.profiles.find((p) => p.id === targetOffer.sellerId);
          if (!sellerProfile?.isVirtual) {
            return { error: "Chỉ đối tác ảo mới dùng được thao tác giả lập này.", status: 400 as const };
          }
          if (targetOffer.buyerId !== user.id) {
            return { error: "Bạn không phải người gửi đề nghị này.", status: 403 as const };
          }
          const accepted = tryAcceptOfferInContext(state, id, sellerProfile.id, "seller_accept");
          if (!accepted.ok) {
            return { error: accepted.error, status: 400 as const };
          }
          return { order: accepted.order };
        }
        default:
          return { error: "Thao tác đề nghị chưa được hỗ trợ.", status: 400 as const };
      }
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể xử lý đề nghị.");
  }
}
