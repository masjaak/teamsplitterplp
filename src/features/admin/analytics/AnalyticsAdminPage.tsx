import { useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { getAdminToken } from "@/lib/admin-auth";
import { CommunityAnalytics } from "./CommunityAnalytics";

export function AnalyticsAdminPage({ pageTitle }: { pageTitle: string }) {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });

  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);

  if (!unlocked) return <AdminLoginGate pageTitle={pageTitle} onUnlock={() => setUnlocked(true)} />;
  return (
    <AdminShell currentPath="/admin/analytics">
      <CommunityAnalytics />
    </AdminShell>
  );
}
