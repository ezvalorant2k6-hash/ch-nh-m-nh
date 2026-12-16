import { NextRequest, NextResponse } from "next/server";
import {
  createSupabaseServerAuthClient,
  isGoogleOAuthEnabled,
  isSupabaseAuthConfigured,
} from "@/lib/supabase-auth";

export async function GET(req: NextRequest) {
  const origin = new URL(req.url).origin;

  if (!isSupabaseAuthConfigured() || !isGoogleOAuthEnabled()) {
    return NextResponse.redirect(`${origin}/?authError=google_unavailable`);
  }

  const authClient = await createSupabaseServerAuthClient();
  if (!authClient) {
    return NextResponse.redirect(`${origin}/?authError=google_unavailable`);
  }

  const { data, error } = await authClient.supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/api/auth/callback`,
    },
  });

  if (error || !data.url) {
    return NextResponse.redirect(`${origin}/?authError=google_failed`);
  }

  const res = NextResponse.redirect(data.url);
  return authClient.applyCookies(res);
}
