import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { adminReviewWithdrawalAtomic } from "@/lib/storage";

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
      decision?: unknown;
      adminNote?: unknown;
    };

    const decision =
      body.decision === "completed"
        ? "completed"
        : body.decision === "rejected"
          ? "rejected"
          : null;
    if (!decision) {
      return NextResponse.json(
        { error: "Quyết định duyệt lệnh rút không hợp lệ." },
        { status: 400 }
      );
    }

    const adminNote = String(body.adminNote ?? "").trim().slice(0, 400);
    const result = await adminReviewWithdrawalAtomic({
      withdrawalId: id,
      decision,
      adminNote,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      ok: true,
      withdrawal: result.withdrawal,
      wallet: result.wallet,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Không thể duyệt lệnh rút tiền." },
      { status: 400 }
    );
  }
}
