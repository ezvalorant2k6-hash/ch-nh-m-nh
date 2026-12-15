"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Bookmark,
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
import { DISTRICTS } from "@/lib/catalog";
import { formatVND } from "@/lib/format";
import type { AccountSubSection } from "@/components/ProfileListsView";
import type { District, Profile, Wallet } from "@/types/secondhand";

export type AppNavRoute =
  | "browse"
  | "wanted"
  | "chat"
  | "orders"
  | "wallet"
  | "account";

interface AppHeaderProps {
  shopName: string;
  activeRoute: AppNavRoute;
  currentUser: Profile | null;
  wallet: Wallet | null;
  isAdmin: boolean;
  searchQuery: string;
  selectedDistrict: District | "ALL";
  pendingOrdersCount: number;
  unreadChatCount?: number;
  onSearchChange: (value: string) => void;
  onDistrictChange: (value: District | "ALL") => void;
  onNavigate: (route: AppNavRoute, accountSub?: AccountSubSection) => void;
  onOpenCreateListing: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function AppHeader({
  shopName,
  activeRoute,
  currentUser,
  wallet,
  isAdmin,
  searchQuery,
  selectedDistrict,
  pendingOrdersCount,
  unreadChatCount = 0,
  onSearchChange,
  onDistrictChange,
  onNavigate,
  onOpenCreateListing,
  onOpenAuth,
  onLogout,
}: AppHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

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

  return (
    <header className="sticky top-0 z-30 border-b border-[#E7E5E4] bg-[#FFFFFF]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 md:h-16 md:flex-nowrap md:gap-4 md:px-6 md:py-0">
        {/* Trái: Logo + Sạp đồ Si + Bộ chọn quận (trên cả Mobile Hàng 1 & Desktop) */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none sm:gap-3.5">
          <button
            type="button"
            onClick={() => onNavigate("browse")}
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
              {shopName || "Sạp đồ Si"}
            </span>
          </button>

          <div className="relative flex min-w-0 items-center sm:hidden">
            <MapPin
              aria-hidden="true"
              className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-[#18181B]"
            />
            <select
              aria-label="Chọn khu vực giao dịch"
              value={selectedDistrict}
              onChange={(e) => onDistrictChange(e.target.value as District | "ALL")}
              className="h-8 w-full max-w-[162px] cursor-pointer truncate whitespace-nowrap rounded-lg border border-transparent bg-[#F6F4EF] pr-1 pl-6 text-xs font-medium text-[#18181B] outline-none focus:border-[#18181B]"
            >
              <option value="ALL">Tất cả khu vực</option>
              {DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="relative hidden items-center sm:flex">
            <MapPin
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#18181B]"
            />
            <select
              aria-label="Chọn khu vực giao dịch"
              value={selectedDistrict}
              onChange={(e) => onDistrictChange(e.target.value as District | "ALL")}
              className="h-9 cursor-pointer rounded-lg border border-transparent bg-[#F6F4EF] pr-7 pl-7 text-[13px] font-medium text-[#18181B] outline-none transition hover:border-[#E7E5E4] focus:border-[#18181B] focus:bg-white"
            >
              <option value="ALL">Tất cả khu vực</option>
              {DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Giữa: Ô tìm kiếm chính full-width trên Mobile (Hàng 2) */}
        <search className="order-3 flex w-full items-center md:order-2 md:max-w-md lg:max-w-lg">
          <div className="relative w-full">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#71717A]"
            />
            <input
              aria-label="Tìm kiếm đồ cũ quanh bạn"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Tìm đèn bàn, nồi cơm, kệ sách..."
              className="h-10 w-full rounded-lg border border-transparent bg-[#F6F4EF] pr-8 pl-9 text-sm text-[#18181B] placeholder:text-[#71717A] outline-none transition focus:border-[#18181B] focus:bg-[#FFFFFF]"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-[#71717A] hover:bg-[#E7E5E4]/60 hover:text-[#18181B]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </search>

        {/* Phải: Điều hướng chính + Nút Đăng món + Tài khoản */}
        <div className="order-2 flex shrink-0 items-center gap-2 md:order-3 md:gap-4">
          <nav aria-label="Điều hướng chính" className="hidden items-center gap-4 lg:flex">
            <button
              type="button"
              onClick={() => onNavigate("wanted")}
              className={`border-b-2 py-1 text-[13px] font-medium transition-colors duration-150 ${
                activeRoute === "wanted"
                  ? "border-[#E85D2A] text-[#18181B] font-semibold"
                  : "border-transparent text-[#18181B] hover:text-[#E85D2A]"
              }`}
            >
              Cần mua
            </button>
            <button
              type="button"
              onClick={() => onNavigate("chat")}
              className={`inline-flex items-center gap-1.5 border-b-2 py-1 text-[13px] font-medium transition-colors duration-150 ${
                activeRoute === "chat"
                  ? "border-[#E85D2A] text-[#18181B] font-semibold"
                  : "border-transparent text-[#18181B] hover:text-[#E85D2A]"
              }`}
            >
              <span>Tin nhắn</span>
              {unreadChatCount > 0 ? (
                <span className="rounded-md bg-[#FFEDE8] px-1.5 py-0.5 text-[11px] font-semibold text-[#E85D2A] tabular-nums">
                  {unreadChatCount}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => onNavigate("orders")}
              className={`inline-flex items-center gap-1.5 border-b-2 py-1 text-[13px] font-medium transition-colors duration-150 ${
                activeRoute === "orders"
                  ? "border-[#E85D2A] text-[#18181B] font-semibold"
                  : "border-transparent text-[#18181B] hover:text-[#E85D2A]"
              }`}
            >
              <span>Đơn hàng</span>
              {pendingOrdersCount > 0 ? (
                <span className="rounded-md bg-[#E85D2A] px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                  {pendingOrdersCount}
                </span>
              ) : null}
            </button>
          </nav>

          <button
            type="button"
            onClick={onOpenCreateListing}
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
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate("wallet");
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <WalletIcon className="h-4 w-4 text-[#E85D2A]" /> Ví của tôi
                    </span>
                    <span className="font-price font-bold text-[#18181B]">
                      {formatVND(wallet?.available ?? 0)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onNavigate("orders");
                      setMenuOpen(false);
                    }}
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
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onNavigate("account", "profile");
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                  >
                    <User className="h-4 w-4 text-[#71717A]" /> Hồ sơ cá nhân
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onNavigate("account", "my-listings");
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                  >
                    <Store className="h-4 w-4 text-[#71717A]" /> Món đã đăng
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onNavigate("account", "saved");
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                  >
                    <Bookmark className="h-4 w-4 text-[#71717A]" /> Đã lưu
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onNavigate("account", "history");
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
                  >
                    <History className="h-4 w-4 text-[#71717A]" /> Lịch sử mua / bán
                  </button>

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
                      onLogout();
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
              onClick={onOpenAuth}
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
