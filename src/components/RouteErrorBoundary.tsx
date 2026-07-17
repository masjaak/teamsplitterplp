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

import { Component, Fragment, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { Link } from "@tanstack/react-router";

type Props = {
  children: ReactNode;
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

type State = { hasError: boolean; retryKey: number };

export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, retryKey: 0 };

  static getDerivedStateFromError(): Pick<State, "hasError"> {
    return { hasError: true };
  }

  componentDidCatch() {
    // Keep diagnostics generic; raw backend errors and IDs stay private.
    // eslint-disable-next-line no-console
    console.error("[RouteErrorBoundary] render failed");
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
