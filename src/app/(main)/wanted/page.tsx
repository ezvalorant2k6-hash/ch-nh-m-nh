import type { Metadata } from "next";
import { Suspense } from "react";
import { WantedView } from "@/components/WantedView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Bảng Cần mua — Sạp đồ Si",
};

export default function WantedPage() {
  return (
    <Suspense fallback={null}>
      <WantedView />
    </Suspense>
  );
}
