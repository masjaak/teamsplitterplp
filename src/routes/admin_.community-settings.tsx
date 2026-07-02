import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { getAdminToken } from "@/lib/admin-auth";
import { CommunityForm } from "./admin_.community";

export const Route = createFileRoute("/admin_/community-settings")({
  head: () => ({ meta: [{ title: "Community Settings — Admin" }] }),
  component: AdminCommunitySettingsRoute,
});

function AdminCommunitySettingsRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked)
    return <AdminLoginGate pageTitle="Community Settings" onUnlock={() => setUnlocked(true)} />;
  return (
    <AdminShell currentPath="/admin/community-settings">
      <CommunityForm />
    </AdminShell>
  );
}
