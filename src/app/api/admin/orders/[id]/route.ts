import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { refundOrderHold, resolveReconciliationInContext } from "@/lib/domain";
import { mutateDatabaseState } from "@/lib/storage";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      action?: unknown;
      outcome?: unknown;
      reason?: unknown;
      returnRequired?: unknown;
    };
    const action = String(body.action ?? "");

    const result = await mutateDatabaseState((state) => {
      const order = state.orders.find((o) => o.id === id && !o.deletedAt);
      if (!order) return { error: "Không tìm thấy đơn hàng.", status: 404 as const };

      const nowIso = new Date().toISOString();

      if (action === "approve_return") {
        if (order.status !== "return_requested" || !order.returnRequest) {
          return { error: "Đơn không ở trạng thái chờ duyệt trả hàng.", status: 400 as const };
        }
        order.status = "return_approved";
        order.returnRequest.status = "approved";
        order.returnRequest.approvedAt = nowIso;
        order.updatedAt = nowIso;
        order.history.push({
          at: nowIso,
          text: "Admin duyệt yêu cầu trả hàng; chờ người mua gửi trả và xác nhận nhận lại.",
        });
        return { order };
      }

      if (action === "confirm_return") {
        if (order.status !== "return_in_transit" || !order.returnRequest) {
          return { error: "Đơn chưa có hàng trả đang vận chuyển.", status: 400 as const };
        }
        order.returnRequest.status = "confirmed";
        order.returnRequest.confirmedAt = nowIso;
        refundOrderHold(state, order, false, nowIso);
        return { order };
      }

      if (action === "resolve_reconciliation") {
        const outcome =
          body.outcome === "complete"
            ? "complete"
            : body.outcome === "refund"
              ? "refund"
              : null;
        if (!outcome) {
          return { error: "Kết quả đối soát chưa hợp lệ.", status: 400 as const };
        }
        const order = resolveReconciliationInContext(
          state,
          id,
          outcome,
          String(body.reason ?? "")
        );
        return { order };
      }

      if (action === "resolve_dispute") {
        const reason = String(body.reason ?? "").trim();
        if (body.returnRequired === false && body.outcome === "refund") {
          if (!["disputed", "return_requested"].includes(order.status)) {
            return { error: "Ngoại lệ không trả hàng chỉ áp dụng cho đơn đang tranh chấp/chờ trả.", status: 400 as const };
          }
          if (!reason) {
            return { error: "Vui lòng ghi rõ lý do áp dụng ngoại lệ không trả hàng.", status: 400 as const };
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
            order.returnRequest.decisionReason = reason;
          }
          order.history.push({
            at: nowIso,
            text: `Admin xử lý ngoại lệ hoàn tiền không cần trả hàng: ${reason}`,
          });
          refundOrderHold(state, order, false, nowIso);
          return { order };
        }

        if (order.status !== "disputed" || !order.dispute) {
          return { error: "Đơn không có tranh chấp đang mở.", status: 400 as const };
        }
        const outcome = body.outcome === "refund" ? "refund" : body.outcome === "complete" ? "complete" : null;
        if (!outcome) return { error: "Kết quả xử lý tranh chấp chưa hợp lệ.", status: 400 as const };

        order.dispute.status = "resolved";
        order.dispute.outcome = outcome;
        order.dispute.resolvedAt = nowIso;

        if (outcome === "complete") {
          order.status = order.previousStatus ?? "ready";
          order.updatedAt = nowIso;
          order.history.push({
            at: nowIso,
            text: "Admin xử lý xong tranh chấp; mở lại luồng để người mua tự xác nhận nhận hàng (chưa giải ngân tự động).",
          });
        } else if (order.previousStatus === "shipped") {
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
        } else {
          refundOrderHold(state, order, false, nowIso);
        }
        return { order };
      }

      return { error: "Thao tác admin không hợp lệ.", status: 400 as const };
    });

    if ("error" in result && result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Không thể xử lý đơn hàng." },
      { status: 400 }
    );
  }
}
