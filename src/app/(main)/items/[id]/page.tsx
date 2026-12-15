import type { Metadata } from "next";
import { ItemDetailView } from "@/components/ItemDetailView";
import { findListingDetailForBootstrap } from "@/lib/bootstrap";
import { formatVND } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function generateMetadata(context: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await context.params;
  const { listing } = await findListingDetailForBootstrap(id);
  if (!listing) {
    return {
      title: "Không tìm thấy món đồ — Sạp đồ Si",
    };
  }
  return {
    title: `${listing.title} (${formatVND(listing.price)}) — Sạp đồ Si`,
    description: listing.description.slice(0, 160),
  };
}

export default async function ItemDetailPage(context: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await context.params;
  return <ItemDetailView listingId={id} />;
}
