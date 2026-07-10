import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { LandingContentAdminSection } from "@/features/admin/landing/LandingContentAdminSection";
import { getAdminToken } from "@/lib/admin-auth";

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

export type LandingContentView = "landing-assets" | "review-approval";

export function LandingContentRoutePanel({
  view,
  currentPath,
}: {
  view: LandingContentView;
  currentPath: string;
}) {
  const navigate = useNavigate();
  const copy =
    view === "landing-assets"
      ? {
          title: "Landing Assets",
          subtitle: "Kelola visual landing page dan slot gambar publik.",
        }
      : {
          title: "Review Approval",
          subtitle: "Moderasi review user sebelum tampil di landing page.",
        };

  return (
    <AdminShell currentPath={currentPath} title={copy.title} subtitle={copy.subtitle}>
      <RouteErrorBoundary>
        <LandingContentAdminSection
          view={view}
          showViewSwitcher={false}
          onViewChange={(nextView) => {
            void navigate({
              to: nextView === "landing-assets" ? "/admin/landing-assets" : "/admin/review-approval",
            });
          }}
        />
      </RouteErrorBoundary>
    </AdminShell>
  );
}
