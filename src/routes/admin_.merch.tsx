import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { getAdminToken } from "@/lib/admin-auth";
import { MerchBoundary, MerchContent } from "@/features/admin/merch/MerchAdminSection";

export const Route = createFileRoute("/admin_/merch")({
  head: () => ({ meta: [{ title: "Merch Management — Admin" }] }),
  component: AdminMerchRoute,
});

// ---------------------------------------------------------------------------
// Main Route
// ---------------------------------------------------------------------------

function AdminMerchRoute() {
  const [unlocked, setUnlocked] = useState(() => getAdminToken() !== null);
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);

  if (!unlocked) {
    return (
      <AdminLoginGate
        pageTitle="Merch Management"
        onUnlock={() => setUnlocked(true)}
      />
    );
  }

  return (
    <AdminShell currentPath="/admin/merch">
      <MerchBoundary>
        <MerchContent />
      </MerchBoundary>
    </AdminShell>
  );
}
