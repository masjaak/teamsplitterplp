import { createFileRoute } from "@tanstack/react-router";
import { Component } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { AdminSessionExpiredCard, AdminTransientErrorCard } from "@/components/RouteErrorBoundary";
import { MemberVerificationAdminSection } from "@/features/admin/member-verification/MemberVerificationAdminSection";
import { SupabaseProfileUpdateReviewSection } from "@/features/admin/member-verification/SupabaseProfileUpdateReviewSection";
import {
  getLatestMemberVerificationDebugState,
  MEMBER_VERIFICATION_ERROR_MESSAGE,
} from "@/features/admin/member-verification/memberVerificationState";
import type { SectionId } from "@/features/admin/member-verification/memberVerificationState";
import { ADMIN_ACCESS_CHANGED_EVENT } from "@/lib/admin-auth";
import {
  getSupabaseDevRoomsEnvFromVite,
  isSupabaseDevProfileUpdatesEnabled,
} from "@/lib/plp-supabase-dev-config";
import { useAdminSessionLifecycle } from "@/lib/admin-session-lifecycle";
import {
  buildRouteErrorDiagnostics,
  classifyAdminError,
  getAdminSessionState,
  getLastAdminActionContext,
} from "@/lib/admin-runtime";

export const Route = createFileRoute("/admin_/member-verification")({
  head: () => ({ meta: [{ title: "Verifikasi Member - Admin" }] }),
  validateSearch: (search: Record<string, unknown>) => ({
    section:
      typeof search.section === "string" &&
      [
        "update",
        "pending",
        "updates",
        "needs",
        "verified",
        "rejected",
        "banned",
        "diagnostics",
      ].includes(search.section)
        ? (search.section as SectionId)
        : undefined,
    view: search.view === "claims" ? ("claims" as const) : undefined,
    claimId:
      typeof search.claimId === "string" && /^[A-Za-z0-9_-]{10,80}$/.test(search.claimId)
        ? search.claimId
        : undefined,
  }),
  component: AdminMemberVerificationRoute,
});

function AdminMemberVerificationRoute() {
  const search = Route.useSearch();
  const { token: adminToken } = useAdminSessionLifecycle();
  const supabaseProfileUpdates =
    isSupabaseDevProfileUpdatesEnabled(getSupabaseDevRoomsEnvFromVite()) &&
    (!search.section || search.section === "updates") &&
    search.view !== "claims";
  if (!adminToken)
    return (
      <AdminLoginGate
        pageTitle={supabaseProfileUpdates ? "Profile Updates" : "Verifikasi Member"}
        onUnlock={() => window.dispatchEvent(new Event(ADMIN_ACCESS_CHANGED_EVENT))}
      />
    );
  return (
    <AdminShell currentPath="/admin/member-verification">
      <MemberVerificationErrorBoundary>
        {supabaseProfileUpdates ? (
          <SupabaseProfileUpdateReviewSection />
        ) : (
          <MemberVerificationAdminSection
            initialSection={search.section ?? (search.view === "claims" ? "needs" : undefined)}
            initialInviteView={search.view}
            initialClaimId={search.claimId}
          />
        )}
      </MemberVerificationErrorBoundary>
    </AdminShell>
  );
}

class MemberVerificationErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: unknown }
> {
  state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    const session = getAdminSessionState();
    console.error(
      "[Member Verification] profiles.listMemberVerificationProfiles query/render failed",
      {
        ...buildRouteErrorDiagnostics({
          error,
          componentStack: info.componentStack ?? undefined,
          adminSessionPresent: session.present,
          adminSessionValid: session.valid,
          actionContext: getLastAdminActionContext(),
        }),
        dataState: getLatestMemberVerificationDebugState(),
      },
    );
  }

  render() {
    if (this.state.error == null) return this.props.children;
    const errorKind = classifyAdminError(
      this.state.error,
      typeof navigator === "undefined" ? true : navigator.onLine,
    );
    if (errorKind === "session_expired") {
      return <AdminSessionExpiredCard onRetry={() => this.setState({ error: null })} />;
    }
    if (errorKind === "transient") {
      return <AdminTransientErrorCard onRetry={() => this.setState({ error: null })} />;
    }
    return (
      <section className="soft-card p-5 text-sm text-[var(--ink-secondary)]">
        <p>{MEMBER_VERIFICATION_ERROR_MESSAGE}</p>
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          className="soft-button-secondary mt-3 text-xs"
        >
          Coba Lagi
        </button>
      </section>
    );
  }
}
