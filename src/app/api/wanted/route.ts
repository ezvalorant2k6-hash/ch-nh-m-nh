import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import { normalizeDistrict } from "@/lib/catalog";
import { validatePositiveVnd } from "@/lib/domain";
import { mutateDatabaseState, readDatabaseState, savePublicUpload } from "@/lib/storage";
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
    const contentType = req.headers.get("content-type") ?? "";
    let title = "";
    let description = "";
    let budgetRaw = 0;
    let districtRaw: unknown;
    let meetupSpot = "";
    let imageUrl = "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      title = String(form.get("title") ?? "").trim();
      description = String(form.get("description") ?? "").trim();
      budgetRaw = Number(form.get("budget") ?? 0);
      districtRaw = form.get("district");
      meetupSpot = String(form.get("meetupSpot") ?? "").trim().slice(0, 120);

      const file = form.get("image");
      if (file instanceof File && file.size > 0) {
        if (file.size > 4 * 1024 * 1024) {
          return jsonError("Ảnh tham khảo cần nhỏ hơn 4MB.");
        }
        imageUrl = await savePublicUpload("wanted", file);
      }
    } else {
      const body = (await req.json()) as {
        title?: unknown;
        description?: unknown;
        budget?: unknown;
        district?: unknown;
        meetupSpot?: unknown;
        imageUrl?: unknown;
      };
      title = String(body.title ?? "").trim();
      description = String(body.description ?? "").trim();
      budgetRaw = Number(body.budget ?? 0);
      districtRaw = body.district;
      meetupSpot = String(body.meetupSpot ?? "").trim().slice(0, 120);
      imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";
    }

    const budget = validatePositiveVnd(budgetRaw);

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
        district: normalizeDistrict(districtRaw ?? user.district),
        meetupSpot,
        imageUrl,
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
