import { NextResponse } from "next/server";
import type { AppDatabaseState } from "@/lib/storage";
import { getAuthenticatedProfileId } from "@/lib/user-auth";
import type { Profile } from "@/types/secondhand";

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function resolveCurrentProfile(
  state: AppDatabaseState
): Promise<Profile | null> {
  const profileId = await getAuthenticatedProfileId();
  if (!profileId) return null;
  return (
    state.profiles.find((p) => p.id === profileId && !p.deletedAt) ?? null
  );
}

export function normalizeIdentifierInput(raw: string): {
  identifier: string;
  method: "phone" | "email";
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Vui lòng nhập số điện thoại hoặc email.");
  }

  if (trimmed.includes("@")) {
    const email = trimmed.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error("Email chưa đúng định dạng.");
    }
    return { identifier: email, method: "email" };
  }

  const digits = trimmed.replace(/[\s.-]/g, "");
  if (!/^(0|\+84)\d{8,10}$/.test(digits)) {
    throw new Error("Số điện thoại cần đủ 9–11 chữ số (bắt đầu bằng 0 hoặc +84) hoặc nhập email.");
  }
  const normalizedPhone = digits.startsWith("+84") ? `0${digits.slice(3)}` : digits;
  return { identifier: normalizedPhone, method: "phone" };
}
