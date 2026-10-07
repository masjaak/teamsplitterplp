import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { getAdminToken } from "@/lib/admin-auth";
import { TeamManagement } from "@/features/admin/teams/TeamManagementSection";

export const Route = createFileRoute("/admin_/team-management")({
  head: () => ({ meta: [{ title: "Team Management — Admin" }] }),
  component: AdminTeamManagementRoute,
});

function AdminTeamManagementRoute() {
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
    return <AdminLoginGate pageTitle="Team Management" onUnlock={() => setUnlocked(true)} />;
  return (
    <AdminShell currentPath="/admin/team-management">
      <TeamManagement />
    </AdminShell>
  );
}
