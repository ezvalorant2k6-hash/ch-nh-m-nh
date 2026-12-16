import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveAuthenticatedProfile } from "@/lib/api-helpers";
import { updateListingFairRecord } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const user = await resolveAuthenticatedProfile();
    if (!user) return jsonError("Vui lòng đăng nhập.", 401);

    const body = (await req.json()) as {
      listingId?: unknown;
      action?: unknown;
      urgentFair?: unknown;
      allowFairRec?: unknown;
    };
    const listingId = String(body.listingId ?? "").trim();
    const action = String(body.action ?? "set_preference");

    const result = await updateListingFairRecord({
      listingId,
      sellerId: user.id,
      action,
      urgentFair: Boolean(body.urgentFair),
      allowFairRec: body.allowFairRec !== false,
    });

    if (!result.ok) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, listing: result.listing });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể lưu tùy chọn.");
  }
}
