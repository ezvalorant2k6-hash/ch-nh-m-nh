import { isAdminAuthenticated } from "@/lib/admin-auth";
import { AdminDashboard } from "@/components/AdminDashboard";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const authenticated = await isAdminAuthenticated();
  return <AdminDashboard initialAuthenticated={authenticated} />;
}
