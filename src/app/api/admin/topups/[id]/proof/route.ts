import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { readDatabaseState, readPrivatePaymentProof } from "@/lib/storage";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const state = await readDatabaseState();
  const topup = state.walletTopups.find((t) => t.id === id && !t.deletedAt);
  if (!topup || !topup.proofImagePath) {
    return NextResponse.json({ error: "Không tìm thấy ảnh bill." }, { status: 404 });
  }

  const file = await readPrivatePaymentProof(topup.proofImagePath);
  if (!file) {
    return NextResponse.json({ error: "Ảnh bill không tồn tại." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      "Content-Type": file.mimeType,
      "Cache-Control": "private, no-store",
    },
  });
}
