"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import type { BootstrapPayload, Category, Listing } from "@/types/secondhand";

interface AppContextValue {
  data: BootstrapPayload;
  refreshData: () => Promise<void>;
  toggleSave: (listingId: string) => Promise<void>;
  logout: () => Promise<void>;
  unreadThreadKeys: Set<string>;
  pendingOrdersCount: number;
  markThreadRead: (threadKey: string) => void;
  draftSearchQuery: string | null;
  setDraftSearchQuery: (value: string | null) => void;
  canGoBackInApp: boolean;
  authDialogOpen: boolean;
  openAuthDialog: () => void;
  closeAuthDialog: () => void;
  formDialogOpen: boolean;
  editingListing: Listing | null;
  presetCategory: Category | undefined;
  openCreateListing: (options?: { presetCategory?: Category }) => void;
  openEditListing: (listing: Listing) => void;
  closeFormDialog: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({
  initialData,
  children,
}: {
  initialData: BootstrapPayload;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const [data, setData] = useState<BootstrapPayload>(initialData);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [editingListing, setEditingListing] = useState<Listing | null>(null);
  const [presetCategory, setPresetCategory] = useState<Category | undefined>(undefined);
  const [chatReadMap, setChatReadMap] = useState<Record<string, number>>({});
  const [draftSearchQuery, setDraftSearchQuery] = useState<string | null>(null);
  const [navCount, setNavCount] = useState(0);

  const isFirstMountRef = useRef(true);

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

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
    setDraftSearchQuery(null);
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    setNavCount((c) => c + 1);
    void refreshData();
  }, [pathname, refreshData]);

  const currentUserId = data.currentUser?.id ?? null;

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

  const markThreadRead = useCallback(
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

  const pendingOrdersCount = useMemo(
    () =>
      data.orders.filter((o) => !["completed", "cancelled", "refunded"].includes(o.status)).length,
    [data.orders]
  );

  const openAuthDialog = useCallback(() => {
    setAuthDialogOpen(true);
  }, []);

  const closeAuthDialog = useCallback(() => {
    setAuthDialogOpen(false);
  }, []);

  const openCreateListing = useCallback(
    (options?: { presetCategory?: Category }) => {
      if (!data.currentUser) {
        setAuthDialogOpen(true);
        return;
      }
      if (!data.currentUser.phone?.trim()) {
        toast.info("Vui lòng bổ sung Số điện thoại (Zalo) trước khi đăng bán món.");
        router.push("/profile?setupPhone=1");
        return;
      }
      setEditingListing(null);
      setPresetCategory(options?.presetCategory);
      setFormDialogOpen(true);
    },
    [data.currentUser, router]
  );

  const openEditListing = useCallback((listing: Listing) => {
    setEditingListing(listing);
    setPresetCategory(undefined);
    setFormDialogOpen(true);
  }, []);

  const closeFormDialog = useCallback(() => {
    setFormDialogOpen(false);
  }, []);

  const toggleSave = useCallback(
    async (listingId: string) => {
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
    },
    [data.currentUser, refreshData]
  );

  const logout = useCallback(async () => {
    await fetch("/api/auth/session", { method: "DELETE" });
    toast.info("Đã đăng xuất khỏi phiên hiện tại.");
    await refreshData();
    if (pathname.startsWith("/chat/") && pathname !== "/chat") {
      router.push("/chat");
    }
  }, [pathname, refreshData, router]);

  const value = useMemo<AppContextValue>(
    () => ({
      data,
      refreshData,
      toggleSave,
      logout,
      unreadThreadKeys,
      pendingOrdersCount,
      markThreadRead,
      draftSearchQuery,
      setDraftSearchQuery,
      canGoBackInApp: navCount > 0,
      authDialogOpen,
      openAuthDialog,
      closeAuthDialog,
      formDialogOpen,
      editingListing,
      presetCategory,
      openCreateListing,
      openEditListing,
      closeFormDialog,
    }),
    [
      data,
      refreshData,
      toggleSave,
      logout,
      unreadThreadKeys,
      pendingOrdersCount,
      markThreadRead,
      draftSearchQuery,
      navCount,
      authDialogOpen,
      openAuthDialog,
      closeAuthDialog,
      formDialogOpen,
      editingListing,
      presetCategory,
      openCreateListing,
      openEditListing,
      closeFormDialog,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp phải được dùng bên trong AppProvider.");
  }
  return ctx;
}
