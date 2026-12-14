import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getStorageMode, readDatabaseState } from "@/lib/storage";

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const state = await readDatabaseState();

  return NextResponse.json(
    {
      storageMode: getStorageMode(),
      settings: state.settings,
      topups: state.walletTopups.filter((t) => !t.deletedAt),
      orders: state.orders.filter(
        (o) =>
          !o.deletedAt &&
          [
            "disputed",
            "needs_reconciliation",
            "return_requested",
            "return_approved",
            "return_in_transit",
            "refunded",
          ].includes(o.status)
      ),
      allOrdersCount: state.orders.filter((o) => !o.deletedAt).length,
      reports: state.reports.filter((r) => !r.deletedAt),
      listingsCount: state.listings.filter((l) => !l.deletedAt).length,
      profilesCount: state.profiles.filter((p) => !p.deletedAt && !p.isVirtual).length,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
