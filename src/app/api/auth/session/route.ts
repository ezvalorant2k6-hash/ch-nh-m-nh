import { NextRequest, NextResponse } from "next/server";
import { jsonError, normalizeIdentifierInput, resolveCurrentProfile } from "@/lib/api-helpers";
import { normalizeDistrict } from "@/lib/catalog";
import { ensureProfileWallet, mutateDatabaseState, readDatabaseState } from "@/lib/storage";
import {
  USER_COOKIE_NAME,
  createUserSessionToken,
  getUserCookieOptions,
} from "@/lib/user-auth";
import type { Profile } from "@/types/secondhand";

export async function GET() {
  const state = await readDatabaseState();
  const profile = await resolveCurrentProfile(state);
  return NextResponse.json(
    {
      authenticated: Boolean(profile),
      profile,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      displayName?: unknown;
      identifier?: unknown;
      district?: unknown;
    };

    const displayName = String(body.displayName ?? "").trim();
    if (displayName.length < 2 || displayName.length > 50) {
      return jsonError("Tên hiển thị cần từ 2 đến 50 ký tự.");
    }

    const { identifier, method } = normalizeIdentifierInput(String(body.identifier ?? ""));
    const district = normalizeDistrict(body.district);

    const profile = await mutateDatabaseState<Profile>((state) => {
      const nowIso = new Date().toISOString();
      let existing = state.profiles.find(
        (p) => !p.deletedAt && p.identifier.toLowerCase() === identifier.toLowerCase()
      );

      if (existing) {
        existing.displayName = displayName;
        existing.district = district;
      } else {
        existing = {
          id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          displayName,
          identifier,
          method,
          district,
          isVirtual: false,
          createdAt: nowIso,
          deletedAt: null,
        };
        state.profiles.push(existing);
      }

      ensureProfileWallet(state, existing.id);
      return existing;
    });

    const token = createUserSessionToken(profile.id);
    const res = NextResponse.json({ ok: true, profile });
    res.cookies.set(USER_COOKIE_NAME, token, getUserCookieOptions());
    return res;
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể đăng nhập.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as { displayName?: unknown; district?: unknown };
    const displayName = String(body.displayName ?? "").trim();
    if (displayName.length < 2 || displayName.length > 50) {
      return jsonError("Tên hiển thị cần từ 2 đến 50 ký tự.");
    }
    const district = normalizeDistrict(body.district);

    const updated = await mutateDatabaseState(async (state) => {
      const current = await resolveCurrentProfile(state);
      if (!current) return null;
      current.displayName = displayName;
      current.district = district;
      // Đồng bộ tên hiển thị trên các món đang mở bán của user
      for (const item of state.listings) {
        if (item.sellerId === current.id) {
          item.sellerName = displayName;
        }
      }
      return current;
    });

    if (!updated) {
      return jsonError("Vui lòng đăng nhập để cập nhật hồ sơ.", 401);
    }

    return NextResponse.json({ ok: true, profile: updated });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể cập nhật hồ sơ.");
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(USER_COOKIE_NAME, "", {
    ...getUserCookieOptions(),
    maxAge: 0,
  });
  return res;
}
