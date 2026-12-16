import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveAuthenticatedProfile } from "@/lib/api-helpers";
import { softDeleteListingRecord, updateListingRecord } from "@/lib/storage";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await resolveAuthenticatedProfile();
    if (!user) return jsonError("Vui lòng đăng nhập.", 401);

    const { id } = await context.params;
    const body = (await req.json()) as Record<string, unknown>;

    const result = await updateListingRecord({
      id,
      sellerId: user.id,
      body,
    });

    if (!result.ok) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, listing: result.listing });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể cập nhật món.");
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await resolveAuthenticatedProfile();
    if (!user) return jsonError("Vui lòng đăng nhập.", 401);

    const { id } = await context.params;
    const result = await softDeleteListingRecord(id, user.id);
    if (!result.ok) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể xóa món.");
  }
}
