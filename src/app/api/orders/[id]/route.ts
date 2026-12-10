import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import {
  cancelOrderInContext,
  confirmBuyInContext,
  openDisputeInContext,
  payOrderDeliveryInContext,
  receiveOrderInContext,
  refundOrderHold,
  setOrderDeliveryInContext,
  shipOrderInContext,
} from "@/lib/domain";
import { mutateDatabaseState, savePublicUpload } from "@/lib/storage";
import type { DeliveryMethod, Review } from "@/types/secondhand";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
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
          return jsonError("Ảnh bàn giao sau nén cần nhỏ hơn 4MB.");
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

    const result = await mutateDatabaseState(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return { error: "Vui lòng đăng nhập.", status: 401 as const };

      const targetOrder = state.orders.find((o) => o.id === id && !o.deletedAt);
      if (!targetOrder) return { error: "Không tìm thấy đơn hàng.", status: 404 as const };

      switch (action) {
        case "confirm_buy": {
          const order = confirmBuyInContext(state, id, user.id);
          return { order };
        }
        case "set_delivery": {
          const order = setOrderDeliveryInContext(state, {
            orderId: id,
            actorId: user.id,
            method: String(body.method ?? "") as DeliveryMethod,
            senderAddress: String(body.senderAddress ?? ""),
            recipientAddress: String(body.recipientAddress ?? ""),
            payer: body.payer as "buyer" | "seller" | undefined,
            agreedInChat: Boolean(body.agreedInChat),
          });
          return { order };
        }
        case "pay_delivery": {
          const order = payOrderDeliveryInContext(state, id, user.id);
          return { order };
        }
        case "request_pickup": {
          if (targetOrder.buyerId !== user.id && targetOrder.sellerId !== user.id) {
            return { error: "Bạn không thuộc đơn hàng này.", status: 403 as const };
          }
          if (targetOrder.status !== "ready" || targetOrder.delivery?.method !== "platform") {
            return { error: "Đơn chưa chọn dịch vụ giao của sàn.", status: 400 as const };
          }
          if (!targetOrder.buyConfirmedAt) {
            return { error: "Người mua cần xác nhận tiếp tục mua trước khi đặt lấy.", status: 400 as const };
          }
          if (!["paid_demo", "not_required"].includes(targetOrder.delivery.paymentStatus)) {
            return { error: "Cần thanh toán cước trước khi đặt lấy.", status: 400 as const };
          }
          const nowIso = new Date().toISOString();
          targetOrder.delivery.status = "pickup_requested";
          targetOrder.delivery.requestedAt = nowIso;
          targetOrder.updatedAt = nowIso;
          targetOrder.history.push({
            at: nowIso,
            text: "Đã đặt lịch lấy hàng mô phỏng (chưa điều phối tài xế thật).",
          });
          return { order: targetOrder };
        }
        case "ship_order": {
          const order = shipOrderInContext(state, id, user.id, handoverImageUrl, false);
          return { order };
        }
        case "virtual_ship": {
          if (targetOrder.buyerId !== user.id) {
            return { error: "Chỉ người mua đơn đối tác ảo mới bấm bước mô phỏng này.", status: 403 as const };
          }
          const order = shipOrderInContext(
            state,
            id,
            user.id,
            handoverImageUrl || "/virtual-handover.svg",
            true
          );
          return { order };
        }
        case "receive_order": {
          const order = receiveOrderInContext(state, id, user.id);
          return { order };
        }
        case "cancel_order": {
          const order = cancelOrderInContext(state, id, user.id, String(body.reason ?? ""));
          return { order };
        }
        case "open_dispute": {
          const order = openDisputeInContext(state, id, user.id, String(body.reason ?? ""));
          return { order };
        }
        case "request_return": {
          if (targetOrder.buyerId !== user.id) {
            return { error: "Chỉ người mua mới được yêu cầu trả hàng.", status: 403 as const };
          }
          if (targetOrder.status !== "shipped") {
            return { error: "Chỉ yêu cầu trả hàng khi đơn đã bàn giao và chưa hoàn tất.", status: 400 as const };
          }
          const reason = String(body.reason ?? "").trim();
          if (!reason) return { error: "Vui lòng nhập lý do trả hàng.", status: 400 as const };
          const nowIso = new Date().toISOString();
          targetOrder.status = "return_requested";
          targetOrder.returnRequest = {
            reason,
            status: "requested",
            requestedAt: nowIso,
          };
          targetOrder.updatedAt = nowIso;
          targetOrder.history.push({
            at: nowIso,
            text: `Người mua yêu cầu hoàn hàng (${reason}); tạm khóa giải ngân.`,
          });
          return { order: targetOrder };
        }
        case "mark_returned": {
          if (targetOrder.buyerId !== user.id) {
            return { error: "Chỉ người mua mới xác nhận đã gửi trả.", status: 403 as const };
          }
          if (targetOrder.status !== "return_approved" || !targetOrder.returnRequest) {
            return { error: "Yêu cầu trả hàng chưa được duyệt.", status: 400 as const };
          }
          const nowIso = new Date().toISOString();
          targetOrder.status = "return_in_transit";
          targetOrder.returnRequest.status = "in_transit";
          targetOrder.returnRequest.returnedAt = nowIso;
          targetOrder.updatedAt = nowIso;
          targetOrder.history.push({
            at: nowIso,
            text: "Người mua đã bàn giao trả hàng; chờ người bán/admin xác nhận nhận lại.",
          });
          return { order: targetOrder };
        }
        case "confirm_return": {
          if (targetOrder.sellerId !== user.id && !(targetOrder.sellerIsVirtual && targetOrder.buyerId === user.id)) {
            return { error: "Chỉ người bán nhận lại hàng mới được xác nhận.", status: 403 as const };
          }
          if (targetOrder.status !== "return_in_transit" || !targetOrder.returnRequest) {
            return { error: "Chưa có hàng trả đang chờ xác nhận.", status: 400 as const };
          }
          const nowIso = new Date().toISOString();
          targetOrder.returnRequest.status = "confirmed";
          targetOrder.returnRequest.confirmedAt = nowIso;
          refundOrderHold(state, targetOrder, false, nowIso);
          return { order: targetOrder };
        }
        case "review": {
          if (targetOrder.buyerId !== user.id) {
            return { error: "Chỉ người mua của đơn mới được đánh giá.", status: 403 as const };
          }
          if (targetOrder.status !== "completed") {
            return { error: "Chỉ đánh giá sau khi đơn đã hoàn tất.", status: 400 as const };
          }
          if (state.reviews.some((r) => r.orderId === targetOrder.id && !r.deletedAt)) {
            return { error: "Đơn này đã được đánh giá trước đó.", status: 400 as const };
          }
          const rating = Number(body.rating ?? 5);
          if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            return { error: "Điểm đánh giá phải từ 1 đến 5 sao.", status: 400 as const };
          }
          const text = String(body.text ?? "").trim();
          if (text.length < 3 || text.length > 600) {
            return { error: "Nhận xét cần từ 3 đến 600 ký tự.", status: 400 as const };
          }
          const review: Review = {
            id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            orderId: targetOrder.id,
            listingId: targetOrder.listingIds[0] ?? "",
            sellerId: targetOrder.sellerId,
            buyerId: user.id,
            buyerName: user.displayName,
            rating,
            text,
            createdAt: new Date().toISOString(),
            deletedAt: null,
          };
          state.reviews.unshift(review);
          return { review };
        }
        default:
          return { error: "Thao tác đơn hàng chưa hợp lệ.", status: 400 as const };
      }
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể xử lý đơn hàng.");
  }
}
