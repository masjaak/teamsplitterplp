import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { ADMIN_ACCESS_CHANGED_EVENT } from "@/lib/admin-auth";
import { useAdminSessionLifecycle } from "@/lib/admin-session-lifecycle";
import { AdminRecoveryPage } from "@/features/admin/recovery/AdminRecoveryPage";

// Admin modules not yet served by plp-admin: keep the canonical login and shell,
// but never mount their route components (they still call disabled Convex).
export function SupabaseAdminPendingRoute({ pathname }: { pathname: string }) {
  const { token } = useAdminSessionLifecycle();
  if (!token) {
    return (
      <AdminLoginGate
        pageTitle="Admin"
        onUnlock={() => window.dispatchEvent(new Event(ADMIN_ACCESS_CHANGED_EVENT))}
      />
    );
  }
  return (
    <AdminShell currentPath={pathname}>
      {pathname === "/admin/member-verification" ? (
        // Supabase member-review queue, manual approve, profile updates and claims.
        <AdminRecoveryPage adminToken={token} />
      ) : (
        <div role="status" className="soft-card p-5">
          <h1 className="text-lg font-semibold">Modul sedang dipindahkan ke backend baru</h1>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            Data modul ini aman. Halaman ini aktif lagi setelah migrasinya selesai diverifikasi.
          </p>
        </div>
      )}
    </AdminShell>
  );
}
