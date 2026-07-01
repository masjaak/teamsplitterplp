import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminNav } from "@/components/admin/AdminNav";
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

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-6xl py-6">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> Kembali ke Admin
        </Link>

        <div className="mt-4">
          <AdminNav currentPath={currentPath} />
        </div>

        <div className="mt-6">
          <RouteErrorBoundary
            fallback={
              <section className="soft-card mb-6 p-5 sm:p-6">
                <p className="eyebrow">{view === "landing-assets" ? "Settings" : "Komunikasi"}</p>
                <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">
                  {view === "landing-assets" ? "Landing Assets" : "Review Approval"}
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)]">
                  Ada error di panel ini. Refresh halaman atau login ulang kalau sesi admin sudah
                  kedaluwarsa.
                </p>
              </section>
            }
          >
            <LandingContentAdminSection
              view={view}
              onViewChange={(nextView) => {
                void navigate({
                  to:
                    nextView === "landing-assets"
                      ? "/admin/landing-assets"
                      : "/admin/review-approval",
                });
              }}
            />
          </RouteErrorBoundary>
        </div>
      </div>
    </main>
  );
}
