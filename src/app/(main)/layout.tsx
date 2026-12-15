import { AppProvider } from "@/components/AppContext";
import { AppShell } from "@/components/AppShell";
import { getCachedBootstrapPayload } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

export default async function MainLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialData = await getCachedBootstrapPayload();
  return (
    <AppProvider initialData={initialData}>
      <AppShell>{children}</AppShell>
    </AppProvider>
  );
}
