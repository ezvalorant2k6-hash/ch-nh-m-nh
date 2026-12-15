"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, MessageCircle, Plus, SearchCheck, User } from "lucide-react";
import { useApp } from "@/components/AppContext";

export function MobileBottomNav() {
  const pathname = usePathname();
  const { pendingOrdersCount, unreadThreadKeys, openCreateListing } = useApp();

  const isBrowseActive = pathname === "/";
  const isWantedActive = pathname === "/wanted" || pathname.startsWith("/wanted/");
  const isChatActive = pathname === "/chat" || pathname.startsWith("/chat/");
  const isAccountActive =
    pathname.startsWith("/profile") ||
    pathname.startsWith("/wallet") ||
    pathname.startsWith("/orders");

  const unreadChatCount = unreadThreadKeys.size;

  return (
    <nav
      aria-label="Điều hướng di động"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center border-t border-[#E7E5E4] bg-[#FFFFFF] pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))] lg:hidden"
    >
      <Link
        href="/"
        aria-current={isBrowseActive ? "page" : undefined}
        className={`relative flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${
          isBrowseActive ? "font-semibold text-[#E85D2A]" : "text-[#71717A]"
        }`}
      >
        {isBrowseActive ? (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 h-0.5 w-8 rounded-full bg-[#E85D2A]"
          />
        ) : null}
        <Compass className="h-5 w-5 shrink-0" strokeWidth={1.75} />
        <span>Khám phá</span>
      </Link>

      <Link
        href="/wanted"
        aria-current={isWantedActive ? "page" : undefined}
        className={`relative flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${
          isWantedActive ? "font-semibold text-[#E85D2A]" : "text-[#71717A]"
        }`}
      >
        {isWantedActive ? (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 h-0.5 w-8 rounded-full bg-[#E85D2A]"
          />
        ) : null}
        <SearchCheck className="h-5 w-5 shrink-0" strokeWidth={1.75} />
        <span>Cần mua</span>
      </Link>

      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => openCreateListing()}
          className="inline-flex h-10 items-center justify-center gap-1 rounded-lg bg-[#E85D2A] px-3 text-xs font-semibold text-white transition hover:bg-[#CF4B19]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.25} />
          <span>Đăng</span>
        </button>
      </div>

      <Link
        href="/chat"
        aria-current={isChatActive ? "page" : undefined}
        className={`relative flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${
          isChatActive ? "font-semibold text-[#E85D2A]" : "text-[#71717A]"
        }`}
      >
        {isChatActive ? (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 h-0.5 w-8 rounded-full bg-[#E85D2A]"
          />
        ) : null}
        <MessageCircle className="h-5 w-5 shrink-0" strokeWidth={1.75} />
        <span>Tin nhắn</span>
        {unreadChatCount > 0 ? (
          <span className="absolute top-0.5 right-3 rounded-md bg-[#E85D2A] px-1 text-[9px] font-bold text-white tabular-nums">
            {unreadChatCount}
          </span>
        ) : null}
      </Link>

      <Link
        href="/profile"
        aria-current={isAccountActive ? "page" : undefined}
        className={`relative flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${
          isAccountActive ? "font-semibold text-[#E85D2A]" : "text-[#71717A]"
        }`}
      >
        {isAccountActive ? (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 h-0.5 w-8 rounded-full bg-[#E85D2A]"
          />
        ) : null}
        <User className="h-5 w-5 shrink-0" strokeWidth={1.75} />
        <span>Tài khoản</span>
        {pendingOrdersCount > 0 ? (
          <span className="absolute top-0.5 right-3 rounded-md bg-[#E85D2A] px-1 text-[9px] font-bold text-white tabular-nums">
            {pendingOrdersCount}
          </span>
        ) : null}
      </Link>
    </nav>
  );
}
