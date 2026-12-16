import { NextResponse } from "next/server";
import {
  findOrCreateOAuthProfile,
  findProfileByAuthUserId,
  findProfileById,
  type AppDatabaseState,
} from "@/lib/storage";
import {
  createSupabaseServerAuthClient,
  isSupabaseAuthConfigured,
} from "@/lib/supabase-auth";
import { getAuthenticatedProfileId } from "@/lib/user-auth";
import type { Profile } from "@/types/secondhand";

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function normalizeEmailInput(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Vui lòng nhập địa chỉ email hợp lệ.");
  }
  return email;
}

export function normalizePhoneInput(raw: string): string {
  const digits = raw.trim().replace(/[\s.-]/g, "");
  const normalized = digits.startsWith("+84") ? `0${digits.slice(3)}` : digits;
  if (!/^0\d{8,10}$/.test(normalized)) {
    throw new Error("Số điện thoại (Zalo) cần đủ 9–11 chữ số, bắt đầu bằng 0 hoặc +84.");
  }
  return normalized;
}

export function hasValidPhone(profile: Pick<Profile, "phone" | "method" | "identifier">): boolean {
  const candidate = (profile.phone || (profile.method === "phone" ? profile.identifier : "")).trim();
  return /^0\d{8,10}$/.test(candidate);
}

export function requireUserPhone(profile: Profile): string | null {
  if (!hasValidPhone(profile)) {
    return "Vui lòng cập nhật Số điện thoại (Zalo) trong mục Tài khoản -> Hồ sơ trước khi đăng bán, trả giá hoặc nạp/rút ví.";
  }
  return null;
}

export function sanitizeOwnProfile(profile: Profile): Profile {
  return {
    id: profile.id,
    displayName: profile.displayName,
    identifier: profile.identifier,
    email: profile.email ?? "",
    phone: profile.phone ?? "",
    method: profile.method,
    district: profile.district,
    isVirtual: profile.isVirtual,
    createdAt: profile.createdAt,
    deletedAt: profile.deletedAt,
  };
}

export async function resolveAuthenticatedProfile(): Promise<Profile | null> {
  if (isSupabaseAuthConfigured()) {
    const authClient = await createSupabaseServerAuthClient();
    if (!authClient) return null;

    const {
      data: { user },
      error,
    } = await authClient.supabase.auth.getUser();
    if (error || !user) return null;

    const existing = await findProfileByAuthUserId(user.id);
    if (existing) return existing;

    const metaName =
      (typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name) ||
      (typeof user.user_metadata?.name === "string" && user.user_metadata.name) ||
      "";
    return findOrCreateOAuthProfile({
      authUserId: user.id,
      email: user.email ?? "",
      displayName: metaName,
    });
  }

  const profileId = await getAuthenticatedProfileId();
  if (!profileId) return null;
  return findProfileById(profileId);
}

export async function resolveCurrentProfile(
  state: AppDatabaseState
): Promise<Profile | null> {
  if (isSupabaseAuthConfigured()) {
    const authClient = await createSupabaseServerAuthClient();
    if (!authClient) return null;
    const {
      data: { user },
      error,
    } = await authClient.supabase.auth.getUser();
    if (error || !user) return null;

    const inState = state.profiles.find(
      (p) => !p.deletedAt && p.authUserId === user.id
    );
    if (inState) return inState;
    return resolveAuthenticatedProfile();
  }

  const profileId = await getAuthenticatedProfileId();
  if (!profileId) return null;
  return state.profiles.find((p) => p.id === profileId && !p.deletedAt) ?? null;
}
