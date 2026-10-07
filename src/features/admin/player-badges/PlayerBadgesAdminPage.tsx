import { useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { getAdminToken } from "@/lib/admin-auth";
import { BadgeManagement } from "./BadgeManagement";

export function PlayerBadgesAdminPage() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });

  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);

  if (!unlocked) {
    return <AdminLoginGate pageTitle="Player Badges" onUnlock={() => setUnlocked(true)} />;
  }

  return (
    <AdminShell currentPath="/admin/player-badges">
      <BadgeManagement />
    </AdminShell>
  );
}
