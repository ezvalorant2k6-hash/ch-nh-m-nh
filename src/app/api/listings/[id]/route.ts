import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import {
  normalizeCategory,
  normalizeCondition,
  normalizeDistrict,
} from "@/lib/catalog";
import { isLiveOffer, releaseOfferHold, validatePositiveVnd } from "@/lib/domain";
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

      const listing = state.listings.find((l) => l.id === id && !l.deletedAt);
      if (!listing) return { error: "Không tìm thấy món.", status: 404 as const };
      if (listing.sellerId !== user.id) {
        return { error: "Chỉ chủ bài mới được chỉnh sửa món này.", status: 403 as const };
      }
      if (listing.status === "reserved" || listing.status === "sold") {
        return { error: "Không thể sửa món đang có đơn hoặc đã bán.", status: 400 as const };
      }

      const nowIso = new Date().toISOString();
      if (typeof body.title === "string") {
        const t = body.title.trim();
        if (t.length < 3 || t.length > 120) {
          throw new Error("Tên món cần từ 3 đến 120 ký tự.");
        }
        listing.title = t;
      }
      if (typeof body.description === "string") {
        const d = body.description.trim();
        if (d.length < 5 || d.length > 2000) {
          throw new Error("Mô tả cần từ 5 đến 2000 ký tự.");
        }
        listing.description = d;
      }
      if (body.price !== undefined) {
        listing.price = validatePositiveVnd(Number(body.price));
      }
      if (body.category !== undefined) {
        listing.category = normalizeCategory(body.category);
      }
      if (body.condition !== undefined) {
        listing.condition = normalizeCondition(body.condition);
      }
      if (body.district !== undefined) {
        listing.district = normalizeDistrict(body.district);
      }
      if (typeof body.meetupSpot === "string") {
        listing.meetupSpot = body.meetupSpot.trim().slice(0, 120);
      }
      if (body.negotiable !== undefined) {
        listing.negotiable = Boolean(body.negotiable);
      }
      if (body.status === "available" || body.status === "stopped") {
        listing.status = body.status;
      }
      listing.updatedAt = nowIso;

      // Nếu tin thay đổi khi đang có offer sống, giải phóng offer để bảo toàn công bằng
      for (const offer of state.offers) {
        if (!offer.deletedAt && isLiveOffer(offer) && offer.listingIds.includes(listing.id)) {
          releaseOfferHold(
            state,
            offer,
            "listing_changed",
            "Chủ món vừa cập nhật hoặc ngừng tin đăng; hoàn tiền giữ về ví người mua.",
            nowIso
          );
        }
      }

      return { listing };
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, listing: result.listing });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể cập nhật món.");
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await mutateDatabaseState(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return { error: "Vui lòng đăng nhập.", status: 401 as const };

      const listing = state.listings.find((l) => l.id === id && !l.deletedAt);
      if (!listing) return { error: "Không tìm thấy món.", status: 404 as const };
      if (listing.sellerId !== user.id) {
        return { error: "Chỉ chủ bài mới được xóa món này.", status: 403 as const };
      }
      if (listing.status === "reserved") {
        return { error: "Món đang giữ trong đơn hàng, không thể xóa.", status: 400 as const };
      }

      const nowIso = new Date().toISOString();
      for (const offer of state.offers) {
        if (!offer.deletedAt && isLiveOffer(offer) && offer.listingIds.includes(listing.id)) {
          releaseOfferHold(
            state,
            offer,
            "listing_changed",
            "Tin đăng đã bị gỡ; hoàn tiền giữ về ví người mua.",
            nowIso
          );
        }
      }
      listing.deletedAt = nowIso;
      listing.updatedAt = nowIso;
      return { ok: true };
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể xóa món.");
  }
}
