import type { DeliveryMethod, ShippingPayer } from "@/types/secondhand";

export const SCHEDULE_CARD_PREFIX = "[[SDS_SCHEDULE]]";

export interface ScheduleProposalPayload {
  kind: "proposal";
  proposalId: string;
  method: DeliveryMethod;
  payer: ShippingPayer;
  meetupSpot: string;
  meetupTime: string;
  itemTitle?: string;
  agreedPrice?: number;
}

export interface ScheduleResponsePayload {
  kind: "response";
  proposalId: string;
  decision: "accepted" | "reschedule";
}

export type ScheduleCardPayload = ScheduleProposalPayload | ScheduleResponsePayload;

export function encodeScheduleCard(payload: ScheduleCardPayload): string {
  return `${SCHEDULE_CARD_PREFIX}${JSON.stringify(payload)}`;
}

export function parseScheduleCard(text: string): ScheduleCardPayload | null {
  if (!text || !text.startsWith(SCHEDULE_CARD_PREFIX)) return null;
  try {
    const raw = text.slice(SCHEDULE_CARD_PREFIX.length);
    const parsed = JSON.parse(raw) as Partial<ScheduleCardPayload>;
    if (!parsed || typeof parsed !== "object" || typeof parsed.proposalId !== "string") {
      return null;
    }
    if (parsed.kind === "proposal") {
      return {
        kind: "proposal",
        proposalId: parsed.proposalId,
        method:
          parsed.method === "seller" || parsed.method === "platform" ? parsed.method : "pickup",
        payer:
          parsed.payer === "buyer" ||
          parsed.payer === "seller" ||
          parsed.payer === "split"
            ? parsed.payer
            : "none",
        meetupSpot: typeof parsed.meetupSpot === "string" ? parsed.meetupSpot : "",
        meetupTime: typeof parsed.meetupTime === "string" ? parsed.meetupTime : "",
        itemTitle: typeof parsed.itemTitle === "string" ? parsed.itemTitle : "",
        agreedPrice: typeof parsed.agreedPrice === "number" ? parsed.agreedPrice : 0,
      };
    }
    if (
      parsed.kind === "response" &&
      (parsed.decision === "accepted" || parsed.decision === "reschedule")
    ) {
      return {
        kind: "response",
        proposalId: parsed.proposalId,
        decision: parsed.decision,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function formatDeliveryMethodLabel(method: DeliveryMethod): string {
  if (method === "pickup") return "Tự lấy tại sảnh / đầu ngõ";
  if (method === "seller") return "Tự giao quanh khu";
  return "Giao qua hãng";
}

export function formatShippingPayerLabel(payer: ShippingPayer): string {
  if (payer === "buyer") return "Người mua chịu phí ship";
  if (payer === "seller") return "Người bán chịu phí ship";
  if (payer === "split") return "Chia đôi phí ship";
  return "Không phát sinh phí ship";
}

export function formatMeetupDateTime(value: string): string {
  const clean = value.trim();
  if (!clean) return "";
  // datetime-local format YYYY-MM-DDTHH:mm
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(clean)) {
    const date = new Date(clean);
    if (!Number.isNaN(date.getTime())) {
      return new Intl.DateTimeFormat("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
      }).format(date);
    }
  }
  return clean;
}

export function formatScheduleMessagePreview(text: string): string {
  const card = parseScheduleCard(text);
  if (!card) return text;
  if (card.kind === "proposal") {
    return `Đề xuất lịch hẹn · ${formatDeliveryMethodLabel(card.method)}`;
  }
  return card.decision === "accepted"
    ? "Đã đồng ý lịch hẹn giao nhận"
    : "Đề nghị đổi lịch hẹn giao nhận";
}
