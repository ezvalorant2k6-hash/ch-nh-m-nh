import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { ensureProfileWallet, mutateDatabaseState } from "@/lib/storage";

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

    const result = await mutateDatabaseState((state) => {
      const topup = state.walletTopups.find((t) => t.id === id && !t.deletedAt);
      if (!topup) return { error: "Không tìm thấy phiếu nạp ví.", status: 404 as const };
      if (topup.isSandboxCredit) {
        return { error: "Giao dịch nạp thử mô phỏng không cần duyệt lại.", status: 400 as const };
      }

      const prevStatus = topup.billStatus;
      const nowIso = new Date().toISOString();
      const wallet = ensureProfileWallet(state, topup.profileId);

      // Bảo toàn tuyệt đối: chỉ cộng tiền 1 lần duy nhất khi chuyển từ chưa duyệt -> Đã duyệt
      if (prevStatus !== "manual_verified" && nextStatus === "manual_verified") {
        wallet.available += topup.amount;
        wallet.updatedAt = nowIso;
        state.ledger.unshift({
          id: `led_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          profileId: topup.profileId,
          type: "wallet_topup_verified",
          text: `Admin đã duyệt bill nạp ví +${topup.amount.toLocaleString("vi-VN")}đ`,
          referenceId: topup.id,
          deltaAvailable: topup.amount,
          createdAt: nowIso,
        });
      } else if (prevStatus === "manual_verified" && nextStatus !== "manual_verified") {
        if (wallet.available < topup.amount) {
          return {
            error: "Số dư khả dụng của người dùng đã thấp hơn khoản nạp nên không thể thu hồi trực tiếp.",
            status: 400 as const,
          };
        }
        wallet.available -= topup.amount;
        wallet.updatedAt = nowIso;
        state.ledger.unshift({
          id: `led_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          profileId: topup.profileId,
          type: "wallet_topup_reverted",
          text: `Admin hoàn tác duyệt bill -${topup.amount.toLocaleString("vi-VN")}đ`,
          referenceId: topup.id,
          deltaAvailable: -topup.amount,
          createdAt: nowIso,
        });
      }

      topup.billStatus = nextStatus;
      topup.billNote = billNote;
      topup.reviewedAt = nowIso;
      return { topup, wallet };
    });

    if ("error" in result && result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Không thể duyệt bill." },
      { status: 400 }
    );
  }
}
