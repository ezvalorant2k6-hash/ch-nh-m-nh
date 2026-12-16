import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  adminTransitionDisputeToReturnApproved,
  mutateOrderNonFinancialRecord,
  readDatabaseState,
  refundOrderAtomic,
  settleOrderAtomic,
} from "@/lib/storage";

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

    if (action === "approve_return") {
      const res = await mutateOrderNonFinancialRecord({
        orderId: id,
        actorId: "__admin__",
        action: "admin_approve_return",
      });
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      return NextResponse.json({ ok: true, order: res.order });
    }

    if (action === "confirm_return") {
      const res = await refundOrderAtomic({
        orderId: id,
        actorId: "__admin__",
        mode: "confirm_return",
      });
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      return NextResponse.json({ ok: true, order: res.order });
    }

    if (action === "resolve_reconciliation") {
      const outcome =
        body.outcome === "complete"
          ? "complete"
          : body.outcome === "refund"
            ? "refund"
            : null;
      if (!outcome) {
        return NextResponse.json({ error: "Kết quả đối soát chưa hợp lệ." }, { status: 400 });
      }
      const note = String(body.reason ?? "");
      if (outcome === "complete") {
        const res = await settleOrderAtomic({
          orderId: id,
          actorId: "__admin__",
          mode: "admin_reconciliation",
          note,
        });
        if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
        return NextResponse.json({ ok: true, order: res.order });
      }

      const res = await refundOrderAtomic({
        orderId: id,
        actorId: "__admin__",
        mode: "admin_reconciliation_refund",
        reason: note,
      });
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      return NextResponse.json({ ok: true, order: res.order });
    }

    if (action === "resolve_dispute") {
      const reason = String(body.reason ?? "").trim();
      if (body.returnRequired === false && body.outcome === "refund") {
        const res = await refundOrderAtomic({
          orderId: id,
          actorId: "__admin__",
          mode: "admin_dispute_waive_refund",
          reason,
        });
        if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
        return NextResponse.json({ ok: true, order: res.order });
      }

      const outcome =
        body.outcome === "refund"
          ? "refund"
          : body.outcome === "complete"
            ? "complete"
            : null;
      if (!outcome) {
        return NextResponse.json({ error: "Kết quả xử lý tranh chấp chưa hợp lệ." }, { status: 400 });
      }

      if (outcome === "complete") {
        const res = await mutateOrderNonFinancialRecord({
          orderId: id,
          actorId: "__admin__",
          action: "admin_reopen_dispute",
        });
        if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
        return NextResponse.json({ ok: true, order: res.order });
      }

      // outcome === "refund": kiểm tra previousStatus để xem có cần quy trình trả hàng không
      const state = await readDatabaseState();
      const targetOrder = state.orders.find((o) => o.id === id && !o.deletedAt);
      if (!targetOrder) {
        return NextResponse.json({ error: "Không tìm thấy đơn hàng." }, { status: 404 });
      }
      if (targetOrder.status !== "disputed" || !targetOrder.dispute) {
        return NextResponse.json({ error: "Đơn không có tranh chấp đang mở." }, { status: 400 });
      }

      if (targetOrder.previousStatus === "shipped") {
        const res = await adminTransitionDisputeToReturnApproved(id);
        if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
        return NextResponse.json({ ok: true, order: res.order });
      }

      const res = await refundOrderAtomic({
        orderId: id,
        actorId: "__admin__",
        mode: "admin_dispute_refund",
        reason,
      });
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      return NextResponse.json({ ok: true, order: res.order });
    }

    return NextResponse.json({ error: "Thao tác admin không hợp lệ." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Không thể xử lý đơn hàng." },
      { status: 400 }
    );
  }
}
