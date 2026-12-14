import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import { isSandboxModeEnabled } from "@/lib/catalog";
import { validatePositiveVnd } from "@/lib/domain";
import { ensureProfileWallet, mutateDatabaseState } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    if (!isSandboxModeEnabled()) {
      return jsonError("Tính năng rút tiền thử đã được tắt.", 403);
    }

    const body = (await req.json()) as { amount?: unknown };
    const amount = validatePositiveVnd(Number(body.amount ?? 0));

    const result = await mutateDatabaseState(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return { error: "Vui lòng đăng nhập.", status: 401 as const };

      const wallet = ensureProfileWallet(state, user.id);
      if (amount > wallet.available) {
        return { error: "Số dư khả dụng chưa đủ để rút.", status: 400 as const };
      }

      const nowIso = new Date().toISOString();
      wallet.available -= amount;
      wallet.refundPaid += amount;
      wallet.updatedAt = nowIso;

      state.ledger.unshift({
        id: `led_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        profileId: user.id,
        type: "withdraw_demo",
        text: `Yêu cầu rút tiền mô phỏng -${amount.toLocaleString("vi-VN")}đ`,
        referenceId: null,
        deltaAvailable: -amount,
        createdAt: nowIso,
      });

      return { wallet };
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, wallet: result.wallet });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể rút tiền.");
  }
}
