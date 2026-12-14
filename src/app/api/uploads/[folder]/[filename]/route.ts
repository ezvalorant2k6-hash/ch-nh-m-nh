import { NextRequest, NextResponse } from "next/server";
import { readLocalPublicUpload } from "@/lib/storage";

const ALLOWED_PUBLIC_FOLDERS = new Set([
  "listings",
  "wanted",
  "chat",
  "handover",
  "qr",
  "services",
]);

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ folder: string; filename: string }> }
) {
  const { folder, filename } = await context.params;
  // Tuyệt đối không phục vụ payment-proofs qua endpoint công khai
  if (folder === "payment-proofs") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!ALLOWED_PUBLIC_FOLDERS.has(folder)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const file = await readLocalPublicUpload(folder, filename);
  if (!file) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      "Content-Type": file.mimeType,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
