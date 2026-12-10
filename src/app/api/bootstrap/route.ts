import { NextResponse } from "next/server";
import { buildBootstrapPayload } from "@/lib/bootstrap";

export async function GET() {
  const payload = await buildBootstrapPayload();
  return NextResponse.json(payload, {
    headers: { "Cache-Control": "no-store" },
  });
}
