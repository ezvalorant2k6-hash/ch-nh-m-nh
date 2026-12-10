"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Bookmark,
  ChevronDown,
  ClipboardList,
  Compass,
  History,
  LogOut,
  MessageCircle,
  Package,
  Plus,
  SearchCheck,
  Shield,
  Sparkles,
  Store,
  User,
  Wallet as WalletIcon,
} from "lucide-react";
import { toast } from "sonner";
import { formatVND } from "@/lib/format";
import { AuthDialog } from "@/components/AuthDialog";
import { BrowseView } from "@/components/BrowseView";
import { ChatOffersView, type ActiveChatTarget } from "@/components/ChatOffersView";
import { FairView } from "@/components/FairView";
import { ListingDetailDialog } from "@/components/ListingDetailDialog";
import { ListingFormDialog } from "@/components/ListingFormDialog";
import { OrdersView } from "@/components/OrdersView";
import { ProfileListsView, type AccountSubSection } from "@/components/ProfileListsView";
import { ServicesView } from "@/components/ServicesView";
import { WalletView } from "@/components/WalletView";
import { WantedView } from "@/components/WantedView";
import type { BootstrapPayload, Listing, WantedPost } from "@/types/secondhand";

type MainRoute =
  | "browse"
  | "wanted"
  | "chat"
  | "orders"
  | "fair"
  | "wallet"
  | "services"
  | "account";

export function SecondhandApp({ initialData }: { initialData: BootstrapPayload }) {
  const [data, setData] = useState<BootstrapPayload>(initialData);
  const [route, setRoute] = useState<MainRoute>("browse");
  const [accountSection, setAccountSection] = useState<AccountSubSection>("profile");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [editingListing, setEditingListing] = useState<Listing | null>(null);
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);
  const [activeChatTarget, setActiveChatTarget] = useState<ActiveChatTarget | null>(null);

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

  useEffect(() => {
    if (!selectedListing) return;
    const latest = data.listings.find((l) => l.id === selectedListing.id) ?? null;
    if (latest) setSelectedListing(latest);
  }, [data.listings, selectedListing]);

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

  function handleStartChatListing(listing: Listing) {
    setActiveChatTarget({
      kind: "listing",
      id: listing.id,
      peerId: listing.sellerId,
    });
    setRoute("chat");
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
    setAccountMenuOpen(false);
    toast.info("Đã đăng xuất khỏi phiên hiện tại.");
    await refreshData();
  }

  const pendingOrdersCount = data.orders.filter(
    (o) => !["completed", "cancelled", "refunded"].includes(o.status)
  ).length;

  const coreNavItems: Array<{
    key: MainRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { key: "browse", label: "Khám phá", icon: Compass },
    { key: "wanted", label: "Cần mua", icon: SearchCheck },
    { key: "chat", label: "Trao đổi", icon: MessageCircle },
    {
      key: "orders",
      label: "Đơn của tôi",
      icon: ClipboardList,
      badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
    },
    { key: "fair", label: "Tối nay lên kệ", icon: Sparkles },
  ];

  return (
    <div className="min-h-dvh pb-20 lg:pb-10">
      {/* Thanh điều hướng trên cùng: gọn 5 mục cốt lõi + popover tài khoản */}
      <header className="sticky top-0 z-30 border-b border-[#E6DCCB] bg-[#FFFDF9]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            onClick={() => setRoute("browse")}
            className="flex shrink-0 items-center gap-2.5 text-left"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#2E6F40] text-white shadow-xs">
              <Store className="h-5 w-5" />
            </span>
            <div>
              <div className="whitespace-nowrap text-base font-bold leading-tight text-[#2C241E]">
                {data.settings.shopName}
              </div>
              <div className="whitespace-nowrap text-[11px] font-medium text-[#6E6257]">
                Sàn 2nd hand Hà Nội ·{" "}
                {data.storageMode === "supabase" ? "Supabase" : "Chế độ thử cục bộ"}
              </div>
            </div>
          </button>

          {/* 5 mục điều hướng chính trên desktop */}
          <nav aria-label="Điều hướng chính" className="hidden items-center gap-1 lg:flex">
            {coreNavItems.map((item) => {
              const Icon = item.icon;
              const active = route === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setRoute(item.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-2xl px-3 py-2 text-sm font-semibold transition ${
                    active
                      ? "bg-[#E8F2EA] text-[#2E6F40]"
                      : "text-[#5E5248] hover:bg-[#FAF6EF]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className="rounded-full bg-[#B45309] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Cụm thao tác phải: nút đăng món + popover tài khoản */}
          <div className="relative flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleOpenCreateListing}
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-2xl bg-[#2E6F40] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#245832] sm:inline-flex"
            >
              <Plus className="h-4 w-4" />
              Đăng món
            </button>

            {data.currentUser ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((o) => !o)}
                  aria-expanded={accountMenuOpen}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[#DFD4C2] bg-white px-3 py-2 text-xs font-semibold text-[#2C241E] hover:bg-[#FAF6EF]"
                >
                  <User className="h-4 w-4 text-[#2E6F40]" />
                  <span className="max-w-28 truncate">{data.currentUser.displayName}</span>
                  <span className="hidden rounded-full bg-[#FAF6EF] px-2 py-0.5 text-[11px] font-bold text-[#B45309] tabular-nums sm:inline">
                    {formatVND(data.wallet?.available ?? 0)}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#6E6257]" />
                </button>

                {accountMenuOpen ? (
                  <div className="absolute right-0 mt-2 w-60 rounded-3xl border border-[#E6DCCB] bg-white p-2 shadow-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setRoute("wallet");
                        setAccountMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-left text-xs font-semibold hover:bg-[#FAF6EF]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <WalletIcon className="h-4 w-4 text-[#2E6F40]" /> Ví & Nạp bill
                      </span>
                      <span className="font-bold text-[#B45309] tabular-nums">
                        {formatVND(data.wallet?.available ?? 0)}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAccountSection("profile");
                        setRoute("account");
                        setAccountMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-2xl px-3 py-2.5 text-left text-xs font-semibold hover:bg-[#FAF6EF]"
                    >
                      <User className="h-4 w-4 text-[#5E5248]" /> Hồ sơ cá nhân
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAccountSection("my-listings");
                        setRoute("account");
                        setAccountMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-2xl px-3 py-2.5 text-left text-xs font-semibold hover:bg-[#FAF6EF]"
                    >
                      <Store className="h-4 w-4 text-[#5E5248]" /> Món đã đăng
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAccountSection("saved");
                        setRoute("account");
                        setAccountMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-2xl px-3 py-2.5 text-left text-xs font-semibold hover:bg-[#FAF6EF]"
                    >
                      <Bookmark className="h-4 w-4 text-[#5E5248]" /> Đã lưu
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAccountSection("history");
                        setRoute("account");
                        setAccountMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-2xl px-3 py-2.5 text-left text-xs font-semibold hover:bg-[#FAF6EF]"
                    >
                      <History className="h-4 w-4 text-[#5E5248]" /> Lịch sử mua / bán
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRoute("services");
                        setAccountMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-2xl px-3 py-2.5 text-left text-xs font-semibold hover:bg-[#FAF6EF]"
                    >
                      <Package className="h-4 w-4 text-[#2E6F40]" /> Gửi hộ & kho
                    </button>

                    <Link
                      href="/admin"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex w-full items-center gap-2 rounded-2xl px-3 py-2.5 text-left text-xs font-semibold text-[#2E6F40] hover:bg-[#E8F2EA]"
                    >
                      <Shield className="h-4 w-4" /> Quản trị duyệt bill (/admin)
                    </Link>

                    <div className="my-1 border-t border-[#EFE7DA]" />

                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
                    >
                      <LogOut className="h-4 w-4" /> Đăng xuất / Đổi người
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAuthDialogOpen(true)}
                  className="rounded-2xl border border-[#2E6F40] bg-white px-3.5 py-2 text-xs font-semibold text-[#2E6F40] hover:bg-[#E8F2EA]"
                >
                  Đăng nhập
                </button>
                <Link
                  href="/admin"
                  className="hidden rounded-2xl border border-[#DFD4C2] bg-white px-3 py-2 text-xs font-semibold text-[#5E5248] hover:bg-[#FAF6EF] sm:inline-flex"
                >
                  /admin
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Nội dung chính */}
      <main className="mx-auto max-w-6xl px-4 py-5">
        {route === "browse" ? (
          <BrowseView
            listings={data.listings}
            savedIds={data.savedListingIds}
            currentUser={data.currentUser}
            onOpenListing={(l) => setSelectedListing(l)}
            onOpenCreateListing={handleOpenCreateListing}
            onToggleSave={handleToggleSave}
            onGoWanted={() => setRoute("wanted")}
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
            virtualPartners={data.virtualPartners}
            selectedTarget={activeChatTarget}
            onSelectTarget={setActiveChatTarget}
            onRequireLogin={() => setAuthDialogOpen(true)}
            onRefresh={refreshData}
            onGoOrders={() => setRoute("orders")}
          />
        ) : null}

        {route === "orders" ? (
          <OrdersView
            currentUser={data.currentUser}
            orders={data.orders}
            reviews={data.reviews}
            onRequireLogin={() => setAuthDialogOpen(true)}
            onRefresh={refreshData}
          />
        ) : null}

        {route === "fair" ? (
          <FairView
            currentUser={data.currentUser}
            listings={data.listings}
            onRequireLogin={() => setAuthDialogOpen(true)}
            onRefresh={refreshData}
            onOpenCreateListing={handleOpenCreateListing}
          />
        ) : null}

        {route === "wallet" ? (
          <WalletView
            currentUser={data.currentUser}
            wallet={data.wallet}
            settings={data.settings}
            topups={data.topups}
            ledger={data.ledger}
            onRequireLogin={() => setAuthDialogOpen(true)}
            onRefresh={refreshData}
          />
        ) : null}

        {route === "services" ? (
          <ServicesView
            currentUser={data.currentUser}
            orders={data.orders}
            serviceRequests={data.serviceRequests}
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
            onOpenListing={(l) => setSelectedListing(l)}
            onToggleSave={handleToggleSave}
            onSwitchSection={setAccountSection}
          />
        ) : null}
      </main>

      {/* Thanh điều hướng dưới cùng trên mobile (.mobile-nav, 5 mục kèm icon SVG) */}
      <nav
        aria-label="Điều hướng di động"
        className="mobile-nav fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[#E6DCCB] bg-[#FFFDF9]/95 py-1.5 backdrop-blur-xs lg:hidden"
      >
        {coreNavItems.map((item) => {
          const Icon = item.icon;
          const active = route === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setRoute(item.key)}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold ${
                active ? "text-[#2E6F40]" : "text-[#6E6257]"
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="max-w-full px-1 text-center leading-tight">{item.label}</span>
              {item.badge ? (
                <span className="absolute top-0.5 right-3 rounded-full bg-[#B45309] px-1 text-[9px] font-bold text-white tabular-nums">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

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

      <ListingDetailDialog
        listing={selectedListing}
        allListings={data.listings}
        currentUser={data.currentUser}
        savedIds={data.savedListingIds}
        reviews={data.reviews}
        onClose={() => setSelectedListing(null)}
        onRequireLogin={() => setAuthDialogOpen(true)}
        onToggleSave={handleToggleSave}
        onStartChat={handleStartChatListing}
        onOfferCreated={refreshData}
      />
    </div>
  );
}
