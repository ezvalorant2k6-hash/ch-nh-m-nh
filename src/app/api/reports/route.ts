import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveAuthenticatedProfile } from "@/lib/api-helpers";
import { createReportRecord } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const user = await resolveAuthenticatedProfile();
    if (!user) return jsonError("Vui lòng đăng nhập để gửi báo cáo.", 401);

    const body = (await req.json()) as {
      kind?: unknown;
      targetId?: unknown;
      reason?: unknown;
    };
    const kind = body.kind === "user" ? "user" : "product";
    const targetId = String(body.targetId ?? "").trim();
    const reason = String(body.reason ?? "").trim();

    if (!targetId) return jsonError("Thiếu đối tượng báo cáo.");
    if (reason.length < 5 || reason.length > 600) {
      return jsonError("Lý do báo cáo cần dài từ 5 đến 600 ký tự.");
    }

    const result = await createReportRecord({
      reporter: user,
      kind,
      targetId,
      reason,
    });

    if (!result.ok) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, report: result.report }, { status: 201 });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể gửi báo cáo.");
  }
}
