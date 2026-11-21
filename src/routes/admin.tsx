import { createFileRoute } from "@tanstack/react-router";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { ADMIN_ACCESS_CHANGED_EVENT, getSupabaseAdminToken } from "@/lib/admin-auth";
import { useAdminSessionLifecycle } from "@/lib/admin-session-lifecycle";
import {
  getSupabaseDevRoomsEnvFromVite,
  isSupabaseDevAnalyticsEnabled,
} from "@/lib/plp-supabase-dev-config";
import { DashboardPage } from "@/features/admin/dashboard/DashboardPage";
import { AdminDashboardWidgets } from "@/features/admin/shared/overview/AdminDashboardWidgets";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin — Pak Login Pak" },
      { name: "description", content: "Ringkasan operasional admin Pak Login Pak." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminDashboardRoute,
});

function AdminDashboardRoute() {
  const { token: adminToken } = useAdminSessionLifecycle();
  const supabaseAnalyticsEnabled = isSupabaseDevAnalyticsEnabled(getSupabaseDevRoomsEnvFromVite());
  const loginGate = (
    <AdminLoginGate
      pageTitle="Dashboard"
      onUnlock={() => {
        window.dispatchEvent(new Event(ADMIN_ACCESS_CHANGED_EVENT));
      }}
    />
  );
  if (supabaseAnalyticsEnabled) {
    if (!getSupabaseAdminToken()) return loginGate;
    return (
      <AdminShell currentPath="/admin">
        <AdminDashboardWidgets />
      </AdminShell>
    );
  }
  if (!adminToken) return loginGate;
  return (
    <AdminShell currentPath="/admin">
      <DashboardPage adminToken={adminToken} />
    </AdminShell>
  );
}
