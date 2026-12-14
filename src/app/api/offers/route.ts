import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import { createOfferInContext } from "@/lib/domain";
import { ensureProfileWallet, mutateDatabaseState } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      listingIds?: unknown;
      amount?: unknown;
    };

    const listingIds = Array.isArray(body.listingIds)
      ? body.listingIds.map((v) => String(v))
      : [];
    const amount = Number(body.amount ?? 0);

    const result = await mutateDatabaseState(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return { error: "Vui lòng đăng nhập để gửi đề nghị giá.", status: 401 as const };

      const wallet = ensureProfileWallet(state, user.id);
      const offer = createOfferInContext(state, {
        buyer: user,
        listingIds,
        amount,
      });
      const shortfall = Math.max(0, offer.amount - wallet.available);
      return {
        offer,
        needsTopup: Boolean(offer.needsTopup),
        shortfall,
        fundingDeadlineAt: offer.fundingDeadlineAt ?? null,
      };
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json(
      {
        ok: true,
        offer: result.offer,
        needsTopup: result.needsTopup,
        shortfall: result.shortfall,
        fundingDeadlineAt: result.fundingDeadlineAt,
      },
      { status: 201 }
    );
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể gửi đề nghị giá.");
  }
}
