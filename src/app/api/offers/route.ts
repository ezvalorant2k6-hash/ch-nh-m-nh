import { NextRequest, NextResponse } from "next/server";
import {
  jsonError,
  requireUserPhone,
  resolveAuthenticatedProfile,
} from "@/lib/api-helpers";
import { createOfferRecord } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const user = await resolveAuthenticatedProfile();
    if (!user) {
      return jsonError("Vui lòng đăng nhập để gửi đề nghị giá.", 401);
    }
    const phoneErr = requireUserPhone(user);
    if (phoneErr) {
      return jsonError(phoneErr, 400);
    }

    const body = (await req.json()) as {
      listingIds?: unknown;
      amount?: unknown;
    };

    const listingIds = Array.isArray(body.listingIds)
      ? body.listingIds.map((v) => String(v))
      : [];
    const amount = Number(body.amount ?? 0);

    const result = await createOfferRecord({
      buyer: user,
      listingIds,
      amount,
    });

    if (!result.ok) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json(
      {
        ok: true,
        offer: result.offer,
        needsTopup: Boolean(result.offer.needsTopup),
        shortfall: result.shortfall,
        fundingDeadlineAt: result.offer.fundingDeadlineAt ?? null,
      },
      { status: 201 }
    );
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể gửi đề nghị giá.");
  }
}
