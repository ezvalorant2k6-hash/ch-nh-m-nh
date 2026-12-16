import { NextRequest, NextResponse } from "next/server";
import { hasValidPhone } from "@/lib/api-helpers";
import { findOrCreateOAuthProfile } from "@/lib/storage";
import {
  createSupabaseServerAuthClient,
  isSupabaseAuthConfigured,
} from "@/lib/supabase-auth";

export async function GET(req: NextRequest) {
  const requestUrl = new URL(req.url);
  const origin = requestUrl.origin;
  const code = requestUrl.searchParams.get("code");

  if (!code || !isSupabaseAuthConfigured()) {
    return NextResponse.redirect(`${origin}/?authError=oauth_code_missing`);
  }

  const authClient = await createSupabaseServerAuthClient();
  if (!authClient) {
    return NextResponse.redirect(`${origin}/?authError=oauth_unavailable`);
  }

  const { data, error } = await authClient.supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    return NextResponse.redirect(`${origin}/?authError=oauth_failed`);
  }

  const metaName =
    (typeof data.user.user_metadata?.full_name === "string" && data.user.user_metadata.full_name) ||
    (typeof data.user.user_metadata?.name === "string" && data.user.user_metadata.name) ||
    "";

  const profile = await findOrCreateOAuthProfile({
    authUserId: data.user.id,
    email: data.user.email ?? "",
    displayName: metaName,
  });

  const target = hasValidPhone(profile) ? `${origin}/` : `${origin}/profile?setupPhone=1`;
  const res = NextResponse.redirect(target);
  return authClient.applyCookies(res);
}
