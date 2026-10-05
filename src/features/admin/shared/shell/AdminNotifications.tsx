import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { api } from "../../../../../convex/_generated/api";
import { Bell, ImageIcon, Inbox } from "lucide-react";
import { useEffect, useMemo } from "react";
import { adminLandingHealthArgs } from "@/lib/phase4a-query-activation";
import { hasAdminCapability, type AdminAccessSnapshot } from "@/lib/admin-access-state";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAdminSessionLifecycle } from "@/lib/admin-session-lifecycle";

export function useHydratedAdminToken() {
  return useAdminSessionLifecycle().token;
}

export type AdminNotificationCounts = {
  adminSessionState?: "checking" | "valid" | "expired";
  pendingReviewCount?: number;
  landingHealth?: { emptyRequiredSlots: number; emptySlots: number };
  adminInboxUnread?: number;
  adminInboxToken?: string;
};

export function useAdminNotificationCounts(currentPath: string): AdminNotificationCounts {
  const adminToken = useHydratedAdminToken();
  const access = useQuery(
    anyApi.auth.getCurrentAdminAccess,
    adminToken ? { adminToken } : "skip",
  ) as AdminAccessSnapshot | null | undefined;
  const adminSessionState = !adminToken
    ? "checking"
    : access === undefined
      ? "checking"
      : access === null
        ? "expired"
        : "valid";
  const activeAdminToken = access?.status === "active" ? adminToken : null;
  const pendingReviewCount = useQuery(
    anyApi.publicReviews.pendingCount,
    activeAdminToken && hasAdminCapability(access, "review_approval")
      ? { adminToken: activeAdminToken }
      : "skip",
  ) as number | undefined;
  const landingHealth = useQuery(
    api.landingAssets.health,
    adminLandingHealthArgs({ adminToken: activeAdminToken, currentPath }),
  );
  const adminInboxUnread = useQuery(
    anyApi.notifications.adminUnreadSummary,
    activeAdminToken ? { adminToken: activeAdminToken } : "skip",
  ) as { count: number } | undefined;
  return useMemo(
    () => ({
      adminSessionState,
      pendingReviewCount,
      landingHealth,
      adminInboxUnread: adminInboxUnread?.count,
      adminInboxToken: activeAdminToken ?? undefined,
    }),
    [
      activeAdminToken,
      adminInboxUnread?.count,
      adminSessionState,
      landingHealth,
      pendingReviewCount,
    ],
  );
}

export function AdminNotificationDataBridge({
  currentPath,
  onChange,
}: {
  currentPath: string;
  onChange: (notifications: AdminNotificationCounts) => void;
}) {
  const notifications = useAdminNotificationCounts(currentPath);
  useEffect(() => {
    onChange(notifications);
  }, [
    onChange,
    notifications.adminSessionState,
    notifications.adminInboxToken,
    notifications.adminInboxUnread,
    notifications.landingHealth,
    notifications.pendingReviewCount,
  ]);
  return null;
}

export function AdminNotificationUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="border-b border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-xs text-[var(--ink-secondary)]">
      <span role="status">Notifikasi Admin sementara tidak tersedia.</span>{" "}
      <button type="button" onClick={onRetry} className="font-bold underline">
        Coba Lagi
      </button>
    </div>
  );
}

export function NotificationButtons({
  landingHealth,
  adminInboxUnread,
  adminInboxToken,
}: AdminNotificationCounts) {
  const landingCount = landingHealth?.emptyRequiredSlots || landingHealth?.emptySlots;
  return (
    <div className="flex items-center gap-2">
      <AdminInboxBell count={adminInboxUnread} adminToken={adminInboxToken} />
      <HeaderIconLink to="/admin/inbox" label="Buka Admin Inbox" icon={Inbox} />
      {landingCount ? (
        <HeaderIconLink
          to="/admin/landing-assets"
          label="Landing Content Alert"
          count={landingCount}
          icon={ImageIcon}
        />
      ) : null}
    </div>
  );
}

export function AdminNotificationButtonsFallback() {
  return (
    <div className="flex items-center gap-2" role="status">
      <HeaderIconLink to="/admin/inbox" label="Admin Inbox" icon={Bell} />
      <HeaderIconLink to="/admin/inbox" label="Buka Admin Inbox" icon={Inbox} />
    </div>
  );
}

type AdminInboxRow = {
  notificationId: string;
  title: string;
  bodyPreview: string;
  readAt: number | null;
  resolvedAt: number | null;
  action: { label: string; target: string } | null;
};

function AdminInboxBell({ count, adminToken }: { count?: number; adminToken?: string }) {
  const rows = useQuery(
    anyApi.notifications.listAdminMine,
    adminToken
      ? {
          adminToken,
          filter: "unread",
          paginationOpts: { numItems: 8, cursor: null },
        }
      : "skip",
  ) as { page: AdminInboxRow[] } | undefined;
  const markRead = useMutation(anyApi.notifications.markAdminRead);

  async function openNotification(row: AdminInboxRow) {
    if (adminToken) {
      await markRead({ adminToken, notificationId: row.notificationId });
    }
    if (row.action?.target) window.location.assign(row.action.target);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink)] transition-colors hover:border-[var(--ink-muted)]"
          title="Admin Inbox"
          aria-label={count && count > 0 ? `Admin Inbox: ${count}` : "Admin Inbox"}
        >
          <Bell className="h-4 w-4" />
          {count && count > 0 ? (
            <span className="absolute -right-1 -top-1 inline-flex min-w-5 justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
              {count > 99 ? "99+" : count}
            </span>
          ) : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-[min(360px,calc(100vw-2rem))] rounded-2xl border-[var(--line)] bg-[var(--surface)] p-2 shadow-xl"
      >
        <p className="px-3 py-2 text-sm font-bold text-[var(--ink)]">Admin Inbox</p>
        <DropdownMenuSeparator className="bg-[var(--line)]" />
        {rows?.page.length ? (
          rows.page.map((row) => (
            <DropdownMenuItem
              key={row.notificationId}
              onSelect={(event) => {
                event.preventDefault();
                void openNotification(row);
              }}
              className="cursor-pointer items-start gap-2 rounded-xl px-3 py-3 text-left focus:bg-[var(--surface-frame)]"
            >
              <span
                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${row.readAt ? "bg-[var(--line)]" : "bg-amber-500"}`}
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[var(--ink)]">{row.title}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {row.bodyPreview}
                </span>
                {row.action ? (
                  <span className="mt-1 block text-xs font-bold text-[var(--ink)]">
                    {row.action.label}
                  </span>
                ) : null}
              </span>
            </DropdownMenuItem>
          ))
        ) : (
          <p className="px-3 py-4 text-sm text-[var(--ink-muted)]">Tidak ada notifikasi baru.</p>
        )}
        <DropdownMenuSeparator className="bg-[var(--line)]" />
        <DropdownMenuItem asChild className="rounded-xl px-3 py-2 text-sm font-bold">
          <Link to="/admin/inbox">Lihat Semua</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function HeaderIconLink({
  to,
  label,
  count,
  icon: Icon,
}: {
  to: string;
  label: string;
  count?: number;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Link
      to={to}
      className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink)] transition-colors hover:border-[var(--ink-muted)]"
      title={label}
      aria-label={count && count > 0 ? `${label}: ${count}` : label}
    >
      <Icon className="h-4 w-4" />
      {count && count > 0 ? (
        <span className="absolute -right-1 -top-1 inline-flex min-w-5 justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
          {count}
        </span>
      ) : null}
    </Link>
  );
}
