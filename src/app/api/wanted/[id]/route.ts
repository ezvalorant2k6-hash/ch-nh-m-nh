import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import { normalizeDistrict } from "@/lib/catalog";
import { validatePositiveVnd } from "@/lib/domain";
import { mutateDatabaseState } from "@/lib/storage";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as Record<string, unknown>;

    const result = await mutateDatabaseState(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return { error: "Vui lòng đăng nhập.", status: 401 as const };

      const post = state.wantedPosts.find((w) => w.id === id && !w.deletedAt);
      if (!post) return { error: "Không tìm thấy tin cần mua.", status: 404 as const };
      if (post.posterId !== user.id) {
        return { error: "Chỉ người đăng mới được sửa tin cần mua.", status: 403 as const };
      }

      if (typeof body.title === "string") {
        const t = body.title.trim();
        if (t.length < 3 || t.length > 120) {
          throw new Error("Tiêu đề cần từ 3 đến 120 ký tự.");
        }
        post.title = t;
      }
      if (typeof body.description === "string") {
        const d = body.description.trim();
        if (d.length < 5 || d.length > 1500) {
          throw new Error("Mô tả cần từ 5 đến 1500 ký tự.");
        }
        post.description = d;
      }
      if (body.budget !== undefined) {
        post.budget = validatePositiveVnd(Number(body.budget));
      }
      if (body.district !== undefined) {
        post.district = normalizeDistrict(body.district);
      }
      if (body.status === "open" || body.status === "closed") {
        post.status = body.status;
      }
      post.updatedAt = new Date().toISOString();
      return { wantedPost: post };
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, wantedPost: result.wantedPost });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể cập nhật tin cần mua.");
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const result = await mutateDatabaseState(async (state) => {
    const user = await resolveCurrentProfile(state);
    if (!user) return { error: "Vui lòng đăng nhập.", status: 401 as const };

    const post = state.wantedPosts.find((w) => w.id === id && !w.deletedAt);
    if (!post) return { error: "Không tìm thấy tin cần mua.", status: 404 as const };
    if (post.posterId !== user.id) {
      return { error: "Chỉ người đăng mới được xóa tin cần mua.", status: 403 as const };
    }
    post.deletedAt = new Date().toISOString();
    return { ok: true };
  });

  if ("error" in result && result.error) {
    return jsonError(result.error, result.status);
  }
  return NextResponse.json({ ok: true });
}
