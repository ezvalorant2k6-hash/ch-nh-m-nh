import { NextRequest, NextResponse } from "next/server";
import {
  jsonError,
  requireUserPhone,
  resolveAuthenticatedProfile,
} from "@/lib/api-helpers";
import { validatePositiveVnd } from "@/lib/domain";
import { requestWithdrawalAtomic } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const user = await resolveAuthenticatedProfile();
    if (!user) return jsonError("Vui lòng đăng nhập để rút tiền.", 401);

    const phoneErr = requireUserPhone(user);
    if (phoneErr) return jsonError(phoneErr, 400);

    const body = (await req.json()) as {
      amount?: unknown;
      bankName?: unknown;
      bankAccountNumber?: unknown;
      bankAccountName?: unknown;
      note?: unknown;
    };

    const amount = validatePositiveVnd(Number(body.amount ?? 0));
    if (amount < 20_000 || amount > 20_000_000) {
      return jsonError("Số tiền rút mỗi lần từ 20.000đ đến 20.000.000đ.");
    }

    const bankName = String(body.bankName ?? "").trim();
    const bankAccountNumber = String(body.bankAccountNumber ?? "").trim();
    const bankAccountName = String(body.bankAccountName ?? "").trim();
    const note = String(body.note ?? "").trim().slice(0, 300);

    if (bankName.length < 2 || bankName.length > 80) {
      return jsonError("Vui lòng nhập tên ngân hàng nhận tiền.");
    }
    if (!/^[A-Za-z0-9]{5,30}$/.test(bankAccountNumber)) {
      return jsonError("Số tài khoản ngân hàng không hợp lệ (5–30 ký tự chữ/số).");
    }
    if (bankAccountName.length < 2 || bankAccountName.length > 80) {
      return jsonError("Vui lòng nhập tên chủ tài khoản nhận tiền.");
    }

    const res = await requestWithdrawalAtomic({
      profile: user,
      amount,
      bankName,
      bankAccountNumber,
      bankAccountName,
      note,
    });

    if (!res.ok) {
      return jsonError(res.error, res.status);
    }
    return NextResponse.json(
      { ok: true, withdrawal: res.withdrawal, wallet: res.wallet },
      { status: 201 }
    );
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể tạo lệnh rút tiền.");
  }
}
