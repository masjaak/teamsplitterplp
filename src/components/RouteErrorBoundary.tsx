// RouteErrorBoundary — catches a render error from the active page
// WITHOUT tearing down the surrounding app shell (MobileShell + bottom
// nav). This sits between the shell and <Outlet>, so when one page
// throws (e.g. a Convex function that isn't deployed to this
// environment yet), the user still sees the nav and can tap away to a
// working tab — instead of the whole app being replaced by the root
// errorComponent.
//
// Standard React class error boundary (the only way to catch render
// errors). Pure-ish: state is a single boolean; reset clears it so the
// user can retry without a full reload.

import { Component, Fragment, type ErrorInfo, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { WarningCircle } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import {
  buildRouteErrorDiagnostics,
  classifyAdminError,
  clearStoredAdminSession,
  getAdminSessionState,
  getLastAdminActionContext,
} from "@/lib/admin-runtime";

type Props = {
  children: ReactNode;
  /** Retry failed reads on session resume without remounting healthy page inputs. */
  resetKey?: string | number;
  /** Optional label shown in the default fallback, e.g. "Halaman Map". */
  label?: string;
  /**
   * Custom fallback rendered on error. Pass `null` for a silent
   * section (renders nothing) — used to wrap non-critical add-on
   * sections so one section's backend error can't take down the whole
   * page. When omitted, the default full-card fallback is shown.
   */
  fallback?: ReactNode | ((retry: () => void) => ReactNode);
};

type State = { hasError: boolean; retryKey: number; error?: unknown };

export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, retryKey: 0 };

  static getDerivedStateFromError(error: unknown): Pick<State, "hasError" | "error"> {
    return { hasError: true, error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    const session = getAdminSessionState();

    console.error(
      "[RouteErrorBoundary] render failed",
      buildRouteErrorDiagnostics({
        error,
        componentStack: info.componentStack ?? undefined,
        adminSessionPresent: session.present,
        adminSessionValid: session.valid,
        actionContext: getLastAdminActionContext(),
      }),
    );
  }

  componentDidUpdate(previousProps: Props) {
    if (previousProps.resetKey !== this.props.resetKey) this.handleRetry();
  }

  private handleRetry = () => {
    if (!this.state.hasError) return;
    this.setState(({ retryKey }) => ({ hasError: false, retryKey: retryKey + 1 }));
  };

  render() {
    if (!this.state.hasError) {
      return <Fragment key={this.state.retryKey}>{this.props.children}</Fragment>;
    }

    // Custom fallback (incl. `null` for silent sections) takes priority.
    if (typeof this.props.fallback === "function") return this.props.fallback(this.handleRetry);
    if (this.props.fallback !== undefined) return this.props.fallback;

    const errorKind = classifyAdminError(
      this.state.error,
      typeof navigator === "undefined" ? true : navigator.onLine,
    );
    const isAdminRoute =
      typeof window !== "undefined" && window.location.pathname.startsWith("/admin");
    if (isAdminRoute && this.state.error !== undefined && errorKind === "session_expired") {
      return <AdminSessionExpiredCard onRetry={this.handleRetry} />;
    }
    if (isAdminRoute && this.state.error !== undefined && errorKind === "transient") {
      return <AdminTransientErrorCard onRetry={this.handleRetry} />;
    }

    if (!isAdminRoute) {
      return memberRouteErrorCard(this.props.label, this.handleRetry);
    }

    return (
      <main className="page-shell calm">
        <div className="page-frame mx-auto max-w-md py-12">
          <div className="soft-card flex flex-col items-center gap-4 p-8 text-center">
            <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-frame)] text-[var(--ink-muted)]">
              <RefreshCw className="h-7 w-7" aria-hidden />
            </div>
            <div>
              <p className="text-base font-bold text-[var(--ink)]">
                {this.props.label ?? "Halaman ini"} lagi ada kendala
              </p>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Fiturnya mungkin lagi disiapin Pak. Coba lagi sebentar, atau pindah ke menu lain di
                bawah.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={this.handleRetry}
                className="soft-button-secondary inline-flex items-center gap-2"
              >
                <RefreshCw className="h-4 w-4" /> Coba Lagi
              </button>
              <Link to="/home" className="soft-button-secondary inline-flex items-center">
                Kembali ke Home
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }
}

// Member routes render inside MobileShell: Pen feedback/error (a6cRM) so the nav stays usable.
// Plain function (not a component) so the fallback tree stays inspectable in tests.
function memberRouteErrorCard(label: string | undefined, onRetry: () => void) {
  return (
    <main className="plp-m-page">
      <section className="plp-m-inbox-state plp-m-inbox-state--error" role="alert">
        <WarningCircle size={28} aria-hidden />
        <h1 className="plp-m-section-title">{label ?? "Halaman ini"} lagi ada kendala</h1>
        <p className="plp-m-body-secondary">
          Fiturnya mungkin lagi disiapin Pak. Coba lagi sebentar, atau pindah ke menu lain.
        </p>
        <div className="plp-m-status-actions">
          <button type="button" onClick={onRetry} className="plp-m-btn">
            Coba Lagi
          </button>
          <Link to="/home" className="plp-m-btn plp-m-btn--secondary">
            Kembali ke Home
          </Link>
        </div>
      </section>
    </main>
  );
}

export function AdminSessionExpiredCard({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="soft-card mx-auto my-8 max-w-xl p-6 text-sm text-[var(--ink-secondary)]">
      <p className="font-semibold text-[var(--ink)]">Sesi Admin berakhir. Silakan login kembali.</p>
      <p className="mt-1">Sesi ini sudah tidak dapat digunakan untuk memuat data Admin.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          to="/admin"
          onClick={clearStoredAdminSession}
          className="soft-button-primary inline-flex items-center"
        >
          Login Admin
        </Link>
        <button type="button" onClick={onRetry} className="soft-button-secondary">
          Coba Lagi
        </button>
      </div>
    </section>
  );
}

export function AdminTransientErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="soft-card mx-auto my-8 max-w-xl p-6 text-sm text-[var(--ink-secondary)]">
      <p className="font-semibold text-[var(--ink)]">Koneksi Admin sedang disambungkan kembali.</p>
      <p className="mt-1">Data akan pulih otomatis setelah koneksi kembali.</p>
      <button type="button" onClick={onRetry} className="soft-button-secondary mt-4">
        Coba Lagi
      </button>
    </section>
  );
}
