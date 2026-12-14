import { findListingDetailForBootstrap } from "@/lib/bootstrap";
import { ItemDetailView } from "@/components/ItemDetailView";

export const dynamic = "force-dynamic";

export default async function ItemDetailPage(context: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await context.params;
  const { payload } = await findListingDetailForBootstrap(id);
  return <ItemDetailView initialData={payload} listingId={id} />;
}
