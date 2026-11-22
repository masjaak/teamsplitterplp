import { useQuery as useConvexQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useQuery as useTanstackQuery } from "@tanstack/react-query";
import { useAdminSessionLifecycle } from "@/lib/admin-session-lifecycle";
import { hasAdminCapability, type AdminAccessSnapshot } from "@/lib/admin-access-state";
import { getCurrentAdminAccess, getSupabaseAdminToken } from "@/lib/admin-auth";
import {
  getSupabaseDevRoomsEnvFromVite,
  isSupabaseDevMemberDatabaseEnabled,
  isSupabaseDevProfileUpdatesEnabled,
  isSupabaseDevAnalyticsEnabled,
  isSupabaseDevPublicReviewsEnabled,
} from "@/lib/plp-supabase-dev-config";

export function AdminCapabilityGate({
  capability,
  children,
}: {
  capability: string;
  children: React.ReactNode;
}) {
  const env = getSupabaseDevRoomsEnvFromVite();
  const supabaseMode =
    isSupabaseDevMemberDatabaseEnabled(env) ||
    (capability === "member_review" && isSupabaseDevProfileUpdatesEnabled(env)) ||
    (capability === "dashboard" && isSupabaseDevAnalyticsEnabled(env)) ||
    (capability === "review_approval" && isSupabaseDevPublicReviewsEnabled(env));
  return supabaseMode ? (
    <SupabaseAdminCapabilityGate capability={capability}>{children}</SupabaseAdminCapabilityGate>
  ) : (
    <ConvexAdminCapabilityGate capability={capability}>{children}</ConvexAdminCapabilityGate>
  );
}

function ConvexAdminCapabilityGate({
  capability,
  children,
}: {
  capability: string;
  children: React.ReactNode;
}) {
  const { token } = useAdminSessionLifecycle();
  const access = useConvexQuery(
    anyApi.auth.getCurrentAdminAccess,
    token ? { adminToken: token } : "skip",
  ) as AdminAccessSnapshot | null | undefined;

  if (!token || access === undefined) return <AdminAccessLoading />;
  if (!hasAdminCapability(access, capability)) return <AdminAccessDenied />;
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
  const supabaseToken = getSupabaseAdminToken();
  const access = useTanstackQuery({
    queryKey: ["plp", "supabase-dev", "admin-access", revision],
    queryFn: () => getCurrentAdminAccess(),
    enabled: Boolean(supabaseToken),
    retry: false,
  });

  if (!token || !supabaseToken || access.isPending) return <AdminAccessLoading />;
  if (access.error) throw access.error;
  if (!hasAdminCapability(access.data, capability)) return <AdminAccessDenied />;
  return children;
}

function AdminAccessLoading() {
  return (
    <p role="status" className="text-sm text-[var(--ink-muted)]">
      Memeriksa akses admin…
    </p>
  );
}

function AdminAccessDenied() {
  return (
    <div role="alert" className="soft-card p-5">
      <h1 className="text-lg font-semibold">Akses Admin terbatas</h1>
      <p className="mt-2 text-sm text-[var(--ink-muted)]">
        Akun ini tidak memiliki kapabilitas yang diperlukan untuk halaman ini.
      </p>
    </div>
  );
}
