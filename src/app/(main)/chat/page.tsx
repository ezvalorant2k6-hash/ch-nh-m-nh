import type { Metadata } from "next";
import { ChatOffersView } from "@/components/ChatOffersView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tin nhắn & Chốt giao nhận — Sạp đồ Si",
};

export default function ChatPage() {
  return <ChatOffersView threadParam={null} />;
}
