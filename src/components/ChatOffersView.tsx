"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarClock,
  Check,
  ChevronDown,
  ImagePlus,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/components/AppContext";
import { resolveListingImageUrl } from "@/lib/catalog";
import {
  getChatThreadKey,
  getChatThreadUrl,
  parseChatThreadId,
  type ActiveChatTarget,
} from "@/lib/chat-routes";
import { formatDateTimeVN, formatShortTimeVN, formatVND } from "@/lib/format";
import { compressImageFile } from "@/lib/image-compress";
import {
  encodeScheduleCard,
  formatDeliveryMethodLabel,
  formatMeetupDateTime,
  formatScheduleMessagePreview,
  formatShippingPayerLabel,
  parseScheduleCard,
  type ScheduleProposalPayload,
  type ScheduleResponsePayload,
} from "@/lib/schedule-card";
import type { DeliveryMethod, ShippingPayer } from "@/types/secondhand";

const CHAT_QUICK_REPLIES = [
  "Mình có món này",
  "Gửi bạn xem ảnh nhé",
  "Chốt qua sảnh lấy nha",
] as const;

interface ChatOffersViewProps {
  threadParam: string | null;
}

export function ChatOffersView({ threadParam }: ChatOffersViewProps) {
  const { data, openAuthDialog, refreshData, unreadThreadKeys, markThreadRead } = useApp();
  const {
    currentUser,
    listings,
    wantedPosts,
    messages,
    offers,
    orders,
    virtualPartners,
    sandboxMode,
    peerNames = {},
  } = data;

  const [text, setText] = useState("");
  const [chatFile, setChatFile] = useState<File | null>(null);
  const [chatFilePreviewUrl, setChatFilePreviewUrl] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const [counterOfferId, setCounterOfferId] = useState<string | null>(null);
  const [counterPrice, setCounterPrice] = useState("");
  const [withdrawOfferId, setWithdrawOfferId] = useState<string | null>(null);
  const [withdrawReason, setWithdrawReason] = useState("");

  const [mobileDeliveryExpanded, setMobileDeliveryExpanded] = useState(false);

  // State cho Thẻ chốt giao nhận
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>("pickup");
  const [shippingPayer, setShippingPayer] = useState<Exclude<ShippingPayer, "none">>("buyer");
  const [meetupSpot, setMeetupSpot] = useState("");
  const [meetupTime, setMeetupTime] = useState("");
  const [savingDelivery, setSavingDelivery] = useState(false);
  const [respondingProposalId, setRespondingProposalId] = useState<string | null>(null);

  const chatInputRef = useRef<HTMLInputElement>(null);
  const meetupTimeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMobileDeliveryExpanded(false);
    setCounterOfferId(null);
    setWithdrawOfferId(null);
  }, [threadParam]);

  useEffect(() => {
    return () => {
      if (chatFilePreviewUrl) {
        URL.revokeObjectURL(chatFilePreviewUrl);
      }
    };
  }, [chatFilePreviewUrl]);

  const clearAttachedPhoto = useCallback(() => {
    setChatFile(null);
    setChatFilePreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  const resolvePeerName = useCallback(
    (peerId: string): string => {
      if (peerNames[peerId]) return peerNames[peerId];
      const listingMatch = listings.find((l) => l.sellerId === peerId);
      if (listingMatch) return listingMatch.sellerName;
      const wantedMatch = wantedPosts.find((w) => w.posterId === peerId);
      if (wantedMatch) return wantedMatch.posterName;
      const offerMatch = offers.find((o) => o.buyerId === peerId || o.sellerId === peerId);
      if (offerMatch) {
        return offerMatch.buyerId === peerId ? offerMatch.buyerName : offerMatch.sellerName;
      }
      const msgMatch = messages.find((m) => m.senderId === peerId);
      if (msgMatch?.senderName) return msgMatch.senderName;
      return "Người dùng";
    },
    [peerNames, listings, wantedPosts, offers, messages]
  );

  const parsedTarget = useMemo(
    () => (threadParam ? parseChatThreadId(threadParam) : null),
    [threadParam]
  );

  const threads = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        target: ActiveChatTarget;
        itemTitle: string;
        peerName: string;
        district: string;
        price: number;
        isWanted: boolean;
        thumbUrl: string;
        lastMessage: string;
        lastAt: string;
      }
    >();

    for (const msg of messages) {
      if (msg.listingId) {
        const l = listings.find((x) => x.id === msg.listingId);
        const peer = msg.senderId === currentUser?.id ? msg.peerId : msg.senderId;
        const key = `listing:${msg.listingId}:${peer}`;
        const existing = map.get(key);
        const lastMsg = msg.text
          ? formatScheduleMessagePreview(msg.text)
          : msg.imageUrl
            ? "[Đã gửi ảnh]"
            : "";
        if (!existing || new Date(msg.createdAt) >= new Date(existing.lastAt)) {
          map.set(key, {
            key,
            target: { kind: "listing", id: msg.listingId, peerId: peer },
            itemTitle: l?.title || "Món đồ cũ",
            peerName: resolvePeerName(peer),
            district: l?.district ?? "",
            price: l?.price ?? 0,
            isWanted: false,
            thumbUrl: l ? resolveListingImageUrl(l) : "",
            lastMessage: lastMsg,
            lastAt: msg.createdAt,
          });
        }
      } else if (msg.wantedId) {
        const w = wantedPosts.find((x) => x.id === msg.wantedId);
        const peer = msg.senderId === currentUser?.id ? msg.peerId : msg.senderId;
        const key = `wanted:${msg.wantedId}:${peer}`;
        const existing = map.get(key);
        const lastMsg = msg.text
          ? formatScheduleMessagePreview(msg.text)
          : msg.imageUrl
            ? "[Đã gửi ảnh]"
            : "";
        if (!existing || new Date(msg.createdAt) >= new Date(existing.lastAt)) {
          map.set(key, {
            key,
            target: { kind: "wanted", id: msg.wantedId, peerId: peer },
            itemTitle: w?.title || "Nhu cầu tìm mua",
            peerName: resolvePeerName(peer),
            district: w?.district ?? "",
            price: w?.budget ?? 0,
            isWanted: true,
            thumbUrl: w?.imageUrl || "",
            lastMessage: lastMsg,
            lastAt: msg.createdAt,
          });
        }
      }
    }

    for (const off of offers) {
      const peer = off.buyerId === currentUser?.id ? off.sellerId : off.buyerId;
      const key = `listing:${off.primaryListingId}:${peer}`;
      const l = listings.find((x) => x.id === off.primaryListingId);
      if (!map.has(key)) {
        map.set(key, {
          key,
          target: { kind: "listing", id: off.primaryListingId, peerId: peer },
          itemTitle: off.snapshots[0]?.title || l?.title || "Đề nghị mua",
          peerName: off.buyerId === currentUser?.id ? off.sellerName : off.buyerName,
          district: l?.district ?? off.snapshots[0]?.district ?? "",
          price: off.amount,
          isWanted: false,
          thumbUrl: off.snapshots[0]?.imageUrl || (l ? resolveListingImageUrl(l) : ""),
          lastMessage: `Đề nghị giá ${formatVND(off.amount)}`,
          lastAt: off.updatedAt,
        });
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime()
    );
  }, [messages, offers, listings, wantedPosts, currentUser, resolvePeerName]);

  const activeTarget = useMemo(() => {
    if (!parsedTarget || !currentUser || parsedTarget.peerId === currentUser.id) {
      return null;
    }
    return parsedTarget;
  }, [parsedTarget, currentUser]);

  const activeListing =
    activeTarget?.kind === "listing"
      ? listings.find((l) => l.id === activeTarget.id) ?? null
      : null;
  const activeWanted =
    activeTarget?.kind === "wanted"
      ? wantedPosts.find((w) => w.id === activeTarget.id) ?? null
      : null;

  const threadMessages = useMemo(() => {
    if (!activeTarget) return [];
    return messages.filter((m) =>
      activeTarget.kind === "listing"
        ? m.listingId === activeTarget.id &&
          (m.senderId === activeTarget.peerId || m.peerId === activeTarget.peerId)
        : m.wantedId === activeTarget.id &&
          (m.senderId === activeTarget.peerId || m.peerId === activeTarget.peerId)
    );
  }, [messages, activeTarget]);

  const threadOffers = useMemo(() => {
    if (!activeTarget || activeTarget.kind !== "listing") return [];
    return offers.filter(
      (o) =>
        o.listingIds.includes(activeTarget.id) &&
        (o.buyerId === activeTarget.peerId || o.sellerId === activeTarget.peerId)
    );
  }, [offers, activeTarget]);

  const isInvalidThread = useMemo(() => {
    if (threadParam === null || !currentUser) return false;
    if (!parsedTarget) return true;
    if (parsedTarget.peerId === currentUser.id) return true;
    if (threadMessages.length > 0 || threadOffers.length > 0) return false;

    if (parsedTarget.kind === "listing") {
      if (!activeListing) return true;
      if (activeListing.sellerId !== parsedTarget.peerId && !peerNames[parsedTarget.peerId]) {
        return true;
      }
      return false;
    }

    if (!activeWanted) return true;
    if (activeWanted.posterId !== parsedTarget.peerId && !peerNames[parsedTarget.peerId]) {
      return true;
    }
    return false;
  }, [
    threadParam,
    currentUser,
    parsedTarget,
    threadMessages.length,
    threadOffers.length,
    activeListing,
    activeWanted,
    peerNames,
  ]);

  useEffect(() => {
    if (!activeTarget || isInvalidThread) return;
    const key = getChatThreadKey(activeTarget);
    if (unreadThreadKeys.has(key)) {
      markThreadRead(key);
    }
  }, [activeTarget, isInvalidThread, unreadThreadKeys, markThreadRead]);

  // Đơn hàng đang mở gắn với cuộc hội thoại này (nếu đã chốt offer)
  const activeOrder = useMemo(() => {
    if (!activeTarget || activeTarget.kind !== "listing") return null;
    return (
      orders.find(
        (o) =>
          o.listingIds.includes(activeTarget.id) &&
          (o.buyerId === activeTarget.peerId || o.sellerId === activeTarget.peerId) &&
          !["cancelled", "refunded"].includes(o.status)
      ) ?? null
    );
  }, [orders, activeTarget]);

  useEffect(() => {
    if (activeOrder?.delivery) {
      setDeliveryMethod(activeOrder.delivery.method);
      if (
        activeOrder.delivery.payer === "buyer" ||
        activeOrder.delivery.payer === "seller" ||
        activeOrder.delivery.payer === "split"
      ) {
        setShippingPayer(activeOrder.delivery.payer);
      }
      setMeetupSpot(activeOrder.delivery.meetupSpot || activeListing?.meetupSpot || "");
      setMeetupTime(activeOrder.delivery.meetupTime || "");
    } else {
      setDeliveryMethod("pickup");
      setShippingPayer("buyer");
      setMeetupSpot(activeListing?.meetupSpot || activeWanted?.meetupSpot || "");
      setMeetupTime("");
    }
  }, [activeOrder, activeListing, activeWanted]);

  const isPeerVirtual = useMemo(() => {
    if (!sandboxMode || !activeTarget) return false;
    return virtualPartners.some((v) => v.id === activeTarget.peerId);
  }, [sandboxMode, activeTarget, virtualPartners]);

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      openAuthDialog();
      return;
    }
    if (!activeTarget || isInvalidThread) return;
    if (!text.trim() && !chatFile) {
      toast.error("Nhập tin nhắn hoặc chọn ảnh.");
      return;
    }

    setSending(true);
    try {
      const form = new FormData();
      if (activeTarget.kind === "listing") form.set("listingId", activeTarget.id);
      else form.set("wantedId", activeTarget.id);
      form.set("peerId", activeTarget.peerId);
      form.set("text", text.trim());
      if (chatFile) form.set("image", chatFile);

      const res = await fetch("/api/messages", { method: "POST", body: form });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Không gửi được tin nhắn.");
        return;
      }
      setText("");
      clearAttachedPhoto();
      await refreshData();
    } catch {
      toast.error("Lỗi kết nối khi gửi tin.");
    } finally {
      setSending(false);
    }
  }

  async function handleVirtualReply() {
    if (!sandboxMode || !currentUser || !activeTarget || !isPeerVirtual) return;
    const form = new FormData();
    if (activeTarget.kind === "listing") form.set("listingId", activeTarget.id);
    else form.set("wantedId", activeTarget.id);
    form.set("peerId", currentUser.id);
    form.set("asVirtualSenderId", activeTarget.peerId);
    form.set(
      "text",
      "Mình xác nhận món vẫn còn như mô tả. Bạn có thể gửi đề nghị giá hoặc chốt lịch hẹn nhé."
    );
    const res = await fetch("/api/messages", { method: "POST", body: form });
    if (res.ok) {
      toast.success("Đối tác ảo đã phản hồi.");
      await refreshData();
    }
  }

  async function handleOfferAction(
    offerId: string,
    action: string,
    extra: Record<string, unknown> = {}
  ) {
    try {
      const res = await fetch(`/api/offers/${offerId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const data = (await res.json()) as { error?: string; order?: unknown };
      if (!res.ok) {
        toast.error(data.error || "Không xử lý được đề nghị.");
        await refreshData();
        return;
      }
      toast.success(
        data.order
          ? "Đã chốt đề nghị và tạo đơn hàng thành công!"
          : "Đã cập nhật trạng thái đề nghị."
      );
      setCounterOfferId(null);
      setWithdrawOfferId(null);
      await refreshData();
    } catch {
      toast.error("Lỗi kết nối.");
    }
  }

  const activeThreadSummary = threads.find(
    (t) =>
      activeTarget &&
      t.target.kind === activeTarget.kind &&
      t.target.id === activeTarget.id &&
      t.target.peerId === activeTarget.peerId
  );

  const agreedPrice =
    activeOrder?.amount ??
    threadOffers[0]?.counterAmount ??
    threadOffers[0]?.amount ??
    activeListing?.price ??
    activeWanted?.budget ??
    0;

  const activeItemTitle =
    activeListing?.title ||
    activeWanted?.title ||
    activeThreadSummary?.itemTitle ||
    "Món đồ đang trao đổi";

  const activePeerName = activeTarget
    ? activeThreadSummary?.peerName || resolvePeerName(activeTarget.peerId)
    : "Người dùng";

  const activeDistrict = activeListing?.district || activeWanted?.district || "";

  const latestPeerActivityMs = useMemo(() => {
    if (!currentUser) return 0;
    let maxMs = 0;
    for (const m of threadMessages) {
      if (m.senderId !== currentUser.id) {
        const t = new Date(m.createdAt).getTime();
        if (t > maxMs) maxMs = t;
      }
    }
    for (const o of threadOffers) {
      const peerActed =
        (o.status === "accepted" || o.status === "countered" || o.status === "rejected") &&
        o.buyerId === currentUser.id;
      if (peerActed) {
        const t = new Date(o.updatedAt).getTime();
        if (t > maxMs) maxMs = t;
      }
    }
    return maxMs;
  }, [threadMessages, threadOffers, currentUser]);

  const scheduleResponsesByProposalId = useMemo(() => {
    const map = new Map<string, ScheduleResponsePayload & { at: string; senderId: string }>();
    for (const m of threadMessages) {
      const card = parseScheduleCard(m.text);
      if (card?.kind === "response") {
        map.set(card.proposalId, {
          ...card,
          at: m.createdAt,
          senderId: m.senderId,
        });
      }
    }
    return map;
  }, [threadMessages]);

  async function handleConfirmDeliveryCard() {
    if (!activeTarget || !currentUser) return;
    setSavingDelivery(true);
    try {
      if (
        activeOrder &&
        (activeOrder.status === "awaiting_delivery" || activeOrder.status === "ready")
      ) {
        const res = await fetch(`/api/orders/${activeOrder.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "set_delivery",
            method: deliveryMethod,
            payer: deliveryMethod === "pickup" ? "none" : shippingPayer,
            meetupSpot,
            meetupTime,
            agreedInChat: true,
          }),
        });
        const json = (await res.json()) as { error?: string };
        if (!res.ok) {
          toast.error(json.error || "Không lưu được lịch giao nhận.");
          return;
        }
      }

      const proposalPayload: ScheduleProposalPayload = {
        kind: "proposal",
        proposalId: `sch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        method: deliveryMethod,
        payer: deliveryMethod === "pickup" ? "none" : shippingPayer,
        meetupSpot: meetupSpot.trim(),
        meetupTime: meetupTime.trim(),
        itemTitle: activeItemTitle,
        agreedPrice,
      };

      const form = new FormData();
      if (activeTarget.kind === "listing") form.set("listingId", activeTarget.id);
      else form.set("wantedId", activeTarget.id);
      form.set("peerId", activeTarget.peerId);
      form.set("text", encodeScheduleCard(proposalPayload));

      const msgRes = await fetch("/api/messages", { method: "POST", body: form });
      if (!msgRes.ok) {
        toast.error("Không gửi được thẻ xác nhận lịch hẹn.");
        return;
      }
      toast.success("Đã gửi thẻ xác nhận lịch hẹn vào khung chat!");
      setMobileDeliveryExpanded(false);
      await refreshData();
    } finally {
      setSavingDelivery(false);
    }
  }

  async function handleScheduleDecision(
    proposal: ScheduleProposalPayload,
    decision: "accepted" | "reschedule"
  ) {
    if (!activeTarget || !currentUser) return;
    setRespondingProposalId(proposal.proposalId);
    try {
      if (
        decision === "accepted" &&
        activeOrder &&
        (activeOrder.status === "awaiting_delivery" || activeOrder.status === "ready")
      ) {
        const orderRes = await fetch(`/api/orders/${activeOrder.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "set_delivery",
            method: proposal.method,
            payer: proposal.method === "pickup" ? "none" : proposal.payer,
            meetupSpot: proposal.meetupSpot,
            meetupTime: proposal.meetupTime,
            agreedInChat: true,
          }),
        });
        if (!orderRes.ok) {
          const errJson = (await orderRes.json()) as { error?: string };
          toast.error(errJson.error || "Không đồng bộ được lịch hẹn vào đơn.");
          return;
        }
      }

      const form = new FormData();
      if (activeTarget.kind === "listing") form.set("listingId", activeTarget.id);
      else form.set("wantedId", activeTarget.id);
      form.set("peerId", activeTarget.peerId);
      form.set(
        "text",
        encodeScheduleCard({
          kind: "response",
          proposalId: proposal.proposalId,
          decision,
        })
      );

      const res = await fetch("/api/messages", { method: "POST", body: form });
      if (!res.ok) {
        toast.error("Không gửi được phản hồi lịch hẹn.");
        return;
      }

      if (decision === "reschedule") {
        setDeliveryMethod(proposal.method);
        if (
          proposal.payer === "buyer" ||
          proposal.payer === "seller" ||
          proposal.payer === "split"
        ) {
          setShippingPayer(proposal.payer);
        }
        setMeetupSpot(proposal.meetupSpot);
        setMeetupTime(proposal.meetupTime);
        setMobileDeliveryExpanded(true);
        setTimeout(() => meetupTimeInputRef.current?.focus(), 60);
        toast.info("Hãy chọn điểm hẹn hoặc giờ hẹn mới ở Thẻ chốt giao nhận.");
      } else {
        toast.success("Đã đồng ý lịch hẹn giao nhận!");
      }

      await refreshData();
    } finally {
      setRespondingProposalId(null);
    }
  }

  async function handleAttachPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    if (!raw) return;
    const compressed = await compressImageFile(raw, { maxDimension: 1000, quality: 0.8 });
    const preview = URL.createObjectURL(compressed);
    setChatFile(compressed);
    setChatFilePreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return preview;
    });
    e.target.value = "";
  }

  if (!currentUser) {
    return (
      <div className="flex flex-col items-center rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-6 py-12 text-center">
        <img
          src="/brand/empty-chat.png"
          alt=""
          width={220}
          height={135}
          className="mb-4 h-32 w-auto object-contain"
        />
        <h1 className="text-xl font-bold text-[#18181B]">Tin nhắn & Chốt giao nhận</h1>
        <p className="mt-1.5 max-w-md text-sm text-[#71717A]">
          Đăng nhập nhanh bằng tên và SĐT/Email để nhắn thương lượng cùng hàng xóm và chốt lịch hẹn.
        </p>
        <button
          type="button"
          onClick={openAuthDialog}
          className="mt-4 rounded-lg bg-[#E85D2A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#CF4B19]"
        >
          Đăng nhập ngay
        </button>
      </div>
    );
  }

  const deliveryCardBody = (
    <div className="space-y-4">
      <div className="flex items-center gap-3 border-b border-[#E7E5E4] pb-3.5">
        {activeListing ? (
          <img
            src={resolveListingImageUrl(activeListing) || "/brand/empty-order.png"}
            alt={activeListing.title}
            className="h-14 w-14 shrink-0 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] object-cover"
          />
        ) : (
          <img
            src="/brand/empty-order.png"
            alt=""
            className="h-14 w-14 shrink-0 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] object-contain p-1"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-medium uppercase tracking-wide text-[#71717A]">
            Thẻ chốt giao nhận
          </div>
          <h3 className="truncate text-sm font-semibold text-[#18181B]">{activeItemTitle}</h3>
          {agreedPrice > 0 ? (
            <p className="font-price text-base font-bold text-[#E85D2A]">
              Giá chốt: {formatVND(agreedPrice)}
            </p>
          ) : (
            <p className="text-xs font-medium text-[#18181B]">Thỏa thuận trực tiếp</p>
          )}
          {activeOrder ? (
            <Link
              href="/orders"
              className="inline-block text-xs font-semibold text-[#18181B] underline underline-offset-2 hover:text-[#E85D2A]"
            >
              Đơn {activeOrder.orderCode} →
            </Link>
          ) : null}
        </div>
        {activeListing ? (
          <img
            src="/brand/empty-order.png"
            alt=""
            width={48}
            height={42}
            className="hidden h-11 w-auto shrink-0 object-contain sm:block"
          />
        ) : null}
      </div>

      {/* 3 chế độ giao nhận */}
      <div className="space-y-2">
        <span className="block text-xs font-semibold text-[#18181B]">Hình thức giao nhận</span>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 lg:grid-cols-1">
          {(
            [
              ["pickup", "Tự lấy tại sảnh / đầu ngõ"],
              ["seller", "Tự giao quanh khu"],
              ["platform", "Giao qua hãng"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setDeliveryMethod(val)}
              className={`rounded-md px-3 py-2 text-left text-xs font-medium transition ${
                deliveryMethod === val
                  ? "bg-[#E85D2A] font-semibold text-white"
                  : "border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B] hover:bg-[#E7E5E4]/50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Khi chọn giao hàng -> hiện 3 chip Bên chịu phí ship */}
      {deliveryMethod === "seller" || deliveryMethod === "platform" ? (
        <div className="space-y-2 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-3">
          <span className="block text-xs font-semibold text-[#18181B]">Bên chịu phí ship</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ["buyer", "Người mua"],
                ["seller", "Người bán"],
                ["split", "Chia đôi"],
              ] as const
            ).map(([pVal, pLabel]) => (
              <button
                key={pVal}
                type="button"
                onClick={() => setShippingPayer(pVal)}
                className={`rounded-md px-2 py-1.5 text-center text-xs font-medium transition ${
                  shippingPayer === pVal
                    ? "bg-[#18181B] text-white"
                    : "border border-[#E7E5E4] bg-[#F6F4EF] text-[#18181B]"
                }`}
              >
                {pLabel}
              </button>
            ))}
          </div>
          <p className="text-[11px] leading-relaxed text-[#71717A]">
            Lưu thỏa thuận hiển thị trên đơn, tự thanh toán cước ngoài sàn (không trừ vào ví tiền hàng).
          </p>
        </div>
      ) : null}

      <div className="space-y-2.5">
        <div>
          <label htmlFor="chat-meetup-spot" className="mb-1 block text-[11px] font-medium text-[#71717A]">
            Điểm hẹn giao nhận
          </label>
          <input
            id="chat-meetup-spot"
            type="text"
            value={meetupSpot}
            onChange={(e) => setMeetupSpot(e.target.value)}
            placeholder="Nhập điểm hẹn giao nhận"
            className="w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-xs text-[#18181B] outline-none focus:border-[#18181B]"
          />
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label htmlFor="chat-meetup-time" className="text-[11px] font-medium text-[#71717A]">
              Nhập hoặc chọn giờ hẹn
            </label>
            {meetupTime ? (
              <button
                type="button"
                onClick={() => setMeetupTime("")}
                className="text-[11px] font-medium text-[#71717A] hover:text-[#18181B]"
              >
                Xóa giờ
              </button>
            ) : null}
          </div>
          <input
            ref={meetupTimeInputRef}
            id="chat-meetup-time"
            type="datetime-local"
            aria-label="Nhập hoặc chọn giờ hẹn"
            value={/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(meetupTime) ? meetupTime.slice(0, 16) : ""}
            onChange={(e) => setMeetupTime(e.target.value)}
            className="w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-xs text-[#18181B] outline-none focus:border-[#18181B]"
          />
          {meetupTime && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(meetupTime) ? (
            <p className="mt-1 text-[11px] text-[#71717A]">Giờ hẹn hiện tại: {meetupTime}</p>
          ) : null}
        </div>
      </div>

      <button
        type="button"
        disabled={savingDelivery}
        onClick={handleConfirmDeliveryCard}
        className="w-full rounded-lg bg-[#18181B] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
      >
        {savingDelivery ? "Đang lưu..." : "Xác nhận lịch hẹn"}
      </button>
    </div>
  );

  const hasThreadParam = threadParam !== null;

  return (
    <div className="grid min-h-[70dvh] grid-cols-1 overflow-hidden rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] lg:h-[calc(100dvh-10.5rem)] lg:grid-cols-12">
      {/* Cột trái (3 col): Danh sách hội thoại */}
      <aside
        className={`flex flex-col border-b border-[#E7E5E4] bg-[#F6F4EF] lg:col-span-3 lg:border-r lg:border-b-0 lg:overflow-y-auto ${
          hasThreadParam ? "hidden lg:flex" : "flex"
        }`}
      >
        <div className="flex items-center justify-between border-b border-[#E7E5E4] p-4">
          <h1 className="text-[16px] font-semibold text-[#18181B]">
            Tin nhắn ({threads.length})
          </h1>
        </div>

        {threads.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <img
              src="/brand/empty-chat.png"
              alt=""
              width={180}
              height={110}
              className="mb-3 h-24 w-auto object-contain"
            />
            <p className="text-xs leading-relaxed text-[#71717A]">
              Chưa có hội thoại nào. Hãy chọn một món đồ quanh khu rồi bấm &ldquo;Nhắn thương lượng&rdquo; nhé.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E7E5E4]">
            {threads.map((t) => {
              const isSelected =
                !isInvalidThread &&
                activeTarget?.kind === t.target.kind &&
                activeTarget?.id === t.target.id &&
                activeTarget?.peerId === t.target.peerId;
              const isUnread = unreadThreadKeys.has(t.key);
              return (
                <Link
                  key={t.key}
                  href={getChatThreadUrl(t.target)}
                  onClick={() => markThreadRead(t.key)}
                  className={`flex w-full items-start gap-3 p-3.5 text-left transition ${
                    isSelected ? "bg-[#FFFFFF]" : "hover:bg-[#FFFFFF]/60"
                  }`}
                >
                  {t.thumbUrl ? (
                    <img
                      src={t.thumbUrl}
                      alt=""
                      className="h-11 w-11 shrink-0 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] text-xs font-bold text-[#71717A]">
                      Si
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[13px] font-semibold text-[#18181B]">
                        {isUnread ? (
                          <span
                            aria-label="Có tin chưa đọc"
                            className="h-2 w-2 shrink-0 rounded-full bg-[#E85D2A]"
                          />
                        ) : null}
                        <span className="truncate">{t.peerName}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-[#71717A] tabular-nums">
                        {formatShortTimeVN(t.lastAt)}
                      </span>
                    </div>
                    <p className="truncate text-xs font-medium text-[#18181B]">
                      {t.itemTitle}
                      {t.price > 0 ? (
                        <span className="font-price font-bold">
                          {" · "}
                          {t.isWanted ? `≤ ${formatVND(t.price)}` : formatVND(t.price)}
                        </span>
                      ) : null}
                    </p>
                    <p
                      className={`truncate text-xs ${
                        isUnread ? "font-semibold text-[#18181B]" : "text-[#71717A]"
                      }`}
                    >
                      {t.lastMessage}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </aside>

      {/* Cột giữa (5 col): Khung chat & Offer */}
      <section
        className={`flex h-[calc(100dvh-8.5rem)] flex-col bg-[#FFFFFF] lg:col-span-5 lg:h-full lg:border-r lg:border-[#E7E5E4] ${
          !hasThreadParam ? "hidden lg:flex" : "flex"
        }`}
      >
        {isInvalidThread ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <img
              src="/brand/empty-chat.png"
              alt=""
              width={200}
              height={120}
              className="mb-3 h-28 w-auto object-contain"
            />
            <h2 className="text-base font-bold text-[#18181B]">Không tìm thấy hội thoại này</h2>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#71717A]">
              Hội thoại có thể không tồn tại, đã bị gỡ hoặc đường dẫn không hợp lệ.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              <Link
                href="/chat"
                className="rounded-lg bg-[#E85D2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#CF4B19]"
              >
                Danh sách tin nhắn
              </Link>
              <Link
                href="/"
                className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
              >
                Quay lại chợ
              </Link>
            </div>
          </div>
        ) : !activeTarget ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <img
              src="/brand/empty-chat.png"
              alt=""
              width={200}
              height={120}
              className="mb-3 h-28 w-auto object-contain"
            />
            <p className="text-sm text-[#71717A]">
              Chọn một cuộc trò chuyện bên trái để xem tin nhắn và chốt lịch hẹn.
            </p>
          </div>
        ) : (
          <>
            <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E7E5E4] px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <Link
                  href="/chat"
                  aria-label="Quay lại danh sách hội thoại"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E7E5E4] text-[#18181B] lg:hidden"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Link>
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold text-[#18181B]">
                    {activePeerName}
                    {activeDistrict ? ` · ${activeDistrict}` : ""}
                  </h2>
                  <p className="truncate text-xs text-[#71717A]">
                    {activeListing
                      ? `${activeListing.title} · ${formatVND(activeListing.price)}`
                      : activeWanted
                        ? `${activeWanted.title} · Ngân sách ≤ ${formatVND(activeWanted.budget)}`
                        : "Hội thoại"}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {activeListing ? (
                  <Link
                    href={`/items/${activeListing.id}`}
                    className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#F6F4EF]"
                  >
                    Xem món
                  </Link>
                ) : null}
                {isPeerVirtual ? (
                  <button
                    type="button"
                    onClick={handleVirtualReply}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-2.5 py-1.5 text-xs font-medium text-[#18181B]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#E85D2A]" />
                    Giả lập
                  </button>
                ) : null}
              </div>
            </header>

            {/* Mobile: Thẻ chốt giao nhận thu gọn ngay dưới header chat */}
            <div className="shrink-0 border-b border-[#E7E5E4] bg-[#F6F4EF] px-4 py-2.5 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileDeliveryExpanded((v) => !v)}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <div className="text-xs">
                  <span className="font-semibold text-[#18181B]">Thẻ chốt giao nhận</span>
                  {agreedPrice > 0 ? (
                    <span className="font-price ml-2 font-bold text-[#E85D2A]">
                      {formatVND(agreedPrice)}
                    </span>
                  ) : null}
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#18181B]">
                  {mobileDeliveryExpanded ? "Thu gọn" : "Chọn giao nhận"}
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${
                      mobileDeliveryExpanded ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </button>
              {mobileDeliveryExpanded ? (
                <div className="mt-3 border-t border-[#E7E5E4] pt-3">{deliveryCardBody}</div>
              ) : null}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {threadOffers.map((off) => {
                const isBuyer = off.buyerId === currentUser.id;
                const isSeller = off.sellerId === currentUser.id;
                const sellerIsVirtual =
                  sandboxMode && virtualPartners.some((v) => v.id === off.sellerId);

                return (
                  <div
                    key={off.id}
                    className="space-y-2 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-price text-sm font-bold text-[#18181B]">
                        Đề nghị {off.snapshots.length > 1 ? `mua gộp ${off.snapshots.length} món` : ""}:{" "}
                        {formatVND(off.amount)}
                      </span>
                      <span className="rounded-md bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium text-[#18181B] border border-[#E7E5E4]">
                        {off.status === "pending"
                          ? "Đang chờ chủ món"
                          : off.status === "countered"
                            ? `Chủ món đề xuất ${formatVND(off.counterAmount ?? off.amount)}`
                            : off.status === "accepted"
                              ? "Đã chốt thành đơn"
                              : off.status === "superseded"
                                ? "Món đã có người chốt trước"
                                : off.status === "insufficient_balance"
                                  ? "Đã tự hủy (chưa đủ số dư)"
                                  : off.status === "withdrawn"
                                    ? "Người mua đã rút"
                                    : off.status === "rejected"
                                      ? "Người bán từ chối"
                                      : off.status === "expired"
                                        ? "Hết hạn 24 giờ"
                                        : off.status}
                      </span>
                    </div>

                    <div className="text-[#71717A]">
                      Món: <span className="text-[#18181B]">{off.snapshots.map((s) => s.title).join(", ")}</span>
                    </div>

                    {isBuyer &&
                    off.needsTopup &&
                    off.fundingDeadlineAt &&
                    (off.status === "pending" || off.status === "countered") ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#FFEDE8] px-2.5 py-2 text-[#5D1800]">
                        <span>
                          Ví cần nạp đủ tiền trước{" "}
                          <strong>{formatDateTimeVN(off.fundingDeadlineAt)}</strong> để giữ đề nghị.
                        </span>
                        <Link
                          href="/wallet"
                          className="font-semibold text-[#E85D2A] underline underline-offset-2"
                        >
                          Nạp ví →
                        </Link>
                      </div>
                    ) : null}

                    {off.status === "accepted" && off.orderId ? (
                      <Link
                        href="/orders"
                        className="inline-block font-semibold text-[#E85D2A] hover:underline"
                      >
                        Xem đơn hàng đã chốt →
                      </Link>
                    ) : null}

                    {(off.status === "pending" || off.status === "countered") && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {isSeller && off.status === "pending" ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOfferAction(off.id, "accept")}
                              className="rounded-lg bg-[#E85D2A] px-3 py-1.5 font-semibold text-white hover:bg-[#CF4B19]"
                            >
                              Chấp nhận chốt đơn
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCounterOfferId(off.id);
                                setCounterPrice(String(off.amount));
                              }}
                              className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 font-semibold text-[#18181B]"
                            >
                              Đề nghị giá khác
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOfferAction(off.id, "reject")}
                              className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 font-medium text-[#71717A]"
                            >
                              Từ chối
                            </button>
                          </>
                        ) : null}

                        {isBuyer && off.status === "countered" ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOfferAction(off.id, "accept_counter")}
                              className="rounded-lg bg-[#E85D2A] px-3 py-1.5 font-semibold text-white hover:bg-[#CF4B19]"
                            >
                              Đồng ý giá mới ({formatVND(off.counterAmount ?? off.amount)})
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOfferAction(off.id, "decline_counter")}
                              className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 font-medium text-[#18181B]"
                            >
                              Giữ giá cũ
                            </button>
                          </>
                        ) : null}

                        {isBuyer ? (
                          <button
                            type="button"
                            onClick={() => {
                              setWithdrawOfferId(off.id);
                              setWithdrawReason("");
                            }}
                            className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 font-medium text-[#71717A]"
                          >
                            Rút đề nghị
                          </button>
                        ) : null}

                        {isBuyer && off.status === "pending" && sellerIsVirtual ? (
                          <button
                            type="button"
                            onClick={() => handleOfferAction(off.id, "virtual_accept")}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#18181B] px-3 py-1.5 font-semibold text-white"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            Giả lập đối tác ảo đồng ý
                          </button>
                        ) : null}
                      </div>
                    )}

                    {counterOfferId === off.id ? (
                      <div className="flex gap-2 pt-1">
                        <input
                          type="number"
                          value={counterPrice}
                          onChange={(e) => setCounterPrice(e.target.value)}
                          className="font-price w-40 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 py-1.5 font-bold outline-none focus:border-[#18181B]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleOfferAction(off.id, "counter", {
                              amount: Math.round(Number(counterPrice)),
                            })
                          }
                          className="rounded-lg bg-[#18181B] px-3 py-1.5 font-semibold text-white"
                        >
                          Gửi giá
                        </button>
                      </div>
                    ) : null}

                    {withdrawOfferId === off.id ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <input
                          type="text"
                          value={withdrawReason}
                          onChange={(e) => setWithdrawReason(e.target.value)}
                          placeholder="Nhập lý do rút đề nghị..."
                          className="min-w-44 flex-1 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 py-1.5"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleOfferAction(off.id, "withdraw", {
                              reason: withdrawReason,
                            })
                          }
                          className="rounded-lg bg-[#18181B] px-3 py-1.5 font-semibold text-white"
                        >
                          Xác nhận rút
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {threadMessages.map((msg) => {
                const mine = msg.senderId === currentUser.id;
                const scheduleCard = parseScheduleCard(msg.text);
                const msgMs = new Date(msg.createdAt).getTime();
                const isSeen = mine && latestPeerActivityMs >= msgMs;

                if (scheduleCard?.kind === "response") {
                  return (
                    <div key={msg.id} className="flex justify-center">
                      <div className="inline-flex items-center gap-1.5 rounded-md border border-[#E7E5E4] bg-[#F6F4EF] px-3 py-1.5 text-xs text-[#18181B]">
                        <Check
                          className={`h-3.5 w-3.5 ${
                            scheduleCard.decision === "accepted" ? "text-[#E85D2A]" : "text-[#71717A]"
                          }`}
                        />
                        <span>
                          {mine ? "Bạn" : activePeerName}{" "}
                          {scheduleCard.decision === "accepted"
                            ? "đã đồng ý lịch hẹn giao nhận"
                            : "đề nghị đổi lịch hẹn"}
                        </span>
                        <span className="text-[11px] text-[#71717A] tabular-nums">
                          · {formatShortTimeVN(msg.createdAt)}
                        </span>
                      </div>
                    </div>
                  );
                }

                if (scheduleCard?.kind === "proposal") {
                  const response = scheduleResponsesByProposalId.get(scheduleCard.proposalId);
                  const canRespond = !response && !mine;
                  const statusLabel = response
                    ? response.decision === "accepted"
                      ? "Đã đồng ý lịch hẹn"
                      : "Đề nghị đổi lịch"
                    : "Chờ xác nhận";

                  return (
                    <div key={msg.id} className="flex justify-center">
                      <div className="w-full max-w-md space-y-2.5 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-4 text-xs text-[#18181B]">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E5E4] pb-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#18181B]">
                            <CalendarClock className="h-4 w-4 text-[#E85D2A]" />
                            Lịch hẹn giao nhận
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              response?.decision === "accepted"
                                ? "bg-[#E85D2A] text-white"
                                : "border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B]"
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>

                        <div className="space-y-1 text-xs">
                          {scheduleCard.itemTitle ? (
                            <div className="font-medium text-[#18181B]">
                              Món: {scheduleCard.itemTitle}
                              {scheduleCard.agreedPrice && scheduleCard.agreedPrice > 0 ? (
                                <span className="font-price font-bold">
                                  {" · "}
                                  {formatVND(scheduleCard.agreedPrice)}
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                          <div>
                            Hình thức: <strong>{formatDeliveryMethodLabel(scheduleCard.method)}</strong>
                          </div>
                          {scheduleCard.method !== "pickup" ? (
                            <div>
                              Phí ship (ngoài sàn):{" "}
                              <strong>{formatShippingPayerLabel(scheduleCard.payer)}</strong>
                            </div>
                          ) : null}
                          {scheduleCard.meetupSpot ? (
                            <div>
                              Điểm hẹn: <strong>{scheduleCard.meetupSpot}</strong>
                            </div>
                          ) : null}
                          {scheduleCard.meetupTime ? (
                            <div>
                              Thời gian:{" "}
                              <strong>{formatMeetupDateTime(scheduleCard.meetupTime)}</strong>
                            </div>
                          ) : null}
                        </div>

                        {canRespond ? (
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              disabled={respondingProposalId === scheduleCard.proposalId}
                              onClick={() => handleScheduleDecision(scheduleCard, "accepted")}
                              className="rounded-lg bg-[#E85D2A] px-3.5 py-1.5 font-semibold text-white hover:bg-[#CF4B19] disabled:opacity-60"
                            >
                              Đồng ý
                            </button>
                            <button
                              type="button"
                              disabled={respondingProposalId === scheduleCard.proposalId}
                              onClick={() => handleScheduleDecision(scheduleCard, "reschedule")}
                              className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-1.5 font-semibold text-[#18181B] hover:bg-[#E7E5E4]/50 disabled:opacity-60"
                            >
                              Đổi lịch
                            </button>
                          </div>
                        ) : (
                          <div className="text-[11px] text-[#71717A] tabular-nums">
                            {mine
                              ? `${formatShortTimeVN(msg.createdAt)} · ${isSeen ? "Đã xem" : "Đã gửi"}`
                              : `${activePeerName} · ${formatShortTimeVN(msg.createdAt)}`}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${mine ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                        mine
                          ? "bg-[#E85D2A] text-white"
                          : "bg-[#F6F4EF] text-[#18181B]"
                      }`}
                    >
                      {msg.text ? <p className="whitespace-pre-wrap">{msg.text}</p> : null}
                      {msg.imageUrl ? (
                        <img
                          src={msg.imageUrl}
                          alt="Ảnh trong chat"
                          className="mt-2 max-h-56 rounded-lg object-contain"
                        />
                      ) : null}
                    </div>
                    <span className="mt-1 text-[11px] text-[#71717A] tabular-nums">
                      {mine
                        ? `${formatShortTimeVN(msg.createdAt)} · ${isSeen ? "Đã xem" : "Đã gửi"}`
                        : `${msg.senderName} · ${formatShortTimeVN(msg.createdAt)}`}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* 3 chip trả lời nhanh */}
            <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto border-t border-[#E7E5E4] bg-[#FFFFFF] px-3 pt-2 pb-1">
              {CHAT_QUICK_REPLIES.map((reply) => (
                <button
                  key={reply}
                  type="button"
                  onClick={() => {
                    setText(reply);
                    chatInputRef.current?.focus();
                  }}
                  className="shrink-0 rounded-md border border-[#E7E5E4] bg-[#F6F4EF] px-2.5 py-1 text-xs font-medium text-[#18181B] transition hover:border-[#18181B]"
                >
                  {reply}
                </button>
              ))}
            </div>

            {/* Thumbnail xem trước ảnh đính kèm (48x48px + nút X hủy) */}
            {chatFile && chatFilePreviewUrl ? (
              <div className="flex shrink-0 items-center gap-2.5 border-t border-[#E7E5E4] bg-[#F6F4EF] px-3 py-2">
                <div className="relative h-12 w-12 shrink-0">
                  <img
                    src={chatFilePreviewUrl}
                    alt="Xem trước ảnh đính kèm"
                    className="h-12 w-12 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] object-cover"
                  />
                  <button
                    type="button"
                    onClick={clearAttachedPhoto}
                    aria-label="Hủy ảnh đính kèm"
                    className="absolute -top-1.5 -right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#18181B] text-white hover:bg-[#E85D2A]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
                <span className="min-w-0 flex-1 truncate text-xs text-[#71717A]">
                  Ảnh đã chọn · Gõ thêm lời nhắn bên dưới hoặc bấm Gửi
                </span>
              </div>
            ) : null}

            <form
              onSubmit={handleSendMessage}
              className="flex shrink-0 items-center gap-2 bg-[#FFFFFF] px-3 pt-1.5 pb-3"
            >
              <label
                htmlFor="chat-photo"
                aria-label="Đính kèm ảnh"
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B] hover:bg-[#F6F4EF]"
              >
                <ImagePlus className="h-5 w-5" strokeWidth={1.75} />
                <input
                  id="chat-photo"
                  type="file"
                  accept="image/*"
                  onChange={handleAttachPhoto}
                  className="sr-only"
                />
              </label>

              <input
                ref={chatInputRef}
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Nhập tin nhắn hoặc hẹn giờ xem..."
                className="min-w-0 flex-1 rounded-lg border border-transparent bg-[#F6F4EF] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] outline-none focus:border-[#18181B] focus:bg-white"
              />

              <button
                type="submit"
                disabled={sending}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#E85D2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#CF4B19] disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                <span>Gửi</span>
              </button>
            </form>
          </>
        )}
      </section>

      {/* Cột phải (4 col): Thẻ chốt giao nhận ghim cố định trên Desktop */}
      <aside className="hidden bg-[#F6F4EF] p-5 lg:col-span-4 lg:flex lg:flex-col lg:overflow-y-auto">
        {activeTarget && !isInvalidThread ? (
          deliveryCardBody
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center text-center text-xs text-[#71717A]">
            <img
              src="/brand/empty-order.png"
              alt=""
              className="mb-3 h-24 w-auto object-contain"
            />
            Chọn hội thoại để thống nhất điểm hẹn và phương án giao nhận.
          </div>
        )}
      </aside>
    </div>
  );
}
