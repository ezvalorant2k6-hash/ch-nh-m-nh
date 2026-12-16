import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveAuthenticatedProfile } from "@/lib/api-helpers";
import { confirmListingStockRecord } from "@/lib/storage";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await resolveAuthenticatedProfile();
    if (!user) return jsonError("Vui lòng đăng nhập.", 401);

    const { id } = await context.params;
    const result = await confirmListingStockRecord(id, user.id);

    if (!result.ok) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, listing: result.listing });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể xác nhận còn hàng.");
  }
}
