"use client";

import { Compass, MessageCircle, Plus, SearchCheck, User } from "lucide-react";
import type { AppNavRoute } from "@/components/AppHeader";

interface MobileBottomNavProps {
  activeRoute: AppNavRoute;
  pendingCount?: number;
  unreadChatCount?: number;
  onNavigate: (route: AppNavRoute) => void;
  onOpenCreateListing: () => void;
}

export function MobileBottomNav({
  activeRoute,
  pendingCount = 0,
  unreadChatCount = 0,
  onNavigate,
  onOpenCreateListing,
}: MobileBottomNavProps) {
  const isAccountActive =
    activeRoute === "account" || activeRoute === "wallet" || activeRoute === "orders";

  return (
    <nav
      aria-label="Điều hướng di động"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center border-t border-[#E7E5E4] bg-[#FFFFFF] pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))] lg:hidden"
    >
      <button
        type="button"
        onClick={() => onNavigate("browse")}
        className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${
          activeRoute === "browse" ? "font-semibold text-[#E85D2A]" : "text-[#71717A]"
        }`}
      >
        <Compass className="h-5 w-5 shrink-0" strokeWidth={1.75} />
        <span>Khám phá</span>
      </button>

      <button
        type="button"
        onClick={() => onNavigate("wanted")}
        className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${
          activeRoute === "wanted" ? "font-semibold text-[#E85D2A]" : "text-[#71717A]"
        }`}
      >
        <SearchCheck className="h-5 w-5 shrink-0" strokeWidth={1.75} />
        <span>Cần mua</span>
      </button>

      <div className="flex justify-center">
        <button
          type="button"
          onClick={onOpenCreateListing}
          className="inline-flex h-10 items-center justify-center gap-1 rounded-lg bg-[#E85D2A] px-3 text-xs font-semibold text-white transition hover:bg-[#CF4B19]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.25} />
          <span>Đăng</span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => onNavigate("chat")}
        className={`relative flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${
          activeRoute === "chat" ? "font-semibold text-[#E85D2A]" : "text-[#71717A]"
        }`}
      >
        <MessageCircle className="h-5 w-5 shrink-0" strokeWidth={1.75} />
        <span>Tin nhắn</span>
        {unreadChatCount > 0 ? (
          <span className="absolute top-0.5 right-3 rounded-md bg-[#E85D2A] px-1 text-[9px] font-bold text-white tabular-nums">
            {unreadChatCount}
          </span>
        ) : null}
      </button>

      <button
        type="button"
        onClick={() => onNavigate("account")}
        className={`relative flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${
          isAccountActive ? "font-semibold text-[#E85D2A]" : "text-[#71717A]"
        }`}
      >
        <User className="h-5 w-5 shrink-0" strokeWidth={1.75} />
        <span>Tài khoản</span>
        {pendingCount > 0 ? (
          <span className="absolute top-0.5 right-3 rounded-md bg-[#E85D2A] px-1 text-[9px] font-bold text-white tabular-nums">
            {pendingCount}
          </span>
        ) : null}
      </button>
    </nav>
  );
}
