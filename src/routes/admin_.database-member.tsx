import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getAdminToken, getSupabaseAdminToken } from "@/lib/admin-auth";
import {
  getSupabaseDevRoomsEnvFromVite,
  isSupabaseDevMemberDatabaseEnabled,
} from "@/lib/plp-supabase-dev-config";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { AdminAwareBoundary } from "@/features/admin/member-database/MemberDatabaseBoundary";
import { DatabaseMemberPanel } from "@/features/admin/member-database/DatabaseMemberPanel";

export const Route = createFileRoute("/admin_/database-member")({
  head: () => ({ meta: [{ title: "Database Member — Admin" }] }),
  component: DatabaseMemberRoute,
});

// ---------------------------------------------------------------------------
// Gate
// ---------------------------------------------------------------------------

function DatabaseMemberRoute() {
  const supabaseAdminMode = isSupabaseDevMemberDatabaseEnabled(getSupabaseDevRoomsEnvFromVite());
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return supabaseAdminMode ? getSupabaseAdminToken() !== null : getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () =>
      setUnlocked(supabaseAdminMode ? getSupabaseAdminToken() !== null : getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, [supabaseAdminMode]);
  if (!unlocked)
    return <AdminLoginGate pageTitle="Database Member" onUnlock={() => setUnlocked(true)} />;
  // Route-level containment: any crash inside the panel shows a friendly
  // LOCAL fallback (admin-session errors → "login admin ulang") — never
  // the global "This page didn't load". /admin dashboard + logout stay
  // reachable.
  return (
    <AdminShell currentPath="/admin/database-member">
      <AdminAwareBoundary label="Database Member">
        <DatabaseMemberPanel />
      </AdminAwareBoundary>
    </AdminShell>
  );
}
