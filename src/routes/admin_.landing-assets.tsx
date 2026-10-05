import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { getAdminToken } from "@/lib/admin-auth";
import { LandingContentRoutePanel } from "@/features/admin/landing/LandingContentRoutePanel";

export const Route = createFileRoute("/admin_/landing-assets")({
  head: () => ({ meta: [{ title: "Landing Assets — Admin" }] }),
  component: AdminLandingAssetsRoute,
});

function AdminLandingAssetsRoute() {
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
    return <AdminLoginGate pageTitle="Landing Assets" onUnlock={() => setUnlocked(true)} />;
  return <LandingContentRoutePanel view="landing-assets" currentPath="/admin/landing-assets" />;
}
