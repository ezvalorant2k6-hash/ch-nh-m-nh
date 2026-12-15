import type { Metadata } from "next";
import { ChatOffersView } from "@/components/ChatOffersView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hội thoại — Sạp đồ Si",
};

export default async function ChatThreadPage(context: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await context.params;
  return <ChatOffersView threadParam={id} />;
}
