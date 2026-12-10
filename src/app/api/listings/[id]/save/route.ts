import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import { mutateDatabaseState } from "@/lib/storage";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const result = await mutateDatabaseState(async (state) => {
    const user = await resolveCurrentProfile(state);
    if (!user) return { error: "Vui lòng đăng nhập để lưu món.", status: 401 as const };

    const listing = state.listings.find((l) => l.id === id && !l.deletedAt);
    if (!listing) return { error: "Không tìm thấy món.", status: 404 as const };

    const nowIso = new Date().toISOString();
    const existing = state.savedListings.find(
      (s) => s.profileId === user.id && s.listingId === id
    );
    if (existing) {
      existing.deletedAt = existing.deletedAt ? null : nowIso;
      return { saved: existing.deletedAt === null };
    }

    state.savedListings.push({
      profileId: user.id,
      listingId: id,
      createdAt: nowIso,
      deletedAt: null,
    });
    return { saved: true };
  });

  if ("error" in result && result.error) {
    return jsonError(result.error, result.status);
  }
  return NextResponse.json({ ok: true, saved: result.saved });
}
