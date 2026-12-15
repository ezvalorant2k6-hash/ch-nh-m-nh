import type { Metadata } from "next";
import { Suspense } from "react";
import { OrdersView } from "@/components/OrdersView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Đơn hàng của tôi — Sạp đồ Si",
};

export default function OrdersPage() {
  return (
    <Suspense fallback={null}>
      <OrdersView />
    </Suspense>
  );
}
