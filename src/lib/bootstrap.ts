import { resolveCurrentProfile } from "@/lib/api-helpers";
import { ensureProfileWallet, getStorageMode, readDatabaseState } from "@/lib/storage";
import type { BootstrapPayload } from "@/types/secondhand";

export async function buildBootstrapPayload(): Promise<BootstrapPayload> {
  const state = await readDatabaseState();
  const currentUser = await resolveCurrentProfile(state);
  const uid = currentUser?.id ?? null;

  const activeListings = state.listings.filter((l) => !l.deletedAt);
  const activeWanted = [...state.wantedPosts]
    .filter((w) => !w.deletedAt)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === "open" ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  return {
    storageMode: getStorageMode(),
    currentUser,
    wallet: uid ? ensureProfileWallet(state, uid) : null,
    settings: state.settings,
    listings: activeListings,
    savedListingIds: uid
      ? state.savedListings
          .filter((s) => !s.deletedAt && s.profileId === uid)
          .map((s) => s.listingId)
      : [],
    wantedPosts: activeWanted,
    messages: uid
      ? state.messages.filter(
          (m) =>
            !m.deletedAt &&
            (m.senderId === uid ||
              m.peerId === uid ||
              activeListings.some((l) => l.id === m.listingId && l.sellerId === uid) ||
              activeWanted.some((w) => w.id === m.wantedId && w.posterId === uid))
        )
      : [],
    offers: uid
      ? state.offers.filter(
          (o) => !o.deletedAt && (o.buyerId === uid || o.sellerId === uid)
        )
      : [],
    orders: uid
      ? state.orders.filter(
          (o) => !o.deletedAt && (o.buyerId === uid || o.sellerId === uid)
        )
      : [],
    topups: uid
      ? state.walletTopups
          .filter((t) => !t.deletedAt && t.profileId === uid)
          .map((t) => ({ ...t, proofImagePath: t.proofImagePath ? "uploaded" : null }))
      : [],
    serviceRequests: uid
      ? state.serviceRequests.filter((s) => !s.deletedAt && s.profileId === uid)
      : [],
    reviews: state.reviews.filter((r) => !r.deletedAt),
    ledger: uid ? state.ledger.filter((l) => l.profileId === uid).slice(0, 60) : [],
    virtualPartners: state.profiles.filter((p) => !p.deletedAt && p.isVirtual),
  };
}
