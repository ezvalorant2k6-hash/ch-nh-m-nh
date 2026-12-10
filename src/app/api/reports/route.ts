import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import { mutateDatabaseState } from "@/lib/storage";
import type { Report } from "@/types/secondhand";

export async function POST(req: NextRequest) {
  try {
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

    const result = await mutateDatabaseState(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return { error: "Vui lòng đăng nhập để gửi báo cáo.", status: 401 as const };

      let targetLabel = targetId;
      if (kind === "product") {
        const item = state.listings.find((l) => l.id === targetId && !l.deletedAt);
        if (!item) return { error: "Không tìm thấy món bị báo cáo.", status: 404 as const };
        targetLabel = `${item.title} (${item.sellerName})`;
      } else {
        const targetUser = state.profiles.find((p) => p.id === targetId && !p.deletedAt);
        if (!targetUser) return { error: "Không tìm thấy tài khoản bị báo cáo.", status: 404 as const };
        targetLabel = targetUser.displayName;
      }

      const report: Report = {
        id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        reporterId: user.id,
        reporterName: user.displayName,
        kind,
        targetId,
        targetLabel,
        reason,
        status: "open",
        note: "",
        createdAt: new Date().toISOString(),
        reviewedAt: null,
        deletedAt: null,
      };
      state.reports.unshift(report);
      return { report };
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, report: result.report }, { status: 201 });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể gửi báo cáo.");
  }
}
