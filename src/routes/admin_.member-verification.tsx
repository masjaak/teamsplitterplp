import { createFileRoute } from "@tanstack/react-router";
import { Component, useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { MemberVerificationAdminSection } from "@/features/admin/member-verification/MemberVerificationAdminSection";
import {
  getLatestMemberVerificationDebugState,
  MEMBER_VERIFICATION_ERROR_MESSAGE,
} from "@/features/admin/member-verification/memberVerificationState";
import type { SectionId } from "@/features/admin/member-verification/memberVerificationState";
import { getAdminToken } from "@/lib/admin-auth";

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
    return <AdminLoginGate pageTitle="Verifikasi Member" onUnlock={() => setUnlocked(true)} />;
  return (
    <AdminShell currentPath="/admin/member-verification">
      <MemberVerificationErrorBoundary>
        <MemberVerificationAdminSection
          initialSection={search.section ?? (search.view === "claims" ? "needs" : undefined)}
          initialInviteView={search.view}
          initialClaimId={search.claimId}
        />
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
    console.error("[Member Verification] profiles.listMemberVerificationProfiles query/render failed", {
      error,
      stack: error instanceof Error ? error.stack : undefined,
      componentStack: info.componentStack,
      dataState: getLatestMemberVerificationDebugState(),
    });
  }

  render() {
    if (this.state.error == null) return this.props.children;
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
