"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bookmark,
  Check,
  ChevronDown,
  ClipboardList,
  History,
  LogOut,
  MapPin,
  Plus,
  Search,
  Shield,
  Store,
  User,
  Wallet as WalletIcon,
  X,
} from "lucide-react";
import { useApp } from "@/components/AppContext";
import { buildBrowseUrl, parseBrowseFilters } from "@/lib/browse-filters";
import { DISTRICTS } from "@/lib/catalog";
import { formatVND } from "@/lib/format";
import type { District } from "@/types/secondhand";

export function AppHeader() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const {
    data,
    pendingOrdersCount,
    unreadThreadKeys,
    draftSearchQuery,
    setDraftSearchQuery,
    openCreateListing,
    openAuthDialog,
    logout,
  } = useApp();

  const [menuOpen, setMenuOpen] = useState(false);
  const [districtMenuOpen, setDistrictMenuOpen] = useState(false);
  const [nonHomeQuery, setNonHomeQuery] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);
  const districtMenuRef = useRef<HTMLDivElement>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const isHome = pathname === "/";
  const isWanted = pathname === "/wanted" || pathname.startsWith("/wanted/");
  const isChat = pathname === "/chat" || pathname.startsWith("/chat/");
  const isOrders = pathname === "/orders" || pathname.startsWith("/orders/");

  const currentFilters = parseBrowseFilters(searchParams);
  const selectedDistrict: District | "ALL" = isHome ? currentFilters.district : "ALL";
  const displayedQuery = isHome ? (draftSearchQuery ?? currentFilters.q) : nonHomeQuery;

  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearDebounce();
    setMenuOpen(false);
    setDistrictMenuOpen(false);
    if (pathname !== "/") {
      setNonHomeQuery("");
    }
  }, [pathname, clearDebounce]);

  useEffect(() => {
    const onPopState = () => {
      clearDebounce();
      setDraftSearchQuery(null);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      clearDebounce();
    };
  }, [clearDebounce, setDraftSearchQuery]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!districtMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (districtMenuRef.current && !districtMenuRef.current.contains(e.target as Node)) {
        setDistrictMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDistrictMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [districtMenuOpen]);

  function handleDistrictChange(nextDistrict: District | "ALL") {
    clearDebounce();
    if (isHome) {
      const nextUrl = buildBrowseUrl({
        ...currentFilters,
        q: draftSearchQuery ?? currentFilters.q,
        district: nextDistrict,
        page: 1,
      });
      router.replace(nextUrl, { scroll: false });
      return;
    }
    router.push(
      buildBrowseUrl({
        district: nextDistrict,
        q: nonHomeQuery.trim(),
      })
    );
  }

  function handleSearchChange(val: string) {
    if (!isHome) {
      setNonHomeQuery(val);
      return;
    }
    setDraftSearchQuery(val);
    clearDebounce();
    debounceTimerRef.current = setTimeout(() => {
      if (pathnameRef.current !== "/") return;
      const nextUrl = buildBrowseUrl({
        ...currentFilters,
        q: val,
        page: 1,
      });
      router.replace(nextUrl, { scroll: false });
    }, 150);
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearDebounce();
    if (isHome) {
      const q = (draftSearchQuery ?? currentFilters.q).trim();
      setDraftSearchQuery(null);
      router.replace(buildBrowseUrl({ ...currentFilters, q, page: 1 }), { scroll: false });
      return;
    }
    router.push(buildBrowseUrl({ q: nonHomeQuery.trim() }));
  }

  function handleClearSearch() {
    clearDebounce();
    if (isHome) {
      setDraftSearchQuery(null);
      router.replace(buildBrowseUrl({ ...currentFilters, q: "", page: 1 }), { scroll: false });
      return;
    }
    setNonHomeQuery("");
  }

  const unreadChatCount = unreadThreadKeys.size;
  const { currentUser, wallet, isAdmin, settings } = data;

  return (
    <header className="sticky top-0 z-30 border-b border-[#E7E5E4] bg-[#FFFFFF]">
      <div className="flex w-full flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 md:h-16 md:flex-nowrap md:gap-5 md:px-6 md:py-0 lg:px-8">
        {/* Trái: Logo + Sạp đồ Si + Bộ chọn quận (trên cả Mobile Hàng 1 & Desktop) */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none sm:gap-3.5">
          <Link
            href="/"
            onClick={() => {
              clearDebounce();
              setDraftSearchQuery(null);
            }}
            aria-current={isHome ? "page" : undefined}
            className="flex shrink-0 items-center gap-1.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18181B] sm:gap-2"
          >
            <img
              src="/brand/logo-mark.svg"
              alt="Logo Sạp đồ Si"
              width={28}
              height={28}
              className="h-6 w-6 shrink-0 object-contain sm:h-7 sm:w-7"
            />
            <span className="font-brand text-[16px] font-bold tracking-[-0.4px] text-[#18181B] sm:text-[20px]">
              {settings.shopName || "Sạp đồ Si"}
            </span>
          </Link>

          <div ref={districtMenuRef} className="relative flex min-w-0 items-center">
            <button
              type="button"
              aria-label="Chọn khu vực giao dịch"
              aria-expanded={districtMenuOpen}
              aria-haspopup="listbox"
              onClick={() => setDistrictMenuOpen((o) => !o)}
              className="inline-flex h-8 max-w-[162px] items-center gap-1.5 rounded-lg border border-transparent bg-[#F6F4EF] px-2.5 text-xs font-medium leading-none text-[#18181B] outline-none transition hover:border-[#E7E5E4] focus-visible:border-[#18181B] focus-visible:bg-[#FFFFFF] sm:h-9 sm:max-w-none sm:px-3 sm:text-[13px]"
            >
              <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#18181B]" />
              <span className="truncate whitespace-nowrap">
                {selectedDistrict === "ALL" ? "Tất cả khu vực" : selectedDistrict}
              </span>
              <ChevronDown
                aria-hidden="true"
                className={`h-3.5 w-3.5 shrink-0 text-[#71717A] transition-transform duration-150 ${
                  districtMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {districtMenuOpen ? (
              <div
                role="listbox"
                aria-label="Chọn khu vực giao dịch"
                className="absolute left-0 top-full z-40 mt-2 w-48 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-1.5 shadow-lg"
              >
                {(["ALL", ...DISTRICTS] as Array<District | "ALL">).map((opt) => {
                  const selected = selectedDistrict === opt;
                  const label = opt === "ALL" ? "Tất cả khu vực" : opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        handleDistrictChange(opt);
                        setDistrictMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-[13px] font-medium transition ${
                        selected
                          ? "bg-[#FFEDE8] font-semibold text-[#E85D2A]"
                          : "text-[#18181B] hover:bg-[#F6F4EF]"
                      }`}
                    >
                      <span>{label}</span>
                      {selected ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#E85D2A]" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>

        {/* Giữa: Ô tìm kiếm chính full-width trên Mobile (Hàng 2) */}
        <search className="order-3 flex w-full items-center md:order-2 md:flex-1 md:max-w-3xl">
          <form onSubmit={handleSearchSubmit} className="relative w-full">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#71717A]"
            />
            <input
              aria-label="Tìm kiếm đồ cũ quanh bạn"
              type="search"
              value={displayedQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Tìm đèn bàn, nồi cơm, kệ sách..."
              className="h-10 w-full rounded-lg border border-transparent bg-[#F6F4EF] pr-8 pl-9 text-base text-[#18181B] placeholder:text-[#71717A] outline-none transition focus:border-[#18181B] focus:bg-[#FFFFFF] sm:text-sm"
            />
            {displayedQuery ? (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-[#71717A] hover:bg-[#E7E5E4]/60 hover:text-[#18181B]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </form>
        </search>

        {/* Phải: Điều hướng chính + Nút Đăng món + Tài khoản */}
        <div className="order-2 flex shrink-0 items-center gap-2 md:order-3 md:gap-4">
          <nav aria-label="Điều hướng chính" className="hidden items-center gap-4 lg:flex">
            <Link
              href="/wanted"
              aria-current={isWanted ? "page" : undefined}
              className={`border-b-2 py-1 text-[13px] font-medium transition-colors duration-150 ${
                isWanted
                  ? "border-[#E85D2A] font-semibold text-[#18181B]"
                  : "border-transparent text-[#18181B] hover:text-[#E85D2A]"
              }`}
            >
              Cần mua
            </Link>
            <Link
              href="/chat"
              aria-current={isChat ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 border-b-2 py-1 text-[13px] font-medium transition-colors duration-150 ${
                isChat
                  ? "border-[#E85D2A] font-semibold text-[#18181B]"
                  : "border-transparent text-[#18181B] hover:text-[#E85D2A]"
              }`}
            >
              <span>Tin nhắn</span>
              {unreadChatCount > 0 ? (
                <span className="rounded-md bg-[#FFEDE8] px-1.5 py-0.5 text-[11px] font-semibold text-[#E85D2A] tabular-nums">
                  {unreadChatCount}
                </span>
              ) : null}
            </Link>
            <Link
              href="/orders"
              aria-current={isOrders ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 border-b-2 py-1 text-[13px] font-medium transition-colors duration-150 ${
                isOrders
                  ? "border-[#E85D2A] font-semibold text-[#18181B]"
                  : "border-transparent text-[#18181B] hover:text-[#E85D2A]"
              }`}
            >
              <span>Đơn hàng</span>
              {pendingOrdersCount > 0 ? (
                <span className="rounded-md bg-[#E85D2A] px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                  {pendingOrdersCount}
                </span>
              ) : null}
            </Link>
          </nav>

          <button
            type="button"
            onClick={() => openCreateListing()}
            className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#E85D2A] px-3.5 py-2 text-[14px] font-semibold text-white transition-colors duration-150 hover:bg-[#CF4B19] sm:inline-flex"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            <span>Đăng món</span>
          </button>

          {currentUser ? (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-label="Mở menu tài khoản"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-2 py-1.5 text-xs font-semibold text-[#18181B] transition hover:bg-[#F6F4EF]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FFEDE8] text-[11px] font-bold text-[#E85D2A]">
                  {currentUser.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-24 truncate sm:inline">
                  {currentUser.displayName}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[#71717A]" />
              </button>

              {menuOpen ? (
                <div className="absolute right-0 mt-2 w-64 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-1.5 shadow-sm">
                  <Link
                    href="/wallet"
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <WalletIcon className="h-4 w-4 text-[#E85D2A]" /> Ví của tôi
                    </span>
                    <span className="font-price font-bold text-[#18181B]">
                      {formatVND(wallet?.available ?? 0)}
                    </span>
                  </Link>

                  <Link
                    href="/orders"
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF] lg:hidden"
                  >
                    <span className="inline-flex items-center gap-2">
                      <ClipboardList className="h-4 w-4 text-[#71717A]" /> Đơn hàng của tôi
                    </span>
                    {pendingOrdersCount > 0 ? (
                      <span className="rounded-md bg-[#E85D2A] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                        {pendingOrdersCount}
                      </span>
                    ) : null}
                  </Link>

                  <Link
                    href="/profile"
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                  >
                    <User className="h-4 w-4 text-[#71717A]" /> Hồ sơ cá nhân
                  </Link>

                  <Link
                    href="/profile?section=my-listings"
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                  >
                    <Store className="h-4 w-4 text-[#71717A]" /> Món đã đăng
                  </Link>

                  <Link
                    href="/profile?section=saved"
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                  >
                    <Bookmark className="h-4 w-4 text-[#71717A]" /> Đã lưu
                  </Link>

                  <Link
                    href="/profile?section=history"
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                  >
                    <History className="h-4 w-4 text-[#71717A]" /> Lịch sử mua / bán
                  </Link>

                  {isAdmin ? (
                    <Link
                      href="/admin"
                      onClick={() => setMenuOpen(false)}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#E85D2A] hover:bg-[#FFEDE8]"
                    >
                      <Shield className="h-4 w-4" /> Quản trị hệ thống
                    </Link>
                  ) : null}

                  <div className="my-1 border-t border-[#E7E5E4]" />

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void logout();
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#BA1A1A] hover:bg-[#FFEDE8]"
                  >
                    <LogOut className="h-4 w-4" /> Đăng xuất / Đổi tài khoản
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <button
              type="button"
              onClick={openAuthDialog}
              className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#18181B] transition hover:bg-[#F6F4EF]"
            >
              Đăng nhập
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
