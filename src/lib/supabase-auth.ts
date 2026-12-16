import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import crypto from "crypto";
import fs from "fs/promises";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import path from "path";

const LOCAL_DATA_DIR = path.join(process.cwd(), ".local-data");
const LOCAL_AUTH_FILE = path.join(LOCAL_DATA_DIR, "local-auth.json");

export function isSupabaseAuthConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return Boolean(url && anon && service);
}

export function isGoogleOAuthEnabled(): boolean {
  return process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === "true";
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !service) return null;
  return createClient(url, service, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function createSupabaseServerAuthClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anon) return null;

  const cookieStore = await cookies();
  const pendingCookies: Array<{ name: string; value: string; options?: CookieOptions }> = [];

  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        for (const item of cookiesToSet) {
          pendingCookies.push(item);
          try {
            cookieStore.set(item.name, item.value, item.options);
          } catch {
            // Bỏ qua khi đang trong Server Component render
          }
        }
      },
    },
  });

  return {
    supabase,
    applyCookies(res: NextResponse): NextResponse {
      for (const { name, value, options } of pendingCookies) {
        res.cookies.set(name, value, options);
      }
      return res;
    },
  };
}

// ---------- Fallback xác thực mật khẩu cục bộ (.local-data/local-auth.json) ----------

interface LocalCredentialEntry {
  profileId: string;
  passwordHash: string;
}

async function readLocalAuthMap(): Promise<Record<string, LocalCredentialEntry>> {
  await fs.mkdir(LOCAL_DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(LOCAL_AUTH_FILE, "utf8");
    return JSON.parse(raw) as Record<string, LocalCredentialEntry>;
  } catch {
    return {};
  }
}

async function writeLocalAuthMap(map: Record<string, LocalCredentialEntry>): Promise<void> {
  await fs.mkdir(LOCAL_DATA_DIR, { recursive: true });
  const tmp = `${LOCAL_AUTH_FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(map, null, 2), "utf8");
  await fs.rename(tmp, LOCAL_AUTH_FILE);
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPasswordScrypt(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export async function saveLocalCredential(
  email: string,
  profileId: string,
  password: string
): Promise<void> {
  const key = email.trim().toLowerCase();
  const map = await readLocalAuthMap();
  map[key] = { profileId, passwordHash: hashPasswordScrypt(password) };
  await writeLocalAuthMap(map);
}

export async function verifyLocalCredential(
  email: string,
  password: string
): Promise<string | null> {
  const key = email.trim().toLowerCase();
  const map = await readLocalAuthMap();
  const entry = map[key];
  if (!entry) return null;
  return verifyPasswordScrypt(password, entry.passwordHash) ? entry.profileId : null;
}
