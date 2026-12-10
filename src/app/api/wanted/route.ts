import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import { normalizeDistrict } from "@/lib/catalog";
import { validatePositiveVnd } from "@/lib/domain";
import { mutateDatabaseState, readDatabaseState } from "@/lib/storage";
import type { WantedPost } from "@/types/secondhand";

export async function GET() {
  const state = await readDatabaseState();
  return NextResponse.json(
    { wantedPosts: state.wantedPosts.filter((w) => !w.deletedAt) },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      title?: unknown;
      description?: unknown;
      budget?: unknown;
      district?: unknown;
    };
    const title = String(body.title ?? "").trim();
    const description = String(body.description ?? "").trim();
    const budget = validatePositiveVnd(Number(body.budget ?? 0));

    if (title.length < 3 || title.length > 120) {
      return jsonError("Tiêu đề cần mua cần dài từ 3 đến 120 ký tự.");
    }
    if (description.length < 5 || description.length > 1500) {
      return jsonError("Mô tả nhu cầu cần dài từ 5 đến 1500 ký tự.");
    }

    const created = await mutateDatabaseState<WantedPost | null>(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return null;
      const nowIso = new Date().toISOString();
      const post: WantedPost = {
        id: `w_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        posterId: user.id,
        posterName: user.displayName,
        title,
        description,
        budget,
        district: normalizeDistrict(body.district ?? user.district),
        status: "open",
        createdAt: nowIso,
        updatedAt: nowIso,
        deletedAt: null,
      };
      state.wantedPosts.unshift(post);
      return post;
    });

    if (!created) {
      return jsonError("Vui lòng đăng nhập để đăng nhu cầu cần mua.", 401);
    }

    return NextResponse.json({ ok: true, wantedPost: created }, { status: 201 });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể đăng nhu cầu.");
  }
}
