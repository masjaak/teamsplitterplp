import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { getCurrentAdminAccess } from "@/lib/admin-auth";
import { useAdminSessionLifecycle } from "@/lib/admin-session-lifecycle";
import { hasAdminCapability, type AdminAccessSnapshot } from "@/lib/admin-access-state";
import { getSupabaseDevRoomsEnvFromVite } from "@/lib/plp-supabase-dev-config";
import { isSupabaseAdminShellRuntime } from "@/lib/plp-supabase-admin";

export function AdminCapabilityGate({
  capability,
  currentPath,
  children,
}: {
  capability: string;
  currentPath?: string;
  children: React.ReactNode;
}) {
  if (isSupabaseAdminShellRuntime(getSupabaseDevRoomsEnvFromVite(), currentPath ?? "")) {
    return (
      <SupabaseAdminCapabilityGate capability={capability}>{children}</SupabaseAdminCapabilityGate>
    );
  }
  return <ConvexAdminCapabilityGate capability={capability}>{children}</ConvexAdminCapabilityGate>;
}

function ConvexAdminCapabilityGate({
  capability,
  children,
}: {
  capability: string;
  children: React.ReactNode;
}) {
  const { token } = useAdminSessionLifecycle();
  const access = useQuery(
    anyApi.auth.getCurrentAdminAccess,
    token ? { adminToken: token } : "skip",
  ) as AdminAccessSnapshot | null | undefined;

  if (!token || access === undefined) {
    return (
      <p role="status" className="text-sm text-[var(--ink-muted)]">
        Memeriksa akses admin…
      </p>
    );
  }
  if (!hasAdminCapability(access, capability)) {
    return (
      <div role="alert" className="soft-card p-5">
        <h1 className="text-lg font-semibold">Akses Admin terbatas</h1>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          Akun ini tidak memiliki kapabilitas yang diperlukan untuk halaman ini.
        </p>
      </div>
    );
  }
  return children;
}

function SupabaseAdminCapabilityGate({
  capability,
  children,
}: {
  capability: string;
  children: React.ReactNode;
}) {
  const { token, revision } = useAdminSessionLifecycle();
  const [access, setAccess] = useState<AdminAccessSnapshot | null>();

  useEffect(() => {
    if (!token) {
      setAccess(null);
      return;
    }
    let active = true;
    setAccess(undefined);
    void getCurrentAdminAccess()
      .then((current) => active && setAccess(current))
      .catch(() => active && setAccess(null));
    return () => {
      active = false;
    };
  }, [revision, token]);

  if (!token || access === undefined) {
    return (
      <p role="status" className="text-sm text-[var(--ink-muted)]">
        Memeriksa akses admin…
      </p>
    );
  }
  if (!hasAdminCapability(access, capability)) {
    return (
      <div role="alert" className="soft-card p-5">
        <h1 className="text-lg font-semibold">Akses Admin terbatas</h1>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          Akun ini tidak memiliki kapabilitas yang diperlukan untuk halaman ini.
        </p>
      </div>
    );
  }
  return children;
}
