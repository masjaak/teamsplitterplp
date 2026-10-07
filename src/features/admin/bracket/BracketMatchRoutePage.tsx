import { useEffect, useState, type ReactNode } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { AdminCapabilityGate } from "@/features/admin/shared/shell/AdminCapabilityGate";
import { getAdminToken } from "@/lib/admin-auth";

export function BracketMatchRoutePage({ children }: { children: ReactNode }) {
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
    return <AdminLoginGate pageTitle="Bracket Match" onUnlock={() => setUnlocked(true)} />;
  }

  return (
    <RouteErrorBoundary>
      <AdminCapabilityGate capability="bracket_match">{children}</AdminCapabilityGate>
    </RouteErrorBoundary>
  );
}
