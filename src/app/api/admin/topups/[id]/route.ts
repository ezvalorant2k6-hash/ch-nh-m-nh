import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { adminReviewTopupAtomic } from "@/lib/storage";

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
      billStatus?: unknown;
      billNote?: unknown;
    };
    const nextStatus = String(body.billStatus ?? "");
    if (
      nextStatus !== "manual_verified" &&
      nextStatus !== "needs_review" &&
      nextStatus !== "pending"
    ) {
      return NextResponse.json({ error: "Trạng thái duyệt bill không hợp lệ." }, { status: 400 });
    }
    const billNote = String(body.billNote ?? "").trim().slice(0, 400);

    const result = await adminReviewTopupAtomic({
      topupId: id,
      nextStatus,
      billNote,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, topup: result.topup, wallet: result.wallet });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Không thể duyệt bill." },
      { status: 400 }
    );
  }
}
