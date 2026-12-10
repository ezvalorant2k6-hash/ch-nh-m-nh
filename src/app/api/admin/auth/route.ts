import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  getAdminCookieOptions,
  isAdminAuthenticated,
  isAdminPinConfigured,
  verifyAdminPinInput,
} from "@/lib/admin-auth";

export async function GET() {
  const authenticated = await isAdminAuthenticated();
  return NextResponse.json(
    {
      authenticated,
      pinConfigured: isAdminPinConfigured(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  try {
    if (!isAdminPinConfigured()) {
      return NextResponse.json(
        {
          error:
            "Chưa cấu hình biến môi trường ADMIN_PIN trên server. Vui lòng thiết lập trước khi đăng nhập.",
        },
        { status: 503 }
      );
    }

    const body = (await req.json()) as { pin?: unknown };
    const pin = String(body.pin ?? "").trim();

    if (!pin) {
      return NextResponse.json(
        { error: "Vui lòng nhập mã PIN." },
        { status: 400 }
      );
    }

    if (!verifyAdminPinInput(pin)) {
      return NextResponse.json(
        { error: "Mã PIN chưa đúng, vui lòng thử lại." },
        { status: 401 }
      );
    }

    const token = createAdminSessionToken();
    const res = NextResponse.json({ ok: true });
    res.cookies.set(ADMIN_COOKIE_NAME, token, getAdminCookieOptions());
    return res;
  } catch {
    return NextResponse.json(
      { error: "Không thể xác thực mã PIN." },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    ...getAdminCookieOptions(),
    maxAge: 0,
  });
  return res;
}
