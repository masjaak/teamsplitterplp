import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { getAdminToken } from "@/lib/admin-auth";
import { BackupCenterPage } from "@/features/admin/backup/BackupCenterPage";

export const Route = createFileRoute("/admin_/backup")({
  head: () => ({ meta: [{ title: "Backup Center — Admin" }] }),
  component: BackupCenterRoute,
});

function BackupCenterRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  if (!unlocked)
    return <AdminLoginGate pageTitle="Backup Center" onUnlock={() => setUnlocked(true)} />;
  return (
    <AdminShell currentPath="/admin/backup">
      <BackupCenterPage />
    </AdminShell>
  );
}
