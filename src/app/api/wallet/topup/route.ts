import { NextRequest, NextResponse } from "next/server";
import {
  jsonError,
  requireUserPhone,
  resolveAuthenticatedProfile,
} from "@/lib/api-helpers";
import { isSandboxModeEnabled } from "@/lib/catalog";
import { validatePositiveVnd } from "@/lib/domain";
import { createWalletTopupRecord, savePrivatePaymentProof } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const user = await resolveAuthenticatedProfile();
    if (!user) return jsonError("Vui lòng đăng nhập để nạp ví.", 401);

    const phoneErr = requireUserPhone(user);
    if (phoneErr) return jsonError(phoneErr, 400);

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

      if (sandbox && !isSandboxModeEnabled()) {
        return jsonError("Chế độ nạp thử mô phỏng đã được tắt.", 403);
      }

      if (!sandbox) {
        const file = form.get("proofImage");
        if (!(file instanceof File) || file.size === 0) {
          return jsonError("Vui lòng tải ảnh biên lai chuyển khoản.");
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
      if (!isSandboxModeEnabled()) {
        return jsonError("Chế độ nạp thử mô phỏng đã được tắt.", 403);
      }
    }

    const amount = validatePositiveVnd(amountRaw);
    if (amount > 20_000_000) {
      return jsonError("Mỗi lượt nạp tối đa 20.000.000đ.");
    }

    const { topup, wallet } = await createWalletTopupRecord({
      profile: user,
      amount,
      proofImagePath,
      billNote,
      sandbox,
    });

    return NextResponse.json({
      ok: true,
      topup: {
        ...topup,
        proofImagePath: topup.proofImagePath ? "uploaded" : null,
      },
      wallet,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể gửi yêu cầu nạp ví.");
  }
}
