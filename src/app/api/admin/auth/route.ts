import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  getAdminCookieOptions,
  isAdminAuthenticated,
  isAdminPinConfigured,
  verifyAdminPinInput,
} from "@/lib/admin-auth";
import {
  checkAdminRateLimit,
  clearAdminPinFailures,
  recordAdminPinFailure,
} from "@/lib/storage";

function resolveClientIp(req: NextRequest): string {
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded.slice(0, 64);
  return "local";
}

function formatRetryWait(seconds: number): string {
  if (seconds >= 60) {
    const mins = Math.ceil(seconds / 60);
    return `${mins} phút`;
  }
  return `${seconds} giây`;
}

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

    const ipKey = resolveClientIp(req);
    const lockState = await checkAdminRateLimit(ipKey);
    if (lockState.locked) {
      return NextResponse.json(
        {
          error: `Bạn đã nhập sai mã PIN quá 5 lần. Vui lòng thử lại sau ${formatRetryWait(lockState.retryAfterSeconds)}.`,
          retryAfterSeconds: lockState.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { "Retry-After": String(lockState.retryAfterSeconds) },
        }
      );
    }

    const body = (await req.json()) as { pin?: unknown };
    const pin = String(body.pin ?? "").trim();

    if (!pin) {
      return NextResponse.json({ error: "Vui lòng nhập mã PIN." }, { status: 400 });
    }

    if (!verifyAdminPinInput(pin)) {
      const failResult = await recordAdminPinFailure(ipKey);
      if (failResult.locked) {
        return NextResponse.json(
          {
            error: `Bạn đã nhập sai mã PIN 5 lần liên tiếp. Trang quản trị tạm khóa trong ${formatRetryWait(failResult.retryAfterSeconds)}.`,
            retryAfterSeconds: failResult.retryAfterSeconds,
          },
          {
            status: 429,
            headers: { "Retry-After": String(failResult.retryAfterSeconds) },
          }
        );
      }
      return NextResponse.json(
        {
          error: `Mã PIN chưa đúng (còn ${failResult.remainingAttempts} lần thử trước khi tạm khóa 15 phút).`,
        },
        { status: 401 }
      );
    }

    await clearAdminPinFailures(ipKey);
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
