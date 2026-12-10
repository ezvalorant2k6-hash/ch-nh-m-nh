import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { mutateDatabaseState } from "@/lib/storage";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = (await req.json()) as { status?: unknown; note?: unknown };
    const status =
      body.status === "reviewed" || body.status === "dismissed" || body.status === "open"
        ? body.status
        : null;
    if (!status) {
      return NextResponse.json({ error: "Trạng thái báo cáo không hợp lệ." }, { status: 400 });
    }
    const note = String(body.note ?? "").trim().slice(0, 400);

    const result = await mutateDatabaseState((state) => {
      const report = state.reports.find((r) => r.id === id && !r.deletedAt);
      if (!report) return { error: "Không tìm thấy báo cáo.", status: 404 as const };
      report.status = status;
      report.note = note;
      report.reviewedAt = status === "open" ? null : new Date().toISOString();
      return { report };
    });

    if ("error" in result && result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, report: result.report });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Không thể cập nhật báo cáo." },
      { status: 400 }
    );
  }
}
