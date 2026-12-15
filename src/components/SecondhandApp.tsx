"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import { AppHeader, type AppNavRoute } from "@/components/AppHeader";
import { AuthDialog } from "@/components/AuthDialog";
import { BrowseView } from "@/components/BrowseView";
import { ChatOffersView, type ActiveChatTarget } from "@/components/ChatOffersView";
import { ListingFormDialog } from "@/components/ListingFormDialog";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { NativeDialog } from "@/components/NativeDialog";
import { OrdersView } from "@/components/OrdersView";
import { ProfileListsView, type AccountSubSection } from "@/components/ProfileListsView";
import { WalletView } from "@/components/WalletView";
import { WantedView } from "@/components/WantedView";
import type { BootstrapPayload, District, Listing, WantedPost } from "@/types/secondhand";

const VALID_TABS = new Set<AppNavRoute>([
  "browse",
  "wanted",
  "chat",
  "orders",
  "wallet",
  "account",
]);

export function SecondhandApp({ initialData }: { initialData: BootstrapPayload }) {
  const [data, setData] = useState<BootstrapPayload>(initialData);
  const [route, setRoute] = useState<AppNavRoute>("browse");
  const [accountSection, setAccountSection] = useState<AccountSubSection>("profile");

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDistrict, setSelectedDistrict] = useState<District | "ALL">("ALL");

  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [editingListing, setEditingListing] = useState<Listing | null>(null);
  const [activeChatTarget, setActiveChatTarget] = useState<ActiveChatTarget | null>(null);

  const [feedbackDialogOpen, setFeedbackDialogOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const [chatReadMap, setChatReadMap] = useState<Record<string, number>>({});

  // Đồng bộ URL query khi điều hướng từ trang chi tiết /items/[id] về /
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab") as AppNavRoute | null;
    if (tabParam && VALID_TABS.has(tabParam)) {
      setRoute(tabParam);
    }
    const sectionParam = params.get("section") as AccountSubSection | null;
    if (
      sectionParam &&
      ["profile", "my-listings", "saved", "history"].includes(sectionParam)
    ) {
      setAccountSection(sectionParam);
    }
    const kindParam = params.get("kind");
    const idParam = params.get("id");
    const peerParam = params.get("peerId");
    if ((kindParam === "listing" || kindParam === "wanted") && idParam && peerParam) {
      setActiveChatTarget({ kind: kindParam, id: idParam, peerId: peerParam });
      setRoute("chat");
    }
    const qParam = params.get("q");
    if (qParam) setSearchQuery(qParam);
    const distParam = params.get("district") as District | null;
    if (distParam) setSelectedDistrict(distParam);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const res = await fetch("/api/bootstrap", { cache: "no-store" });
      if (!res.ok) return;
      const next = (await res.json()) as BootstrapPayload;
      setData(next);
    } catch {
      // Giữ trạng thái hiện tại nếu mạng chập chờn
    }
  }, []);

  async function handleToggleSave(listingId: string) {
    if (!data.currentUser) {
      setAuthDialogOpen(true);
      return;
    }
    const res = await fetch(`/api/listings/${listingId}/save`, { method: "POST" });
    if (!res.ok) {
      toast.error("Không lưu được món.");
      return;
    }
    const json = (await res.json()) as { saved: boolean };
    toast.success(json.saved ? "Đã thêm vào danh sách Đã lưu." : "Đã bỏ khỏi danh sách lưu.");
    await refreshData();
  }

  function handleOpenCreateListing() {
    if (!data.currentUser) {
      setAuthDialogOpen(true);
      return;
    }
    setEditingListing(null);
    setFormDialogOpen(true);
  }

  function handleStartChatWanted(post: WantedPost) {
    setActiveChatTarget({
      kind: "wanted",
      id: post.id,
      peerId: post.posterId,
    });
    setRoute("chat");
  }

  async function handleLogout() {
    await fetch("/api/auth/session", { method: "DELETE" });
    setActiveChatTarget(null);
    if (window.location.search) {
      window.history.replaceState(null, "", "/");
    }
    toast.info("Đã đăng xuất khỏi phiên hiện tại.");
    await refreshData();
  }

  function handleHeaderSearchChange(value: string) {
    setSearchQuery(value);
    if (route !== "browse") {
      setRoute("browse");
      window.history.replaceState(null, "", "/");
    }
  }

  function handleHeaderDistrictChange(value: District | "ALL") {
    setSelectedDistrict(value);
    if (route !== "browse") {
      setRoute("browse");
      window.history.replaceState(null, "", "/");
    }
  }

  function handleNavigate(nextRoute: AppNavRoute, accountSub?: AccountSubSection) {
    setRoute(nextRoute);
    if (accountSub) setAccountSection(accountSub);
    if (nextRoute === "browse") {
      window.history.replaceState(null, "", "/");
      return;
    }
    const params = new URLSearchParams({ tab: nextRoute });
    if (nextRoute === "account" && (accountSub || accountSection)) {
      params.set("section", accountSub ?? accountSection);
    }
    window.history.replaceState(null, "", `/?${params.toString()}`);
  }

  function handleQuickFeedbackClick() {
    if (data.feedbackFormUrl) {
      const sep = data.feedbackFormUrl.includes("?") ? "&" : "?";
      const screenLabel = encodeURIComponent(route);
      const userLabel = encodeURIComponent(data.currentUser?.id ?? "guest");
      window.open(
        `${data.feedbackFormUrl}${sep}screen=${screenLabel}&user=${userLabel}`,
        "_blank",
        "noopener,noreferrer"
      );
      return;
    }
    setFeedbackDialogOpen(true);
  }

  async function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    const clean = feedbackText.trim();
    if (clean.length < 5) {
      toast.error("Vui lòng nhập nội dung góp ý ít nhất 5 ký tự.");
      return;
    }
    setSendingFeedback(true);
    try {
      if (data.currentUser) {
        const res = await fetch("/api/reports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: "user",
            targetId: `feedback-${route}`,
            reason: `[Góp ý màn ${route}] ${clean}`,
          }),
        });
        if (!res.ok) {
          toast.error("Không gửi được góp ý lúc này.");
          return;
        }
      }
      toast.success("Cảm ơn bạn đã góp ý cho Sạp đồ Si!");
      setFeedbackText("");
      setFeedbackDialogOpen(false);
    } catch {
      toast.error("Lỗi kết nối khi gửi góp ý.");
    } finally {
      setSendingFeedback(false);
    }
  }

  const pendingOrdersCount = data.orders.filter(
    (o) => !["completed", "cancelled", "refunded"].includes(o.status)
  ).length;

  const currentUserId = data.currentUser?.id ?? null;

  useEffect(() => {
    if (currentUserId && activeChatTarget?.peerId === currentUserId) {
      setActiveChatTarget(null);
    }
  }, [currentUserId, activeChatTarget]);

  useEffect(() => {
    if (!currentUserId) {
      setChatReadMap({});
      return;
    }
    try {
      const raw = window.localStorage.getItem(`sap_do_si_chat_reads_${currentUserId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, number>;
        if (parsed && typeof parsed === "object") {
          setChatReadMap(parsed);
          return;
        }
      }
      setChatReadMap({});
    } catch {
      setChatReadMap({});
    }
  }, [currentUserId]);

  const handleMarkThreadRead = useCallback(
    (threadKey: string) => {
      if (!currentUserId) return;
      const now = Date.now();
      setChatReadMap((prev) => {
        if ((prev[threadKey] ?? 0) >= now - 1000) return prev;
        const next = { ...prev, [threadKey]: now };
        try {
          window.localStorage.setItem(
            `sap_do_si_chat_reads_${currentUserId}`,
            JSON.stringify(next)
          );
        } catch {
          // Bỏ qua lỗi quota localStorage
        }
        return next;
      });
    },
    [currentUserId]
  );

  const unreadThreadKeys = useMemo(() => {
    const keys = new Set<string>();
    if (!currentUserId) return keys;

    for (const m of data.messages) {
      if (m.senderId === currentUserId) continue;
      const key = m.listingId
        ? `listing:${m.listingId}:${m.senderId}`
        : m.wantedId
          ? `wanted:${m.wantedId}:${m.senderId}`
          : null;
      if (!key) continue;
      const ts = new Date(m.createdAt).getTime();
      if (ts > (chatReadMap[key] ?? 0)) {
        keys.add(key);
      }
    }

    for (const o of data.offers) {
      const needsMyAction =
        (o.status === "pending" && o.sellerId === currentUserId) ||
        (o.status === "countered" && o.buyerId === currentUserId);
      if (!needsMyAction) continue;
      const peer = o.buyerId === currentUserId ? o.sellerId : o.buyerId;
      const key = `listing:${o.primaryListingId}:${peer}`;
      const ts = new Date(o.updatedAt).getTime();
      if (ts > (chatReadMap[key] ?? 0)) {
        keys.add(key);
      }
    }

    return keys;
  }, [currentUserId, data.messages, data.offers, chatReadMap]);

  return (
    <div className="flex min-h-dvh flex-col bg-[#FFFFFF] pb-20 lg:pb-0">
      <AppHeader
        shopName={data.settings.shopName}
        activeRoute={route}
        currentUser={data.currentUser}
        wallet={data.wallet}
        isAdmin={data.isAdmin}
        searchQuery={searchQuery}
        selectedDistrict={selectedDistrict}
        pendingOrdersCount={pendingOrdersCount}
        unreadChatCount={unreadThreadKeys.size}
        onSearchChange={handleHeaderSearchChange}
        onDistrictChange={handleHeaderDistrictChange}
        onNavigate={handleNavigate}
        onOpenCreateListing={handleOpenCreateListing}
        onOpenAuth={() => setAuthDialogOpen(true)}
        onLogout={handleLogout}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 md:px-6">
        {route === "browse" ? (
          <BrowseView
            listings={data.listings}
            savedIds={data.savedListingIds}
            currentUser={data.currentUser}
            query={searchQuery}
            selectedDistrict={selectedDistrict}
            onQueryChange={setSearchQuery}
            onDistrictChange={setSelectedDistrict}
            onToggleSave={handleToggleSave}
            onGoWanted={() => setRoute("wanted")}
            onOpenCreateListing={handleOpenCreateListing}
          />
        ) : null}

        {route === "wanted" ? (
          <WantedView
            posts={data.wantedPosts}
            currentUser={data.currentUser}
            onRequireLogin={() => setAuthDialogOpen(true)}
            onRefresh={refreshData}
            onStartChatWanted={handleStartChatWanted}
          />
        ) : null}

        {route === "chat" ? (
          <ChatOffersView
            currentUser={data.currentUser}
            listings={data.listings}
            wantedPosts={data.wantedPosts}
            messages={data.messages}
            offers={data.offers}
            orders={data.orders}
            virtualPartners={data.virtualPartners}
            sandboxMode={data.sandboxMode}
            peerNames={data.peerNames}
            selectedTarget={activeChatTarget}
            unreadThreadKeys={unreadThreadKeys}
            onSelectTarget={setActiveChatTarget}
            onMarkThreadRead={handleMarkThreadRead}
            onRequireLogin={() => setAuthDialogOpen(true)}
            onRefresh={refreshData}
            onGoOrders={() => setRoute("orders")}
            onGoWallet={() => setRoute("wallet")}
          />
        ) : null}

        {route === "orders" ? (
          <OrdersView
            currentUser={data.currentUser}
            orders={data.orders}
            reviews={data.reviews}
            sandboxMode={data.sandboxMode}
            onRequireLogin={() => setAuthDialogOpen(true)}
            onRefresh={refreshData}
            onGoBrowse={() => handleNavigate("browse")}
          />
        ) : null}

        {route === "wallet" ? (
          <WalletView
            currentUser={data.currentUser}
            wallet={data.wallet}
            settings={data.settings}
            topups={data.topups}
            ledger={data.ledger}
            sandboxMode={data.sandboxMode}
            onRequireLogin={() => setAuthDialogOpen(true)}
            onRefresh={refreshData}
          />
        ) : null}

        {route === "account" ? (
          <ProfileListsView
            section={accountSection}
            data={data}
            onRequireLogin={() => setAuthDialogOpen(true)}
            onRefresh={refreshData}
            onEditListing={(l) => {
              setEditingListing(l);
              setFormDialogOpen(true);
            }}
            onToggleSave={handleToggleSave}
            onSwitchSection={setAccountSection}
            onGoBrowse={() => handleNavigate("browse")}
            onGoWallet={() => setRoute("wallet")}
            onGoOrders={() => setRoute("orders")}
          />
        ) : null}
      </main>

      {/* Chân trang gọn + Góp ý nhanh */}
      <footer className="mx-auto mt-6 flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 border-t border-[#E7E5E4] px-4 py-4 text-xs text-[#71717A] md:px-6">
        <span>Sạp đồ Si · Đồ cũ quanh 6 quận Hà Nội</span>
        <button
          type="button"
          onClick={handleQuickFeedbackClick}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 font-medium text-[#18181B] transition hover:bg-[#F6F4EF]"
        >
          <Flag className="h-3.5 w-3.5 text-[#E85D2A]" />
          Góp ý nhanh
        </button>
      </footer>

      <MobileBottomNav
        activeRoute={route}
        pendingCount={pendingOrdersCount}
        unreadChatCount={unreadThreadKeys.size}
        onNavigate={(next) => handleNavigate(next)}
        onOpenCreateListing={handleOpenCreateListing}
      />

      <AuthDialog
        open={authDialogOpen}
        onClose={() => setAuthDialogOpen(false)}
        onSuccess={refreshData}
      />

      <ListingFormDialog
        open={formDialogOpen}
        initialListing={editingListing}
        defaultDistrict={data.currentUser?.district}
        onClose={() => setFormDialogOpen(false)}
        onSaved={refreshData}
      />

      <NativeDialog
        open={feedbackDialogOpen}
        onClose={() => setFeedbackDialogOpen(false)}
        titleId="feedback-quick-title"
        title="Góp ý nhanh cho Sạp đồ Si"
        subtitle="Chia sẻ điều bạn thấy chưa tiện hoặc lỗi vừa gặp."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmitFeedback} className="space-y-4">
          <div>
            <label htmlFor="quick-fb" className="mb-1.5 block text-xs font-semibold text-[#18181B]">
              Nội dung góp ý (màn hình hiện tại: {route})
            </label>
            <textarea
              id="quick-fb"
              required
              minLength={5}
              rows={4}
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder="Ví dụ: Nút gửi đề nghị khó bấm trên điện thoại, mình muốn thêm mục..."
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFeedbackDialogOpen(false)}
              className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#18181B]"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={sendingFeedback}
              className="rounded-lg bg-[#E85D2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#CF4B19] disabled:opacity-60"
            >
              {sendingFeedback ? "Đang gửi..." : "Gửi góp ý"}
            </button>
          </div>
        </form>
      </NativeDialog>
    </div>
  );
}
