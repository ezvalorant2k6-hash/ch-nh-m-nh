import type { Metadata } from "next";
import { WalletView } from "@/components/WalletView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ví của tôi — Sạp đồ Si",
};

export default function WalletPage() {
  return <WalletView />;
}
