import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BrowseView } from "@/components/BrowseView";
import { getChatThreadUrl } from "@/lib/chat-routes";

export const dynamic = "force-dynamic";

function firstString(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return null;
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const tab = firstString(params.tab);

  if (tab === "wanted") redirect("/wanted");
  if (tab === "orders") redirect("/orders");
  if (tab === "wallet") redirect("/wallet");
  if (tab === "account") {
    const section = firstString(params.section);
    if (section && ["my-listings", "saved", "history"].includes(section)) {
      redirect(`/profile?section=${encodeURIComponent(section)}`);
    }
    redirect("/profile");
  }
  if (tab === "chat") {
    const kind = firstString(params.kind);
    const id = firstString(params.id);
    const peerId = firstString(params.peerId);
    if ((kind === "listing" || kind === "wanted") && id && peerId) {
      redirect(getChatThreadUrl({ kind, id, peerId }));
    }
    redirect("/chat");
  }

  return (
    <Suspense fallback={null}>
      <BrowseView />
    </Suspense>
  );
}
