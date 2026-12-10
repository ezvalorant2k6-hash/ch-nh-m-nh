"use client";

import { useEffect, useMemo, useState } from "react";
import { ImagePlus, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { formatDateTimeVN, formatVND } from "@/lib/format";
import { compressImageFile } from "@/lib/image-compress";
import type {
  ChatMessage,
  Listing,
  Offer,
  Profile,
  WantedPost,
} from "@/types/secondhand";

export interface ActiveChatTarget {
  kind: "listing" | "wanted";
  id: string;
  peerId: string;
}

interface ChatOffersViewProps {
  currentUser: Profile | null;
  listings: Listing[];
  wantedPosts: WantedPost[];
  messages: ChatMessage[];
  offers: Offer[];
  virtualPartners: Profile[];
  selectedTarget: ActiveChatTarget | null;
  onSelectTarget: (target: ActiveChatTarget) => void;
  onRequireLogin: () => void;
  onRefresh: () => Promise<void>;
  onGoOrders: () => void;
}

export function ChatOffersView({
  currentUser,
  listings,
  wantedPosts,
  messages,
  offers,
  virtualPartners,
  selectedTarget,
  onSelectTarget,
  onRequireLogin,
  onRefresh,
  onGoOrders,
}: ChatOffersViewProps) {
  const [text, setText] = useState("");
  const [chatFile, setChatFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);

  const [counterOfferId, setCounterOfferId] = useState<string | null>(null);
  const [counterPrice, setCounterPrice] = useState("");
  const [withdrawOfferId, setWithdrawOfferId] = useState<string | null>(null);
  const [withdrawReason, setWithdrawReason] = useState("");

  // Tổng hợp danh sách hội thoại từ tin nhắn & đề nghị hiện có
  const threads = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        target: ActiveChatTarget;
        title: string;
        subtitle: string;
        lastAt: string;
      }
    >();

    for (const msg of messages) {
      if (msg.listingId) {
        const l = listings.find((x) => x.id === msg.listingId);
        const peer = msg.senderId === currentUser?.id ? msg.peerId : msg.senderId;
        const key = `listing:${msg.listingId}:${peer}`;
        map.set(key, {
          key,
          target: { kind: "listing", id: msg.listingId, peerId: peer },
          title: l?.title || "Món đồ cũ",
          subtitle: l ? `Giá ${formatVND(l.price)}` : "Hội thoại món",
          lastAt: msg.createdAt,
        });
      } else if (msg.wantedId) {
        const w = wantedPosts.find((x) => x.id === msg.wantedId);
        const peer = msg.senderId === currentUser?.id ? msg.peerId : msg.senderId;
        const key = `wanted:${msg.wantedId}:${peer}`;
        map.set(key, {
          key,
          target: { kind: "wanted", id: msg.wantedId, peerId: peer },
          title: w ? `Cần mua: ${w.title}` : "Tin cần mua",
          subtitle: w ? `Ngân sách ${formatVND(w.budget)}` : "Cần mua",
          lastAt: msg.createdAt,
        });
      }
    }

    for (const off of offers) {
      const peer = off.buyerId === currentUser?.id ? off.sellerId : off.buyerId;
      const key = `listing:${off.primaryListingId}:${peer}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          target: { kind: "listing", id: off.primaryListingId, peerId: peer },
          title: off.snapshots[0]?.title || "Đề nghị mua",
          subtitle: `Đề nghị ${formatVND(off.amount)}`,
          lastAt: off.updatedAt,
        });
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime()
    );
  }, [messages, offers, listings, wantedPosts, currentUser]);

  const activeTarget = selectedTarget ?? threads[0]?.target ?? null;

  useEffect(() => {
    if (!selectedTarget && threads[0]) {
      onSelectTarget(threads[0].target);
    }
  }, [selectedTarget, threads, onSelectTarget]);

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
        ? m.listingId === activeTarget.id
        : m.wantedId === activeTarget.id
    );
  }, [messages, activeTarget]);

  const threadOffers = useMemo(() => {
    if (!activeTarget || activeTarget.kind !== "listing") return [];
    return offers.filter((o) => o.listingIds.includes(activeTarget.id));
  }, [offers, activeTarget]);

  const isPeerVirtual = useMemo(() => {
    if (!activeTarget) return false;
    return virtualPartners.some((v) => v.id === activeTarget.peerId);
  }, [activeTarget, virtualPartners]);

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      onRequireLogin();
      return;
    }
    if (!activeTarget) return;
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
      setChatFile(null);
      await onRefresh();
    } catch {
      toast.error("Lỗi kết nối khi gửi tin.");
    } finally {
      setSending(false);
    }
  }

  async function handleVirtualReply() {
    if (!currentUser || !activeTarget || !isPeerVirtual) return;
    const form = new FormData();
    if (activeTarget.kind === "listing") form.set("listingId", activeTarget.id);
    else form.set("wantedId", activeTarget.id);
    form.set("peerId", currentUser.id);
    form.set("asVirtualSenderId", activeTarget.peerId);
    form.set(
      "text",
      "Mình xác nhận món vẫn còn và giữ nguyên tình trạng như mô tả. Bạn có thể gửi đề nghị giá hoặc chốt mua gộp nhé."
    );
    const res = await fetch("/api/messages", { method: "POST", body: form });
    if (res.ok) {
      toast.success("Đối tác ảo đã phản hồi trong khung chat.");
      await onRefresh();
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
        return;
      }
      toast.success(
        data.order
          ? "Đã chốt đề nghị và chuyển sang Đơn của tôi!"
          : "Đã cập nhật trạng thái đề nghị."
      );
      setCounterOfferId(null);
      setWithdrawOfferId(null);
      await onRefresh();
      if (data.order) {
        onGoOrders();
      }
    } catch {
      toast.error("Lỗi kết nối.");
    }
  }

  async function handleAttachPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    if (!raw) return;
    const compressed = await compressImageFile(raw, { maxDimension: 1000, quality: 0.8 });
    setChatFile(compressed);
    toast.info(`Đã nén ảnh chat WebP (${Math.round(compressed.size / 1024)} KB)`);
  }

  if (!currentUser) {
    return (
      <div className="rounded-3xl border border-[#E6DCCB] bg-white p-8 text-center">
        <h1 className="text-xl font-bold">Trao đổi & Đề nghị giá</h1>
        <p className="mt-2 text-sm text-[#5E5248]">
          Đăng nhập nhanh bằng tên và SĐT/Email để nhắn thương lượng và theo dõi các đề nghị mua.
        </p>
        <button
          type="button"
          onClick={onRequireLogin}
          className="mt-4 rounded-2xl bg-[#2E6F40] px-5 py-2.5 text-sm font-semibold text-white"
        >
          Đăng nhập ngay
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Cột danh sách hội thoại */}
      <aside className="rounded-3xl border border-[#E6DCCB] bg-white p-3 lg:col-span-4 lg:h-[calc(100dvh-11rem)] lg:overflow-y-auto">
        <h2 className="px-2 py-2 text-sm font-bold text-[#2C241E]">
          Hội thoại & Đề nghị ({threads.length})
        </h2>
        {threads.length === 0 ? (
          <p className="px-2 py-4 text-xs text-[#6E6257]">
            Chưa có hội thoại nào. Hãy chọn một món ở tab Khám phá rồi bấm &ldquo;Nhắn thương
            lượng&rdquo; hoặc gửi đề nghị giá.
          </p>
        ) : (
          <div className="space-y-1.5">
            {threads.map((t) => {
              const isSelected =
                activeTarget?.kind === t.target.kind &&
                activeTarget?.id === t.target.id &&
                activeTarget?.peerId === t.target.peerId;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => onSelectTarget(t.target)}
                  className={`w-full rounded-2xl border p-3 text-left transition ${
                    isSelected
                      ? "border-[#2E6F40] bg-[#E8F2EA]"
                      : "border-transparent bg-[#FAF6EF] hover:border-[#DFD4C2]"
                  }`}
                >
                  <div className="line-clamp-1 text-sm font-bold text-[#2C241E]">{t.title}</div>
                  <div className="mt-0.5 flex items-center justify-between text-xs text-[#5E5248]">
                    <span>{t.subtitle}</span>
                    <span>{formatDateTimeVN(t.lastAt)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </aside>

      {/* Khung chat cố định theo chiều cao màn hình (viewport-pinned) */}
      <section className="flex h-[72dvh] flex-col overflow-hidden rounded-3xl border border-[#E6DCCB] bg-white lg:col-span-8 lg:h-[calc(100dvh-11rem)]">
        {!activeTarget ? (
          <div className="flex flex-1 items-center justify-center p-6 text-sm text-[#6E6257]">
            Chọn một cuộc trò chuyện bên trái để xem tin nhắn và đề nghị giá.
          </div>
        ) : (
          <>
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE7DA] bg-[#FAF6EF] px-4 py-3">
              <div>
                <h1 className="text-sm font-bold text-[#2C241E]">
                  {activeListing?.title || activeWanted?.title || "Cuộc trò chuyện"}
                </h1>
                <p className="text-xs text-[#5E5248]">
                  {activeListing
                    ? `Giá niêm yết ${formatVND(activeListing.price)} · ${activeListing.district}`
                    : activeWanted
                      ? `Ngân sách ${formatVND(activeWanted.budget)} · ${activeWanted.district}`
                      : ""}
                </p>
              </div>
              {isPeerVirtual ? (
                <button
                  type="button"
                  onClick={handleVirtualReply}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#2E6F40] bg-white px-3 py-1.5 text-xs font-semibold text-[#2E6F40]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Giả lập đối tác ảo trả lời
                </button>
              ) : null}
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {/* Đề nghị giá thuộc luồng chat này */}
              {threadOffers.map((off) => {
                const isBuyer = off.buyerId === currentUser.id;
                const isSeller = off.sellerId === currentUser.id;
                const sellerIsVirtual = virtualPartners.some((v) => v.id === off.sellerId);
                return (
                  <div
                    key={off.id}
                    className="rounded-2xl border border-[#DCE8DC] bg-[#F5FAF5] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#2E6F40]">
                        Đề nghị {off.snapshots.length > 1 ? `mua gộp ${off.snapshots.length} món` : ""}:{" "}
                        {formatVND(off.amount)}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-[#4A4038]">
                        {off.status === "pending"
                          ? "Đang chờ chủ món"
                          : off.status === "countered"
                            ? `Chủ món đề xuất ${formatVND(off.counterAmount ?? off.amount)}`
                            : off.status === "accepted"
                              ? "Đã chốt thành đơn"
                              : off.status === "superseded"
                                ? "Đã có người khác chốt · Đã hoàn tiền"
                                : off.status === "withdrawn"
                                  ? "Đã rút · Đã hoàn tiền"
                                  : off.status === "rejected"
                                    ? "Từ chối · Đã hoàn tiền"
                                    : off.status}
                      </span>
                    </div>

                    <div className="mt-1 text-[#5E5248]">
                      Món: {off.snapshots.map((s) => s.title).join(", ")}
                    </div>

                    {(off.status === "pending" || off.status === "countered") && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {isSeller && off.status === "pending" ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOfferAction(off.id, "accept")}
                              className="rounded-xl bg-[#2E6F40] px-3 py-1.5 font-semibold text-white"
                            >
                              Chấp nhận chốt đơn
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCounterOfferId(off.id);
                                setCounterPrice(String(off.amount));
                              }}
                              className="rounded-xl border border-[#2E6F40] bg-white px-3 py-1.5 font-semibold text-[#2E6F40]"
                            >
                              Đề nghị giá khác
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOfferAction(off.id, "reject")}
                              className="rounded-xl border border-[#DFD4C2] bg-white px-3 py-1.5 font-semibold text-[#6E6257]"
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
                              className="rounded-xl bg-[#2E6F40] px-3 py-1.5 font-semibold text-white"
                            >
                              Đồng ý giá mới ({formatVND(off.counterAmount ?? off.amount)})
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOfferAction(off.id, "decline_counter")}
                              className="rounded-xl border border-[#DFD4C2] bg-white px-3 py-1.5 font-semibold text-[#5E5248]"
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
                            className="rounded-xl border border-[#DFD4C2] bg-white px-3 py-1.5 font-semibold text-[#6E6257]"
                          >
                            Rút đề nghị
                          </button>
                        ) : null}

                        {isBuyer && off.status === "pending" && sellerIsVirtual ? (
                          <button
                            type="button"
                            onClick={() => handleOfferAction(off.id, "virtual_accept")}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#B45309] bg-[#FFF7ED] px-3 py-1.5 font-semibold text-[#B45309]"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            Giả lập đối tác ảo đồng ý
                          </button>
                        ) : null}
                      </div>
                    )}

                    {counterOfferId === off.id ? (
                      <div className="mt-2.5 flex gap-2">
                        <input
                          type="number"
                          value={counterPrice}
                          onChange={(e) => setCounterPrice(e.target.value)}
                          className="w-40 rounded-lg border border-[#DFD4C2] bg-white px-2.5 py-1.5 tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleOfferAction(off.id, "counter", {
                              amount: Math.round(Number(counterPrice)),
                            })
                          }
                          className="rounded-lg bg-[#2E6F40] px-3 py-1.5 font-semibold text-white"
                        >
                          Gửi giá
                        </button>
                      </div>
                    ) : null}

                    {withdrawOfferId === off.id ? (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={withdrawReason}
                          onChange={(e) => setWithdrawReason(e.target.value)}
                          placeholder="Nhập lý do rút đề nghị..."
                          className="min-w-48 flex-1 rounded-lg border border-[#DFD4C2] bg-white px-2.5 py-1.5"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleOfferAction(off.id, "withdraw", {
                              reason: withdrawReason,
                            })
                          }
                          className="rounded-lg bg-[#B45309] px-3 py-1.5 font-semibold text-white"
                        >
                          Xác nhận rút & hoàn tiền
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {threadMessages.map((msg) => {
                const mine = msg.senderId === currentUser.id;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${mine ? "items-end" : "items-start"}`}
                  >
                    <span className="mb-1 text-[11px] text-[#6E6257]">
                      {msg.senderName} · {formatDateTimeVN(msg.createdAt)}
                    </span>
                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm ${
                        mine
                          ? "bg-[#2E6F40] text-white"
                          : "border border-[#E6DCCB] bg-[#FAF6EF] text-[#2C241E]"
                      }`}
                    >
                      {msg.text ? <p className="whitespace-pre-wrap">{msg.text}</p> : null}
                      {msg.imageUrl ? (
                        <img
                          src={msg.imageUrl}
                          alt="Ảnh trong chat"
                          className="mt-2 max-h-56 rounded-xl object-contain"
                        />
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleSendMessage}
              className="flex flex-wrap items-center gap-2 border-t border-[#EFE7DA] bg-[#FFFDF9] p-3"
            >
              <label
                htmlFor="chat-photo"
                aria-label="Đính kèm ảnh nén WebP"
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#DFD4C2] bg-white text-[#5E5248] hover:bg-[#FAF6EF]"
              >
                <ImagePlus className="h-5 w-5" />
                <input
                  id="chat-photo"
                  type="file"
                  accept="image/*"
                  onChange={handleAttachPhoto}
                  className="sr-only"
                />
              </label>

              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  chatFile
                    ? `Đã chọn ảnh (${chatFile.name}) · Nhập thêm lời nhắn...`
                    : "Nhắn hỏi tình trạng món hoặc hẹn giờ xem..."
                }
                className="min-w-0 flex-1 rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3.5 py-2 text-sm outline-none focus:border-[#2E6F40] focus:bg-white"
              />

              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2E6F40] px-4 py-2 text-sm font-semibold text-white hover:bg-[#245832] disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                Gửi
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
