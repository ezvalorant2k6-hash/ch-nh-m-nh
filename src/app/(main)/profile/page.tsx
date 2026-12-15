import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfileListsView } from "@/components/ProfileListsView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hồ sơ & Danh sách — Sạp đồ Si",
};

export default function ProfilePage() {
  return (
    <Suspense fallback={null}>
      <ProfileListsView />
    </Suspense>
  );
}
