import { createFileRoute } from "@tanstack/react-router";
import { Component, useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { MemberVerificationAdminSection } from "@/features/admin/member-verification/MemberVerificationAdminSection";
import { getAdminToken } from "@/lib/admin-auth";

export const Route = createFileRoute("/admin_/member-verification")({
  head: () => ({ meta: [{ title: "Verifikasi Member - Admin" }] }),
  component: AdminMemberVerificationRoute,
});

function AdminMemberVerificationRoute() {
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
        <MemberVerificationAdminSection />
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

  componentDidCatch(error: unknown) {
    console.error("[Member Verification] query/render failed", error);
  }

  render() {
    if (this.state.error == null) return this.props.children;
    return (
      <section className="soft-card p-5 text-sm text-[var(--ink-secondary)]">
        Data verifikasi member gagal dimuat. Cek console atau refresh.
      </section>
    );
  }
}
