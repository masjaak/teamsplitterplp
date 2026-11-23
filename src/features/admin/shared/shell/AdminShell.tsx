import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminSessionExpiredCard, RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { useAdminSessionLifecycle } from "@/lib/admin-session-lifecycle";
import {
  AdminNotificationDataBridge,
  AdminNotificationUnavailable,
  type AdminNotificationCounts,
  useAdminNotificationCounts,
} from "./AdminNotifications";
import { SidebarContent } from "./AdminSidebar";
import { AdminHeaderBoundary } from "./AdminHeader";
import { getAdminRouteCapability } from "@/lib/admin-nav";
import { AdminCapabilityGate } from "./AdminCapabilityGate";
import { getSupabaseAdminToken } from "@/lib/admin-auth";
import {
  getSupabaseDevRoomsEnvFromVite,
  isSupabaseDevPublicReviewsEnabled,
} from "@/lib/plp-supabase-dev-config";
import { isSupabaseAdminRuntime } from "@/lib/plp-supabase-admin";
import {
  getSupabaseDevPendingPublicReviewCount,
  subscribeToSupabaseDevPublicReviewsSignal,
  SUPABASE_DEV_PUBLIC_REVIEW_COUNT_QUERY_KEY,
} from "@/lib/plp-supabase-public-review-admin";

const PAGE_COPY: Record<string, { title: string; subtitle: string }> = {
  "/admin": {
    title: "Dashboard",
    subtitle: "Pantau aktivitas PLP, member, room, dan landing page.",
  },
  "/admin/hermes": {
    title: "Hermes Ops",
    subtitle: "Pantau runtime Hermes dan kontrol fitur operasional.",
  },
  "/admin/analytics": {
    title: "Analytics",
    subtitle: "Pantau sebaran komunitas dan aktivitas member.",
  },
  "/admin/database-member": {
    title: "Database Member",
    subtitle: "Kelola data member, profile, dan export data user.",
  },
  "/admin/member-verification": {
    title: "Verifikasi Member",
    subtitle: "Kurasi dan approve member baru sebelum akses fitur internal dibuka.",
  },
  "/admin/player-badges": {
    title: "Player Badges",
    subtitle: "Kelola badge dan pencapaian player PLP.",
  },
  "/admin/team-management": {
    title: "Team Management",
    subtitle: "Kelola katalog identitas tim dan status penggunaannya.",
  },
  "/admin/tournaments": {
    title: "Tournament Management",
    subtitle: "Kelola participant, format bertahap, standings, bracket, dan match.",
  },
  "/admin/bracket-match": {
    title: "Bracket Match",
    subtitle: "Buka editor bracket untuk room yang sedang dipilih.",
  },
  "/admin/announcements": {
    title: "Announcements",
    subtitle: "Kirim dan pantau announcement komunitas.",
  },
  "/admin/review-approval": {
    title: "Review Approval",
    subtitle: "Moderasi review user sebelum tampil di landing page.",
  },
  "/admin/community-settings": {
    title: "Community Settings",
    subtitle: "Kelola identitas komunitas, konten home, dan showcase.",
  },
  "/admin/landing-assets": {
    title: "Landing Assets",
    subtitle: "Kelola visual landing page dan slot gambar publik.",
  },
  "/admin/admins": {
    title: "Kelola Admin",
    subtitle: "Atur akun admin dan akses operasional.",
  },
  "/admin/inbox": {
    title: "Inbox Admin",
    subtitle: "Pantau notifikasi operasional dan riwayat pekerjaan admin.",
  },
  "/admin/backup": {
    title: "Backup Center",
    subtitle: "Export snapshot data PLP untuk arsip dan audit.",
  },
  "/admin/merch": {
    title: "Merch Management",
    subtitle: "Kelola produk, gambar, status, dan tampilan Merch Pak Login Pak.",
  },
};

type AdminShellProps = {
  currentPath: string;
  selectedRoomCode?: string;
  adminName?: string;
  onLogout?: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
};

export function AdminShell({
  currentPath,
  selectedRoomCode,
  adminName,
  onLogout,
  title,
  subtitle,
  children,
}: AdminShellProps) {
  const { token, revision } = useAdminSessionLifecycle();
  return (
    <AdminShellFrame
      key={token}
      revision={revision}
      currentPath={currentPath}
      selectedRoomCode={selectedRoomCode}
      adminName={adminName}
      onLogout={onLogout}
      title={title}
      subtitle={subtitle}
    >
      {children}
    </AdminShellFrame>
  );
}

function AdminShellFrame({
  revision,
  currentPath,
  selectedRoomCode,
  adminName,
  onLogout,
  title,
  subtitle,
  children,
}: AdminShellProps & { revision: number }) {
  const copy = PAGE_COPY[currentPath] ?? PAGE_COPY["/admin"];
  const capability = getAdminRouteCapability(currentPath);
  const [notifications, setNotifications] = useState<AdminNotificationCounts>({});
  const stagingEnv = getSupabaseDevRoomsEnvFromVite();
  const supabaseAdminPageMode = isSupabaseAdminRuntime(stagingEnv);

  return (
    <main className="min-h-screen overflow-x-hidden bg-[var(--surface-frame)] text-[var(--ink)]">
      {!supabaseAdminPageMode && (
        <RouteErrorBoundary
          key={revision}
          fallback={(retry) => <AdminNotificationUnavailable onRetry={retry} />}
        >
          <AdminNotificationDataBridge currentPath={currentPath} onChange={setNotifications} />
        </RouteErrorBoundary>
      )}
      {currentPath === "/admin/review-approval" &&
        isSupabaseDevPublicReviewsEnabled(stagingEnv) && (
          <SupabaseReviewCountBridge revision={revision} onChange={setNotifications} />
        )}
      <div className="lg:grid lg:min-h-screen lg:grid-cols-[272px_minmax(0,1fr)]">
        <aside className="hidden border-r border-[var(--line)] bg-[var(--surface)] lg:block">
          <div className="sticky top-0 flex h-screen flex-col px-5 py-5">
            <SidebarContent
              currentPath={currentPath}
              selectedRoomCode={selectedRoomCode}
              pendingReviewCount={notifications.pendingReviewCount}
            />
          </div>
        </aside>

        <section className="min-w-0">
          <AdminHeaderBoundary
            key={revision}
            currentPath={currentPath}
            selectedRoomCode={selectedRoomCode}
            adminName={adminName}
            title={title ?? copy.title}
            subtitle={subtitle ?? copy.subtitle}
            onLogout={onLogout}
            notifications={notifications}
          />
          <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 xl:px-10">
            {notifications.adminSessionState === "expired" ? (
              <AdminSessionExpiredCard onRetry={() => setNotifications({})} />
            ) : capability ? (
              <RouteErrorBoundary resetKey={revision} label="Verifikasi kapabilitas admin">
                <AdminCapabilityGate capability={capability}>{children}</AdminCapabilityGate>
              </RouteErrorBoundary>
            ) : (
              children
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function SupabaseReviewCountBridge({
  revision,
  onChange,
}: {
  revision: number;
  onChange: React.Dispatch<React.SetStateAction<AdminNotificationCounts>>;
}) {
  const env = useMemo(() => getSupabaseDevRoomsEnvFromVite(), []);
  const adminToken = getSupabaseAdminToken();
  const queryClient = useQueryClient();
  const { data: pendingReviewCount } = useQuery({
    queryKey: [...SUPABASE_DEV_PUBLIC_REVIEW_COUNT_QUERY_KEY, revision],
    queryFn: () => getSupabaseDevPendingPublicReviewCount(env, adminToken ?? ""),
    enabled: Boolean(adminToken),
    retry: false,
  });

  useEffect(() => {
    if (pendingReviewCount === undefined) return;
    onChange((current) => ({ ...current, pendingReviewCount }));
  }, [onChange, pendingReviewCount]);

  useEffect(() => {
    if (!adminToken) return;
    return subscribeToSupabaseDevPublicReviewsSignal(env, () => {
      void queryClient.invalidateQueries({ queryKey: SUPABASE_DEV_PUBLIC_REVIEW_COUNT_QUERY_KEY });
    });
  }, [adminToken, env, queryClient]);

  useEffect(
    () => () => onChange((current) => ({ ...current, pendingReviewCount: undefined })),
    [onChange],
  );

  return null;
}

export function AdminNav({
  currentPath,
  selectedRoomCode,
  adminName,
}: {
  currentPath: string;
  selectedRoomCode?: string;
  adminName?: string;
}) {
  const { revision } = useAdminSessionLifecycle();
  const env = getSupabaseDevRoomsEnvFromVite();
  if (isSupabaseAdminRuntime(env)) {
    return (
      <AdminHeaderBoundary
        currentPath={currentPath}
        selectedRoomCode={selectedRoomCode}
        adminName={adminName}
        title={PAGE_COPY[currentPath]?.title ?? "Admin"}
        subtitle={PAGE_COPY[currentPath]?.subtitle ?? "Pak Login Pak admin tools."}
        notifications={{}}
      />
    );
  }
  return (
    <AdminNavWithNotifications
      key={revision}
      currentPath={currentPath}
      adminName={adminName}
      selectedRoomCode={selectedRoomCode}
    />
  );
}

function AdminNavWithNotifications({
  currentPath,
  selectedRoomCode,
  adminName,
}: {
  currentPath: string;
  selectedRoomCode?: string;
  adminName?: string;
}) {
  const notifications = useAdminNotificationCounts(currentPath);
  return (
    <AdminHeaderBoundary
      currentPath={currentPath}
      selectedRoomCode={selectedRoomCode}
      adminName={adminName}
      title={PAGE_COPY[currentPath]?.title ?? "Admin"}
      subtitle={PAGE_COPY[currentPath]?.subtitle ?? "Pak Login Pak admin tools."}
      notifications={notifications}
    />
  );
}
