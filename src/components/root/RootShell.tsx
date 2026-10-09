import { ClerkProvider } from "@clerk/tanstack-react-start";
import { HeadContent, Scripts } from "@tanstack/react-router";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { plpClerkLocalization } from "@/lib/clerk-localization";
import {
  buildRouteErrorDiagnostics,
  getAdminSessionState,
  getLastAdminActionContext,
} from "@/lib/admin-runtime";

export function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="min-h-screen">
        <ClerkBootErrorBoundary>
          <ClerkProvider telemetry={false} localization={plpClerkLocalization}>
            {children}
            <Scripts />
          </ClerkProvider>
        </ClerkBootErrorBoundary>
      </body>
    </html>
  );
}

class ClerkBootErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const session = getAdminSessionState();
    console.error(
      "[ClerkBootErrorBoundary] initialization failed",
      buildRouteErrorDiagnostics({
        error,
        componentStack: info.componentStack ?? undefined,
        adminSessionPresent: session.present,
        adminSessionValid: session.valid,
        actionContext: getLastAdminActionContext(),
      }),
    );
  }

  render() {
    return this.state.failed ? <ClerkBootErrorScreen /> : this.props.children;
  }
}

export function ClerkBootErrorScreen() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--surface-frame)] px-4">
      <section className="soft-card w-full max-w-md p-7 text-center shadow-xl">
        <h1 className="text-lg font-bold text-[var(--ink)]">Sesi login belum berhasil dimuat.</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Coba muat ulang halaman atau buka kembali lewat pakloginpak.web.id.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="soft-button-primary mt-6 w-full"
        >
          Coba Lagi
        </button>
      </section>
    </main>
  );
}
