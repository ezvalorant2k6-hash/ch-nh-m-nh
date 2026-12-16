import { NextRequest, NextResponse } from "next/server";
import {
  jsonError,
  normalizeEmailInput,
  normalizePhoneInput,
  resolveAuthenticatedProfile,
  sanitizeOwnProfile,
} from "@/lib/api-helpers";
import { normalizeDistrict } from "@/lib/catalog";
import {
  createProfileAndWallet,
  findOrCreateOAuthProfile,
  findProfileByEmail,
  findProfileById,
  findProfileByPhone,
  updateProfileAndSyncNames,
} from "@/lib/storage";
import {
  createSupabaseServerAuthClient,
  getSupabaseAdminClient,
  isSupabaseAuthConfigured,
  saveLocalCredential,
  verifyLocalCredential,
} from "@/lib/supabase-auth";
import {
  USER_COOKIE_NAME,
  createUserSessionToken,
  getUserCookieOptions,
} from "@/lib/user-auth";

export async function GET() {
  const profile = await resolveAuthenticatedProfile();
  return NextResponse.json(
    {
      authenticated: Boolean(profile),
      profile: profile ? sanitizeOwnProfile(profile) : null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      mode?: unknown;
      displayName?: unknown;
      email?: unknown;
      password?: unknown;
      phone?: unknown;
      district?: unknown;
    };

    const mode = body.mode === "register" ? "register" : "login";
    const email = normalizeEmailInput(String(body.email ?? ""));
    const password = String(body.password ?? "");

    if (password.length < 6 || password.length > 128) {
      return jsonError("Mật khẩu cần dài từ 6 đến 128 ký tự.");
    }

    if (mode === "register") {
      const displayName = String(body.displayName ?? "").trim();
      if (displayName.length < 2 || displayName.length > 50) {
        return jsonError("Tên hiển thị cần từ 2 đến 50 ký tự.");
      }
      const phone = normalizePhoneInput(String(body.phone ?? ""));
      const district = normalizeDistrict(body.district);

      const [dupEmail, dupPhone] = await Promise.all([
        findProfileByEmail(email),
        findProfileByPhone(phone),
      ]);
      if (dupEmail) {
        return jsonError("Email này đã được đăng ký. Vui lòng chuyển sang tab Đăng nhập.", 409);
      }
      if (dupPhone) {
        return jsonError("Số điện thoại (Zalo) này đã được dùng cho tài khoản khác.", 409);
      }

      if (isSupabaseAuthConfigured()) {
        const adminClient = getSupabaseAdminClient();
        const authClient = await createSupabaseServerAuthClient();
        if (!adminClient || !authClient) {
          return jsonError("Hệ thống xác thực chưa sẵn sàng.", 503);
        }

        const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: displayName },
        });
        if (createErr || !created.user) {
          const msg = createErr?.message ?? "";
          if (/already|registered|exists/i.test(msg)) {
            return jsonError("Email này đã được đăng ký. Vui lòng chuyển sang tab Đăng nhập.", 409);
          }
          return jsonError(msg || "Không thể tạo tài khoản lúc này.");
        }

        let profile;
        try {
          profile = await createProfileAndWallet({
            authUserId: created.user.id,
            displayName,
            email,
            phone,
            district,
            method: "email",
          });
        } catch (err) {
          await adminClient.auth.admin.deleteUser(created.user.id).catch(() => undefined);
          throw err;
        }

        const { error: signInErr } = await authClient.supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInErr) {
          return jsonError("Đã tạo tài khoản nhưng chưa mở được phiên đăng nhập. Vui lòng thử đăng nhập lại.");
        }

        const res = NextResponse.json({ ok: true, profile: sanitizeOwnProfile(profile) });
        return authClient.applyCookies(res);
      }

      // Local Fallback Mode (có mật khẩu băm scrypt, không cho đăng nhập không mật khẩu)
      const profile = await createProfileAndWallet({
        displayName,
        email,
        phone,
        district,
        method: "email",
      });
      await saveLocalCredential(email, profile.id, password);

      const token = createUserSessionToken(profile.id);
      const res = NextResponse.json({ ok: true, profile: sanitizeOwnProfile(profile) });
      res.cookies.set(USER_COOKIE_NAME, token, getUserCookieOptions());
      return res;
    }

    // Đăng nhập (login)
    if (isSupabaseAuthConfigured()) {
      const authClient = await createSupabaseServerAuthClient();
      if (!authClient) return jsonError("Hệ thống xác thực chưa sẵn sàng.", 503);

      const { data, error } = await authClient.supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error || !data.user) {
        return jsonError("Email hoặc mật khẩu chưa đúng.", 401);
      }

      const metaName =
        (typeof data.user.user_metadata?.full_name === "string" && data.user.user_metadata.full_name) ||
        "";
      const profile = await findOrCreateOAuthProfile({
        authUserId: data.user.id,
        email: data.user.email ?? email,
        displayName: metaName,
      });

      const res = NextResponse.json({ ok: true, profile: sanitizeOwnProfile(profile) });
      return authClient.applyCookies(res);
    }

    const matchedProfileId = await verifyLocalCredential(email, password);
    if (!matchedProfileId) {
      return jsonError("Email hoặc mật khẩu chưa đúng.", 401);
    }
    const profile = await findProfileById(matchedProfileId);
    if (!profile) {
      return jsonError("Không tìm thấy hồ sơ tài khoản.", 404);
    }

    const token = createUserSessionToken(profile.id);
    const res = NextResponse.json({ ok: true, profile: sanitizeOwnProfile(profile) });
    res.cookies.set(USER_COOKIE_NAME, token, getUserCookieOptions());
    return res;
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể đăng nhập.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const current = await resolveAuthenticatedProfile();
    if (!current) {
      return jsonError("Vui lòng đăng nhập để cập nhật hồ sơ.", 401);
    }

    const body = (await req.json()) as {
      displayName?: unknown;
      district?: unknown;
      phone?: unknown;
    };
    const displayName = String(body.displayName ?? "").trim();
    if (displayName.length < 2 || displayName.length > 50) {
      return jsonError("Tên hiển thị cần từ 2 đến 50 ký tự.");
    }
    const district = normalizeDistrict(body.district);

    let phone: string | undefined;
    if (body.phone !== undefined) {
      const rawPhone = String(body.phone ?? "").trim();
      if (!rawPhone) {
        return jsonError("Số điện thoại (Zalo) không được để trống.");
      }
      phone = normalizePhoneInput(rawPhone);
      const existingOwner = await findProfileByPhone(phone);
      if (existingOwner && existingOwner.id !== current.id) {
        return jsonError("Số điện thoại (Zalo) này đã được dùng bởi tài khoản khác.", 409);
      }
    }

    const updated = await updateProfileAndSyncNames({
      profileId: current.id,
      displayName,
      district,
      phone,
    });
    if (!updated) {
      return jsonError("Không tìm thấy hồ sơ tài khoản.", 404);
    }

    return NextResponse.json({ ok: true, profile: sanitizeOwnProfile(updated) });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể cập nhật hồ sơ.");
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  if (isSupabaseAuthConfigured()) {
    const authClient = await createSupabaseServerAuthClient();
    if (authClient) {
      await authClient.supabase.auth.signOut();
      authClient.applyCookies(res);
    }
  }
  res.cookies.set(USER_COOKIE_NAME, "", {
    ...getUserCookieOptions(),
    maxAge: 0,
  });
  return res;
}
