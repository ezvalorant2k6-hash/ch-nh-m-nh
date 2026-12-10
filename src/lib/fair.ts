import type { Listing } from "@/types/secondhand";

export interface FairRecommendation {
  recommended: boolean;
  unavailable?: boolean;
  optedOut?: boolean;
  cooldown: boolean;
  canRemind: boolean;
  reasons: Array<{ code: string; text: string }>;
  missingData: string[];
  classification: "Simulated";
}

const DAY_MS = 86_400_000;

/**
 * Gợi ý tự nguyện cho module "Tối nay lên kệ".
 * Chỉ gợi ý dựa trên ý muốn chủ món & tuổi tin đăng; KHÔNG tự tham gia, KHÔNG tự giảm giá.
 */
export function evaluateFairRecommendation(
  listing: Listing,
  nowMs: number = Date.now()
): FairRecommendation {
  const result: FairRecommendation = {
    recommended: false,
    cooldown: false,
    canRemind: false,
    reasons: [],
    missingData: [],
    classification: "Simulated",
  };

  if (listing.status !== "available") {
    result.unavailable = true;
    return result;
  }

  if (!listing.allowFairRec) {
    result.optedOut = true;
    return result;
  }

  const dismissedMs = listing.fairDismissedUntil
    ? new Date(listing.fairDismissedUntil).getTime()
    : 0;
  result.cooldown = Number.isFinite(dismissedMs) && dismissedMs > nowMs;

  if (listing.urgentFair) {
    result.reasons.push({
      code: "seller_urgent",
      text: "Bạn đã đánh dấu muốn chuyển món này sớm.",
    });
  }

  if (listing.negotiable) {
    result.reasons.push({
      code: "negotiable",
      text: "Món đang mở thương lượng giá, dễ ghép nhịp phiên tối.",
    });
  }

  const createdMs = new Date(listing.createdAt).getTime();
  const ageDays = Number.isFinite(createdMs)
    ? Math.max(0, Math.floor((nowMs - createdMs) / DAY_MS))
    : 0;

  if (ageDays >= 7) {
    result.reasons.push({
      code: "listing_age",
      text: `Tin đã đăng khoảng ${ageDays} ngày và vẫn ở trạng thái còn bán.`,
    });
  } else {
    result.missingData.push(
      "Món mới đăng dưới 7 ngày nên hệ thống chưa gợi ý dựa trên độ trôi tin."
    );
  }

  result.recommended = result.reasons.length > 0;
  result.canRemind = result.recommended && !result.cooldown;
  return result;
}
