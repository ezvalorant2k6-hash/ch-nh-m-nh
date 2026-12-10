import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import { mutateDatabaseState } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      listingId?: unknown;
      action?: unknown;
      urgentFair?: unknown;
      allowFairRec?: unknown;
    };
    const listingId = String(body.listingId ?? "").trim();
    const action = String(body.action ?? "set_preference");

    const result = await mutateDatabaseState(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return { error: "Vui lòng đăng nhập.", status: 401 as const };

      const listing = state.listings.find((l) => l.id === listingId && !l.deletedAt);
      if (!listing) return { error: "Không tìm thấy món.", status: 404 as const };
      if (listing.sellerId !== user.id) {
        return { error: "Chỉ chủ món mới được chỉnh tùy chọn Tối nay lên kệ.", status: 403 as const };
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      if (action === "dismiss") {
        listing.fairDismissedUntil = new Date(nowMs + 7 * 86_400_000).toISOString();
      } else {
        listing.urgentFair = Boolean(body.urgentFair);
        listing.allowFairRec = body.allowFairRec !== false;
        if (!listing.allowFairRec) {
          listing.fairDismissedUntil = null;
        }
      }
      listing.updatedAt = nowIso;
      return { listing };
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, listing: result.listing });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể lưu tùy chọn.");
  }
}
