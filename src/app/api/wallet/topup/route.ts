import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import { isSandboxModeEnabled } from "@/lib/catalog";
import { validatePositiveVnd } from "@/lib/domain";
import {
  ensureProfileWallet,
  mutateDatabaseState,
  savePrivatePaymentProof,
} from "@/lib/storage";
import type { WalletTopup } from "@/types/secondhand";

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    let amountRaw = 0;
    let sandbox = false;
    let billNote = "";
    let proofImagePath: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      amountRaw = Number(form.get("amount") ?? 0);
      sandbox = String(form.get("sandbox") ?? "false") === "true";
      billNote = String(form.get("note") ?? "").trim().slice(0, 300);

      if (!sandbox) {
        const file = form.get("proofImage");
        if (!(file instanceof File) || file.size === 0) {
          return jsonError("Vui lòng tải ảnh bill chuyển khoản (đã nén WebP).");
        }
        if (file.size > 4 * 1024 * 1024) {
          return jsonError("Ảnh bill cần nhỏ hơn 4MB.");
        }
        proofImagePath = await savePrivatePaymentProof(file);
      }
    } else {
      const body = (await req.json()) as Record<string, unknown>;
      amountRaw = Number(body.amount ?? 0);
      sandbox = body.sandbox === true;
      billNote = String(body.note ?? "").trim().slice(0, 300);
      if (!sandbox) {
        return jsonError("Nạp tiền qua chuyển khoản cần gửi kèm ảnh bill.");
      }
    }

    if (sandbox && !isSandboxModeEnabled()) {
      return jsonError("Chế độ nạp thử mô phỏng đã được tắt.", 403);
    }

    const amount = validatePositiveVnd(amountRaw);
    if (amount > 20_000_000) {
      return jsonError("Mỗi lượt nạp tối đa 20.000.000đ.");
    }

    const result = await mutateDatabaseState(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return { error: "Vui lòng đăng nhập để nạp ví.", status: 401 as const };

      const wallet = ensureProfileWallet(state, user.id);
      const nowIso = new Date().toISOString();

      if (sandbox) {
        wallet.available += amount;
        wallet.updatedAt = nowIso;

        const topup: WalletTopup = {
          id: `top_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          profileId: user.id,
          profileName: user.displayName,
          amount,
          proofImagePath: null,
          billStatus: "manual_verified",
          billNote: billNote || "Nạp thử mô phỏng (không phải tiền thật)",
          isSandboxCredit: true,
          createdAt: nowIso,
          reviewedAt: nowIso,
          deletedAt: null,
        };
        state.walletTopups.unshift(topup);
        state.ledger.unshift({
          id: `led_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          profileId: user.id,
          type: "sandbox_top_up",
          text: `Nạp thử (Mô phỏng) +${amount.toLocaleString("vi-VN")}đ vào ví`,
          referenceId: topup.id,
          deltaAvailable: amount,
          createdAt: nowIso,
        });
        return { topup, wallet };
      }

      const topup: WalletTopup = {
        id: `top_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        profileId: user.id,
        profileName: user.displayName,
        amount,
        proofImagePath,
        billStatus: "pending",
        billNote,
        isSandboxCredit: false,
        createdAt: nowIso,
        reviewedAt: null,
        deletedAt: null,
      };
      state.walletTopups.unshift(topup);
      return { topup, wallet };
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }
    if (!("topup" in result) || !result.topup) {
      return jsonError("Không tạo được phiếu nạp ví.", 500);
    }

    return NextResponse.json({
      ok: true,
      topup: {
        ...result.topup,
        proofImagePath: result.topup.proofImagePath ? "uploaded" : null,
      },
      wallet: result.wallet,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể gửi yêu cầu nạp ví.");
  }
}
