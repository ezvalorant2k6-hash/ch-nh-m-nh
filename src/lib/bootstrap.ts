import { cache } from "react";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { resolveAuthenticatedProfile, sanitizeOwnProfile } from "@/lib/api-helpers";
import { isSandboxModeEnabled } from "@/lib/catalog";
import {
  createDefaultWallet,
  getStorageMode,
  readDatabaseState,
  reconcileExpiredOffersAtomic,
  type AppDatabaseState,
} from "@/lib/storage";
import { isGoogleOAuthEnabled } from "@/lib/supabase-auth";
import type { BootstrapPayload, Listing, MarketplaceStats, SellerStats } from "@/types/secondhand";

function isSeedId(id: string): boolean {
  return id.startsWith("lst_seed_") || id.startsWith("w_seed_") || id.startsWith("msg_seed_");
}

function buildMarketplaceStats(state: AppDatabaseState): MarketplaceStats {
  const savedCountByListing: Record<string, number> = {};
  for (const s of state.savedListings) {
    if (!s.deletedAt) {
      savedCountByListing[s.listingId] = (savedCountByListing[s.listingId] ?? 0) + 1;
    }
  }

  const inquiryPeersByListing = new Map<string, Set<string>>();
  for (const m of state.messages) {
    if (!m.deletedAt && m.listingId) {
      let set = inquiryPeersByListing.get(m.listingId);
      if (!set) {
        set = new Set<string>();
        inquiryPeersByListing.set(m.listingId, set);
      }
      set.add(m.senderId);
    }
  }
  for (const o of state.offers) {
    if (!o.deletedAt) {
      for (const lid of o.listingIds) {
        let set = inquiryPeersByListing.get(lid);
        if (!set) {
          set = new Set<string>();
          inquiryPeersByListing.set(lid, set);
        }
        set.add(o.buyerId);
      }
    }
  }
  const inquiryCountByListing: Record<string, number> = {};
  for (const [lid, peers] of inquiryPeersByListing.entries()) {
    const listing = state.listings.find((l) => l.id === lid);
    const count = listing ? Array.from(peers).filter((p) => p !== listing.sellerId).length : peers.size;
    inquiryCountByListing[lid] = count;
  }

  const sellerStatsByProfile: Record<string, SellerStats> = {};
  const ensureSellerStat = (profileId: string): SellerStats => {
    if (!sellerStatsByProfile[profileId]) {
      sellerStatsByProfile[profileId] = {
        completedCount: 0,
        lastActiveAt: null,
        responseRate: null,
      };
    }
    return sellerStatsByProfile[profileId];
  };

  const updateLastActive = (profileId: string, iso: string) => {
    const stat = ensureSellerStat(profileId);
    if (!stat.lastActiveAt || new Date(iso).getTime() > new Date(stat.lastActiveAt).getTime()) {
      stat.lastActiveAt = iso;
    }
  };

  for (const l of state.listings) {
    if (!l.deletedAt) {
      updateLastActive(l.sellerId, l.confirmedAt || l.updatedAt);
    }
  }
  for (const m of state.messages) {
    if (!m.deletedAt) {
      updateLastActive(m.senderId, m.createdAt);
    }
  }
  for (const o of state.orders) {
    if (!o.deletedAt) {
      if (o.status === "completed") {
        ensureSellerStat(o.sellerId).completedCount += 1;
      }
      updateLastActive(o.sellerId, o.updatedAt);
    }
  }

  // Tính tỷ lệ phản hồi thật từ các cuộc trò chuyện hỏi món của người bán
  const threadsBySeller = new Map<string, Map<string, { hasBuyer: boolean; hasSeller: boolean }>>();
  for (const m of state.messages) {
    if (m.deletedAt || !m.listingId) continue;
    const item = state.listings.find((l) => l.id === m.listingId);
    if (!item) continue;
    const sellerId = item.sellerId;
    const peer = m.senderId === sellerId ? m.peerId : m.senderId;
    if (peer === sellerId) continue;

    let sellerMap = threadsBySeller.get(sellerId);
    if (!sellerMap) {
      sellerMap = new Map();
      threadsBySeller.set(sellerId, sellerMap);
    }
    const entry = sellerMap.get(`${m.listingId}:${peer}`) ?? {
      hasBuyer: false,
      hasSeller: false,
    };
    if (m.senderId === sellerId) entry.hasSeller = true;
    else entry.hasBuyer = true;
    sellerMap.set(`${m.listingId}:${peer}`, entry);
  }
  for (const [sellerId, sellerMap] of threadsBySeller.entries()) {
    const buyerThreads = Array.from(sellerMap.values()).filter((x) => x.hasBuyer);
    if (buyerThreads.length > 0) {
      const replied = buyerThreads.filter((x) => x.hasSeller).length;
      ensureSellerStat(sellerId).responseRate = Math.round((replied / buyerThreads.length) * 100);
    }
  }

  return {
    savedCountByListing,
    inquiryCountByListing,
    sellerStatsByProfile,
  };
}

export async function buildBootstrapPayload(): Promise<BootstrapPayload> {
  const sandboxMode = isSandboxModeEnabled();
  const googleOAuthEnabled = isGoogleOAuthEnabled();
  const feedbackFormUrl = process.env.NEXT_PUBLIC_FEEDBACK_FORM_URL?.trim() ?? "";

  let state = await readDatabaseState();
  // Đồng bộ tự động các đề nghị quá hạn 1h nạp ví / 24h nếu có thay đổi
  const hasReconcilable = state.offers.some((o) => {
    if (o.deletedAt || (o.status !== "pending" && o.status !== "countered")) return false;
    const now = Date.now();
    if (now >= new Date(o.expiresAt).getTime()) return true;
    if (o.fundingDeadlineAt && now >= new Date(o.fundingDeadlineAt).getTime()) return true;
    return false;
  });

  if (hasReconcilable) {
    await reconcileExpiredOffersAtomic();
    state = await readDatabaseState();
  }

  const isAdmin = await isAdminAuthenticated();
  const rawCurrentUser = await resolveAuthenticatedProfile();
  const currentUser = rawCurrentUser ? sanitizeOwnProfile(rawCurrentUser) : null;
  const uid = currentUser?.id ?? null;

  const activeListings = state.listings.filter(
    (l) => !l.deletedAt && (sandboxMode || (!l.sellerIsVirtual && !isSeedId(l.id)))
  );
  const activeWanted = [...state.wantedPosts]
    .filter((w) => !w.deletedAt && (sandboxMode || !isSeedId(w.id)))
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === "open" ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  const activeMessages = state.messages.filter(
    (m) => !m.deletedAt && (sandboxMode || (!m.senderIsVirtual && !isSeedId(m.id)))
  );

  const settings = {
    ...state.settings,
    shopName: state.settings.shopName === "Chợ Nhà Mình" ? "Sạp đồ Si" : state.settings.shopName,
    bankAccountName:
      state.settings.bankAccountName === "CHO NHA MINH HA NOI"
        ? "SAP DO SI HA NOI"
        : state.settings.bankAccountName,
  };

  const userMessages = uid
    ? activeMessages.filter(
        (m) =>
          m.senderId === uid ||
          m.peerId === uid ||
          activeListings.some((l) => l.id === m.listingId && l.sellerId === uid) ||
          activeWanted.some((w) => w.id === m.wantedId && w.posterId === uid)
      )
    : [];

  const userOffers = uid
    ? state.offers.filter((o) => !o.deletedAt && (o.buyerId === uid || o.sellerId === uid))
    : [];

  const userOrders = uid
    ? state.orders.filter((o) => !o.deletedAt && (o.buyerId === uid || o.sellerId === uid))
    : [];

  const referencedIds = new Set<string>();
  for (const l of activeListings) referencedIds.add(l.sellerId);
  for (const w of activeWanted) referencedIds.add(w.posterId);
  for (const m of userMessages) {
    referencedIds.add(m.senderId);
    referencedIds.add(m.peerId);
  }
  for (const o of userOffers) {
    referencedIds.add(o.buyerId);
    referencedIds.add(o.sellerId);
  }
  for (const o of userOrders) {
    referencedIds.add(o.buyerId);
    referencedIds.add(o.sellerId);
  }

  const peerNames: Record<string, string> = {};
  for (const p of state.profiles) {
    if (!p.deletedAt && referencedIds.has(p.id)) {
      peerNames[p.id] = p.displayName;
    }
  }

  const currentWallet = uid
    ? state.wallets.find((w) => w.profileId === uid) ??
      createDefaultWallet(uid, 0, new Date().toISOString())
    : null;

  return {
    storageMode: getStorageMode(),
    sandboxMode,
    googleOAuthEnabled,
    feedbackFormUrl,
    isAdmin,
    currentUser,
    wallet: currentWallet,
    settings,
    listings: activeListings,
    savedListingIds: uid
      ? state.savedListings
          .filter((s) => !s.deletedAt && s.profileId === uid)
          .map((s) => s.listingId)
      : [],
    wantedPosts: activeWanted,
    messages: userMessages,
    offers: userOffers,
    orders: userOrders,
    topups: uid
      ? state.walletTopups
          .filter((t) => !t.deletedAt && t.profileId === uid && (sandboxMode || !t.isSandboxCredit))
          .map((t) => ({ ...t, proofImagePath: t.proofImagePath ? "uploaded" : null }))
      : [],
    withdrawals: uid
      ? state.walletWithdrawals.filter((w) => !w.deletedAt && w.profileId === uid)
      : [],
    serviceRequests: uid
      ? state.serviceRequests.filter((s) => !s.deletedAt && s.profileId === uid)
      : [],
    reviews: state.reviews.filter((r) => !r.deletedAt),
    ledger: uid ? state.ledger.filter((l) => l.profileId === uid).slice(0, 60) : [],
    virtualPartners: sandboxMode
      ? state.profiles
          .filter((p) => !p.deletedAt && p.isVirtual)
          .map((p) => ({
            ...p,
            identifier: "",
            email: "",
            phone: "",
            authUserId: null,
          }))
      : [],
    peerNames,
    stats: buildMarketplaceStats(state),
  };
}

export const getCachedBootstrapPayload = cache(buildBootstrapPayload);

export async function findListingDetailForBootstrap(
  listingId: string
): Promise<{ payload: BootstrapPayload; listing: Listing | null }> {
  const payload = await getCachedBootstrapPayload();
  const listing = payload.listings.find((l) => l.id === listingId) ?? null;
  return { payload, listing };
}
