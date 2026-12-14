import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import {
  normalizeCategory,
  normalizeCondition,
  normalizeDistrict,
} from "@/lib/catalog";
import { validatePositiveVnd } from "@/lib/domain";
import {
  mutateDatabaseState,
  readDatabaseState,
  savePublicUpload,
} from "@/lib/storage";
import type { Listing } from "@/types/secondhand";

export async function GET() {
  const state = await readDatabaseState();
  return NextResponse.json(
    { listings: state.listings.filter((l) => !l.deletedAt) },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    let title = "";
    let description = "";
    let priceRaw = 0;
    let categoryRaw = "";
    let conditionRaw = "";
    let districtRaw = "";
    let meetupSpot = "";
    let negotiable = true;
    const imageUrls: string[] = [];

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      title = String(form.get("title") ?? "").trim();
      description = String(form.get("description") ?? "").trim();
      priceRaw = Number(form.get("price") ?? 0);
      categoryRaw = String(form.get("category") ?? "");
      conditionRaw = String(form.get("condition") ?? "");
      districtRaw = String(form.get("district") ?? "");
      meetupSpot = String(form.get("meetupSpot") ?? "").trim().slice(0, 120);
      negotiable = String(form.get("negotiable") ?? "true") !== "false";

      const files = [...form.getAll("images"), ...form.getAll("image")].filter(
        (entry): entry is File => entry instanceof File && entry.size > 0
      );
      if (files.length > 5) {
        return jsonError("Mỗi món chỉ đăng tối đa 5 ảnh.");
      }
      for (const file of files) {
        if (file.size > 4 * 1024 * 1024) {
          return jsonError("Mỗi ảnh món cần nhỏ hơn 4MB.");
        }
        const uploadedUrl = await savePublicUpload("listings", file);
        imageUrls.push(uploadedUrl);
      }
    } else {
      const body = (await req.json()) as Record<string, unknown>;
      title = String(body.title ?? "").trim();
      description = String(body.description ?? "").trim();
      priceRaw = Number(body.price ?? 0);
      categoryRaw = String(body.category ?? "");
      conditionRaw = String(body.condition ?? "");
      districtRaw = String(body.district ?? "");
      meetupSpot = String(body.meetupSpot ?? "").trim().slice(0, 120);
      negotiable = body.negotiable !== false;

      if (Array.isArray(body.imageUrls)) {
        for (const raw of body.imageUrls.slice(0, 5)) {
          if (typeof raw === "string" && raw.trim()) {
            imageUrls.push(raw.trim());
          }
        }
      }
      if (typeof body.imageUrl === "string" && body.imageUrl.trim() && !imageUrls.includes(body.imageUrl.trim())) {
        imageUrls.unshift(body.imageUrl.trim());
      }
    }

    if (title.length < 3 || title.length > 120) {
      return jsonError("Tên món cần dài từ 3 đến 120 ký tự.");
    }
    if (description.length < 5 || description.length > 2000) {
      return jsonError("Mô tả tình trạng món cần dài từ 5 đến 2000 ký tự.");
    }
    const price = validatePositiveVnd(priceRaw);

    const created = await mutateDatabaseState<Listing | null>(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return null;

      const nowIso = new Date().toISOString();
      const listing: Listing = {
        id: `lst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        sellerId: user.id,
        sellerName: user.displayName,
        sellerIsVirtual: false,
        title,
        description,
        price,
        category: normalizeCategory(categoryRaw),
        condition: normalizeCondition(conditionRaw),
        district: normalizeDistrict(districtRaw || user.district),
        meetupSpot,
        negotiable,
        imageUrl: imageUrls[0] ?? "",
        imageUrls: imageUrls.slice(0, 5),
        status: "available",
        confirmedAt: nowIso,
        urgentFair: false,
        allowFairRec: true,
        fairDismissedUntil: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        deletedAt: null,
      };
      state.listings.unshift(listing);
      return listing;
    });

    if (!created) {
      return jsonError("Vui lòng đăng nhập trước khi đăng bán món.", 401);
    }

    return NextResponse.json({ ok: true, listing: created }, { status: 201 });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể đăng món.");
  }
}
