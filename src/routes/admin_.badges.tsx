import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getAdminToken } from "@/lib/admin-auth";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { BadgeManagement } from "@/features/admin/player-badges/BadgeManagement";

export const Route = createFileRoute("/admin_/badges")({
  head: () => ({ meta: [{ title: "Player Badges — Admin" }] }),
  component: AdminBadgesRoute,
});

function AdminBadgesRoute() {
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
    return <AdminLoginGate pageTitle="Player Badges" onUnlock={() => setUnlocked(true)} />;
  return (
    <AdminShell currentPath="/admin/player-badges">
      <BadgeManagement />
    </AdminShell>
  );
}
