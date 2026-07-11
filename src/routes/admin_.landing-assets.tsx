import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Component, useEffect, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { LandingContentAdminSection } from "@/features/admin/landing/LandingContentAdminSection";
import { getAdminToken } from "@/lib/admin-auth";

export const Route = createFileRoute("/admin_/landing-assets")({
  head: () => ({ meta: [{ title: "Landing Assets — Admin" }] }),
  component: AdminLandingAssetsRoute,
});

interface BoundaryProps {
  children: ReactNode;
}
interface BoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
}

class LandingAssetsBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false, error: null, errorInfo: null };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    this.setState({ error, errorInfo });
    // eslint-disable-next-line no-console
    console.error("[LandingAssetsBoundary] error message:", error.message);
    // eslint-disable-next-line no-console
    console.error("[LandingAssetsBoundary] stack:", error.stack);
    // eslint-disable-next-line no-console
    console.error("[LandingAssetsBoundary] component stack:", errorInfo.componentStack);
    // eslint-disable-next-line no-console
    console.error("[LandingAssetsBoundary] current route:", window.location.pathname);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="page-shell calm">
          <div className="page-frame mx-auto max-w-md py-12">
            <div className="soft-card flex flex-col items-center gap-4 p-8 text-center">
              <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-frame)] text-[var(--ink-muted)]">
                <RefreshCw className="h-7 w-7" aria-hidden />
              </div>
              <div>
                <p className="text-base font-bold text-[var(--ink)]">
                  Halaman ini lagi ada kendala
                </p>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  Fiturnya mungkin lagi disiapin Pak. Coba lagi sebentar, atau pindah ke menu lain
                  di bawah.
                </p>
              </div>
              <button
                type="button"
                onClick={this.handleRetry}
                className="soft-button-secondary inline-flex items-center gap-2"
              >
                <RefreshCw className="h-4 w-4" /> Coba lagi
              </button>
            </div>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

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
      <LandingAssetsBoundary>
        <LandingContentAdminSection
          view={view}
          showViewSwitcher={false}
          onViewChange={(nextView) => {
            void navigate({
              to:
                nextView === "landing-assets" ? "/admin/landing-assets" : "/admin/review-approval",
            });
          }}
        />
      </LandingAssetsBoundary>
    </AdminShell>
  );
}
