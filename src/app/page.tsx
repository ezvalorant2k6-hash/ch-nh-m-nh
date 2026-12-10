import { buildBootstrapPayload } from "@/lib/bootstrap";
import { SecondhandApp } from "@/components/SecondhandApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialData = await buildBootstrapPayload();
  return <SecondhandApp initialData={initialData} />;
}
