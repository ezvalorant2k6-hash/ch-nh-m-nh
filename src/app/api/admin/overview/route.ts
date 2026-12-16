import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getStorageMode, readDatabaseState } from "@/lib/storage";

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const state = await readDatabaseState();

  const contacts: Record<
    string,
    { displayName: string; phone: string; email: string }
  > = {};
  for (const p of state.profiles) {
    if (!p.deletedAt) {
      contacts[p.id] = {
        displayName: p.displayName,
        phone: p.phone || (p.method === "phone" ? p.identifier : ""),
        email: p.email || (p.method === "email" ? p.identifier : ""),
      };
    }
  }

  return NextResponse.json(
    {
      storageMode: getStorageMode(),
      settings: state.settings,
      topups: state.walletTopups.filter((t) => !t.deletedAt),
      withdrawals: state.walletWithdrawals.filter((w) => !w.deletedAt),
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
      contacts,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
