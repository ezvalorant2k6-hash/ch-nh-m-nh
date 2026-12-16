import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveAuthenticatedProfile } from "@/lib/api-helpers";
import { isSandboxModeEnabled } from "@/lib/catalog";
import {
  createOrderReviewRecord,
  mutateOrderNonFinancialRecord,
  refundOrderAtomic,
  savePublicUpload,
  settleOrderAtomic,
} from "@/lib/storage";
import type { DeliveryMethod, ShippingPayer } from "@/types/secondhand";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await resolveAuthenticatedProfile();
    if (!user) return jsonError("Vui lòng đăng nhập.", 401);

    const { id } = await context.params;
    const contentType = req.headers.get("content-type") ?? "";

    let action = "";
    let body: Record<string, unknown> = {};
    let handoverImageUrl = "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      action = String(form.get("action") ?? "");
      const file = form.get("handoverImage");
      if (file instanceof File && file.size > 0) {
        if (file.size > 4 * 1024 * 1024) {
          return jsonError("Ảnh bàn giao cần nhỏ hơn 4MB.");
        }
        handoverImageUrl = await savePublicUpload("handover", file);
      }
    } else {
      body = (await req.json()) as Record<string, unknown>;
      action = String(body.action ?? "");
      if (typeof body.handoverImageUrl === "string") {
        handoverImageUrl = body.handoverImageUrl.trim();
      }
    }

    switch (action) {
      case "receive_order": {
        const settled = await settleOrderAtomic({
          orderId: id,
          actorId: user.id,
          mode: "buyer_receive",
        });
        if (!settled.ok) return jsonError(settled.error, settled.status);
        return NextResponse.json({ ok: true, order: settled.order });
      }
      case "cancel_order": {
        const refunded = await refundOrderAtomic({
          orderId: id,
          actorId: user.id,
          mode: "cancel_order",
          reason: String(body.reason ?? ""),
        });
        if (!refunded.ok) return jsonError(refunded.error, refunded.status);
        return NextResponse.json({ ok: true, order: refunded.order });
      }
      case "confirm_return": {
        const refunded = await refundOrderAtomic({
          orderId: id,
          actorId: user.id,
          mode: "confirm_return",
        });
        if (!refunded.ok) return jsonError(refunded.error, refunded.status);
        return NextResponse.json({ ok: true, order: refunded.order });
      }
      case "review": {
        const rating = Number(body.rating ?? 5);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
          return jsonError("Điểm đánh giá phải từ 1 đến 5 sao.");
        }
        const text = String(body.text ?? "").trim();
        if (text.length < 3 || text.length > 600) {
          return jsonError("Nhận xét cần từ 3 đến 600 ký tự.");
        }
        const rev = await createOrderReviewRecord({
          orderId: id,
          buyer: user,
          rating,
          text,
        });
        if (!rev.ok) return jsonError(rev.error, rev.status);
        return NextResponse.json({ ok: true, review: rev.review });
      }
      case "confirm_buy":
      case "set_delivery":
      case "ship_order":
      case "virtual_ship":
      case "open_dispute":
      case "request_reconciliation":
      case "request_return":
      case "mark_returned": {
        if (action === "virtual_ship" && !isSandboxModeEnabled()) {
          return jsonError("Chức năng mô phỏng đang tắt.", 403);
        }
        const res = await mutateOrderNonFinancialRecord({
          orderId: id,
          actorId: user.id,
          actorName: user.displayName,
          action,
          handoverImageUrl,
          reason: String(body.reason ?? ""),
          delivery:
            action === "set_delivery"
              ? {
                  method: String(body.method ?? "") as DeliveryMethod,
                  meetupSpot: typeof body.meetupSpot === "string" ? body.meetupSpot : "",
                  meetupTime: typeof body.meetupTime === "string" ? body.meetupTime : "",
                  senderAddress: String(body.senderAddress ?? ""),
                  recipientAddress: String(body.recipientAddress ?? ""),
                  payer: body.payer as ShippingPayer | undefined,
                  agreedInChat: Boolean(body.agreedInChat ?? true),
                }
              : undefined,
        });
        if (!res.ok) return jsonError(res.error, res.status);
        return NextResponse.json({ ok: true, order: res.order });
      }
      default:
        return jsonError("Thao tác đơn hàng chưa hợp lệ.", 400);
    }
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể xử lý đơn hàng.");
  }
}
