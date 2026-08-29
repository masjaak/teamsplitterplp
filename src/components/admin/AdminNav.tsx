import { Link, useNavigate } from "@tanstack/react-router";
import { useUser } from "@clerk/tanstack-react-start";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { api } from "../../../convex/_generated/api";
import {
  BarChart3,
  Bell,
  ChevronDown,
  Crown,
  DatabaseBackup,
  ImageIcon,
  Inbox,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareText,
  RadioTower,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Trophy,
  UserCheck,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AdminSessionExpiredCard, RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { adminLandingHealthArgs } from "@/lib/phase4a-query-activation";
import {
  effectiveAdminRoleLabel,
  resolveEffectiveAdminAccess,
  resolveEffectiveAdminCapabilities,
  type AdminAccessSnapshot,
  type EffectiveAdminCapabilities,
} from "@/lib/admin-access-state";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ADMIN_ACCESS_CHANGED_EVENT, getAdminToken, logoutAdmin } from "@/lib/admin-auth";
import {
  ADMIN_NAV_GROUPS,
  filterNavGroupsByCapabilities,
  isAdminNavItemActiveWithAliases,
  resolveAdminNavHref,
  type AdminNavItem,
} from "@/lib/admin-nav";
import { useAdminSessionLifecycle } from "@/lib/admin-session-lifecycle";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  BarChart3,
  Users,
  Crown,
  Shield,
  Trophy,
  Megaphone,
  Settings,
  ShieldCheck,
  DatabaseBackup,
  MessageSquareText,
  ImageIcon,
  UserCheck,
  ShoppingBag,
  RadioTower,
};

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
  const { revision } = useAdminSessionLifecycle();
  return (
    <AdminShellFrame
      key={revision}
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
  currentPath,
  selectedRoomCode,
  adminName,
  onLogout,
  title,
  subtitle,
  children,
}: AdminShellProps) {
  const copy = PAGE_COPY[currentPath] ?? PAGE_COPY["/admin"];
  const [notifications, setNotifications] = useState<AdminNotificationCounts>({});

  return (
    <main className="min-h-screen overflow-x-hidden bg-[var(--surface-frame)] text-[var(--ink)]">
      <RouteErrorBoundary fallback={(retry) => <AdminNotificationUnavailable onRetry={retry} />}>
        <AdminNotificationDataBridge currentPath={currentPath} onChange={setNotifications} />
      </RouteErrorBoundary>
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
            ) : (
              children
            )}
          </div>
        </section>
      </div>
    </main>
  );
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

function useHydratedAdminToken() {
  return useAdminSessionLifecycle().token;
}

type AdminNotificationCounts = {
  adminSessionState?: "checking" | "valid" | "expired";
  pendingReviewCount?: number;
  landingHealth?: { emptyRequiredSlots: number; emptySlots: number };
  adminInboxUnread?: number;
  adminInboxToken?: string;
};

function useAdminNotificationCounts(currentPath: string): AdminNotificationCounts {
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
    activeAdminToken ? { adminToken: activeAdminToken } : "skip",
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

function AdminNotificationDataBridge({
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

function AdminNotificationUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="border-b border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-xs text-[var(--ink-secondary)]">
      <span role="status">Notifikasi Admin sementara tidak tersedia.</span>{" "}
      <button type="button" onClick={onRetry} className="font-bold underline">
        Coba Lagi
      </button>
    </div>
  );
}

function AdminHeaderBoundary(props: {
  currentPath: string;
  selectedRoomCode?: string;
  adminName?: string;
  title: string;
  subtitle: string;
  onLogout?: () => void;
  notifications: AdminNotificationCounts;
}) {
  return (
    <RouteErrorBoundary label="Header Admin">
      <AdminHeader {...props} />
    </RouteErrorBoundary>
  );
}

function AdminHeader({
  currentPath,
  selectedRoomCode,
  adminName,
  title,
  subtitle,
  onLogout,
  notifications,
}: {
  currentPath: string;
  selectedRoomCode?: string;
  adminName?: string;
  title: string;
  subtitle: string;
  onLogout?: () => void;
  notifications: AdminNotificationCounts;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const adminToken = useHydratedAdminToken();
  const { user } = useUser();
  const currentAdmin = useQuery(
    anyApi.auth.getCurrentAdmin,
    adminToken ? { adminToken } : "skip",
  ) as { _id: string; username: string; label: string } | null | undefined;
  const currentAdminAccess = useQuery(
    anyApi.auth.getCurrentAdminAccess,
    adminToken ? { adminToken } : "skip",
  ) as AdminAccessSnapshot | null | undefined;
  const effectiveAccess = resolveEffectiveAdminAccess(currentAdminAccess);
  const roleLabel = effectiveAdminRoleLabel(currentAdminAccess);
  const navCapabilities = effectiveAccess.capabilities;
  const displayName =
    adminName?.trim() ||
    currentAdmin?.label?.trim() ||
    currentAdmin?.username?.trim() ||
    user?.fullName?.trim() ||
    user?.username?.trim() ||
    user?.firstName?.trim() ||
    "Admin";

  async function signOut() {
    await logoutAdmin();
    onLogout?.();
    if (!onLogout) void navigate({ to: "/admin" });
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-4 px-4 py-4 sm:px-6 lg:px-8 xl:px-10">
        <div className="flex items-center gap-3">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink)] lg:hidden"
                aria-label="Buka menu admin"
              >
                <Menu className="h-5 w-5" />
              </button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[300px] max-w-[86vw] bg-[var(--surface)] p-0">
              <SheetTitle className="sr-only">Admin navigation</SheetTitle>
              <div className="h-full overflow-y-auto px-5 py-6">
                <SidebarContent
                  currentPath={currentPath}
                  selectedRoomCode={selectedRoomCode}
                  onNavigate={() => setMobileOpen(false)}
                  pendingReviewCount={notifications.pendingReviewCount}
                />
              </div>
            </SheetContent>
          </Sheet>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[24px] font-bold leading-tight text-[var(--ink)] sm:text-[28px]">
              {title}
            </h1>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[var(--ink-secondary)]">
              {subtitle}
            </p>
          </div>

          <div className="hidden items-center gap-2 md:flex">
            <RouteErrorBoundary fallback={<AdminSearchUnavailable />}>
              <AdminSearch
                selectedRoomCode={selectedRoomCode}
                enabled={currentAdminAccess?.status === "active"}
                myCapabilities={navCapabilities}
              />
            </RouteErrorBoundary>
            <RouteErrorBoundary fallback={<AdminNotificationButtonsFallback />}>
              <NotificationButtons {...notifications} />
            </RouteErrorBoundary>
            <ProfileDropdown
              displayName={displayName}
              roleLabel={roleLabel}
              imageUrl={user?.imageUrl}
              onLogout={signOut}
            />
          </div>
        </div>

        <div className="grid gap-2 md:hidden">
          <RouteErrorBoundary fallback={<AdminSearchUnavailable />}>
            <AdminSearch
              selectedRoomCode={selectedRoomCode}
              enabled={currentAdminAccess?.status === "active"}
              myCapabilities={navCapabilities}
            />
          </RouteErrorBoundary>
          <div className="flex items-center justify-between gap-2">
            <RouteErrorBoundary fallback={<AdminNotificationButtonsFallback />}>
              <NotificationButtons {...notifications} />
            </RouteErrorBoundary>
            <ProfileDropdown
              displayName={displayName}
              roleLabel={roleLabel}
              imageUrl={user?.imageUrl}
              onLogout={signOut}
            />
          </div>
        </div>
      </div>
    </header>
  );
}

function SidebarContent({
  currentPath,
  selectedRoomCode,
  onNavigate,
  pendingReviewCount,
}: {
  currentPath: string;
  selectedRoomCode?: string;
  onNavigate?: () => void;
  pendingReviewCount?: number;
}) {
  const navigate = useNavigate();
  const [myCapabilities, setMyCapabilities] = useState<EffectiveAdminCapabilities>([]);

  useEffect(() => {
    let alive = true;
    const syncCapabilities = () => {
      const token = getAdminToken();
      if (!token) {
        setMyCapabilities([]);
        return;
      }
      import("@/lib/admin-auth")
        .then((mod) => mod.getCurrentAdminAccess())
        .then((access) => {
          if (!alive) return;
          const capabilities = resolveEffectiveAdminCapabilities(access);
          setMyCapabilities(
            capabilities === undefined
              ? []
              : capabilities === "all"
                ? capabilities
                : capabilities.filter((capability) => capability !== "admin_management"),
          );
        })
        .catch(() => alive && setMyCapabilities([]));
    };
    syncCapabilities();
    window.addEventListener(ADMIN_ACCESS_CHANGED_EVENT, syncCapabilities);
    return () => {
      alive = false;
      window.removeEventListener(ADMIN_ACCESS_CHANGED_EVENT, syncCapabilities);
    };
  }, []);

  const filteredGroups = filterNavGroupsByCapabilities(ADMIN_NAV_GROUPS, myCapabilities);

  return (
    <div className="flex min-h-full flex-col">
      <button
        type="button"
        onClick={() => {
          onNavigate?.();
          void navigate({ to: "/admin" });
        }}
        className="flex items-center gap-3 text-left"
        aria-label="Pak Login Pak Admin"
      >
        <img
          src="/plp-logo.png"
          alt="Pak Login Pak"
          className="h-9 w-9 rounded-xl object-contain"
        />
        <span className="min-w-0">
          <span className="block truncate text-base font-bold text-[var(--ink)]">
            Pak Login Pak
          </span>
          <span className="block text-xs font-semibold text-[var(--ink-muted)]">
            Admin Dashboard
          </span>
        </span>
      </button>

      <nav className="mt-5 space-y-4" aria-label="Admin sidebar navigation">
        {filteredGroups.map((group) => {
          const items = group.items
            .map((item) => ({ item, href: resolveAdminNavHref(item, selectedRoomCode) }))
            .filter((entry): entry is { item: AdminNavItem; href: string } => entry.href !== null);
          if (items.length === 0) return null;
          return (
            <div key={group.id}>
              <p className="px-3 text-[11px] font-bold tracking-wider text-[var(--ink-muted)] uppercase">
                {group.label}
              </p>
              <div className="mt-1.5 space-y-1">
                {items.map(({ item, href }) => (
                  <SidebarItem
                    key={item.href}
                    item={item}
                    href={href}
                    active={isAdminNavItemActiveWithAliases(item, currentPath)}
                    onNavigate={onNavigate}
                    pendingReviewCount={pendingReviewCount}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </nav>
    </div>
  );
}

function SidebarItem({
  item,
  href,
  active,
  onNavigate,
  pendingReviewCount,
}: {
  item: AdminNavItem;
  href: string;
  active: boolean;
  onNavigate?: () => void;
  pendingReviewCount?: number;
}) {
  const Icon = item.icon ? ICONS[item.icon] : null;
  return (
    <Link
      to={href}
      onClick={onNavigate}
      className={
        "group flex min-h-10 items-center gap-2.5 rounded-xl px-3 text-sm font-semibold transition-colors " +
        (active
          ? "bg-[var(--ink)] text-[var(--surface)] shadow-sm"
          : "text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]")
      }
      title={item.description}
      aria-current={active ? "page" : undefined}
    >
      {Icon ? (
        <Icon
          className={
            "h-4 w-4 shrink-0 " +
            (active
              ? "text-[var(--surface)]"
              : "text-[var(--ink-muted)] group-hover:text-[var(--ink)]")
          }
        />
      ) : null}
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.badge === "pendingReviews" ? (
        <RouteErrorBoundary fallback={null}>
          <PendingReviewBadge active={active} count={pendingReviewCount} />
        </RouteErrorBoundary>
      ) : null}
    </Link>
  );
}

function AdminSearch({
  selectedRoomCode,
  enabled,
  myCapabilities,
}: {
  selectedRoomCode?: string;
  enabled: boolean;
  myCapabilities: EffectiveAdminCapabilities | null | undefined;
}) {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const adminToken = useHydratedAdminToken();
  const normalizedQuery = query.trim().toLowerCase();
  const tournaments = useQuery(
    anyApi.tournaments.list,
    enabled && adminToken && normalizedQuery.length >= 2 ? { adminToken } : "skip",
  ) as
    | Array<{
        _id: string;
        name: string;
        room?: { roomCode: string; title: string } | null;
      }>
    | undefined;
  const results = useMemo(() => {
    const searchableGroups = filterNavGroupsByCapabilities(ADMIN_NAV_GROUPS, myCapabilities);
    const canManageTournaments =
      myCapabilities === "all" ||
      myCapabilities === null ||
      myCapabilities?.includes("tournament_management") === true;
    const menuResults = [
      ...searchableGroups
        .flatMap((group) => group.items)
        .map((item) => ({ item, href: resolveAdminNavHref(item, selectedRoomCode) }))
        .filter((entry): entry is { item: AdminNavItem; href: string } => entry.href !== null)
        .map(({ item, href }) => ({
          label: item.label,
          description: item.description ?? "",
          href,
        })),
      ...(canManageTournaments
        ? [
            {
              label: "Room Pendaftaran",
              description: "Kelola room, deadline, capacity, dan join policy.",
              href: "/admin/tournaments/rooms",
            },
            {
              label: "Legacy Room Tools",
              description: "Jalur kompatibilitas untuk room dan team setup lama.",
              href: "/admin/tournaments/legacy-tools",
            },
          ]
        : []),
    ].filter(({ label, description }) => {
      if (!normalizedQuery) return false;
      return `${label} ${description}`.toLowerCase().includes(normalizedQuery);
    });

    const entityResults = canManageTournaments
      ? (tournaments ?? []).flatMap((tournament) => {
          const values = [
            {
              label: tournament.name,
              description: "Tournament",
              href: `/admin/tournaments/${tournament._id}`,
            },
          ];
          if (tournament.room) {
            values.push({
              label: `Room Pendaftaran · ${tournament.room.title}`,
              description: tournament.room.roomCode,
              href: `/admin/tournaments/rooms?room=${encodeURIComponent(tournament.room.roomCode)}`,
            });
          }
          return values.filter(({ label, description }) =>
            `${label} ${description}`.toLowerCase().includes(normalizedQuery),
          );
        })
      : [];

    return [...menuResults, ...entityResults]
      .filter(
        (entry, index, entries) =>
          entries.findIndex((candidate) => candidate.href === entry.href) === index,
      )
      .slice(0, 8);
  }, [myCapabilities, normalizedQuery, selectedRoomCode, tournaments]);

  return (
    <div className="admin-header-search relative w-full md:w-[320px]">
      <Search className="admin-header-search-icon pointer-events-none absolute top-1/2 h-5 w-5 -translate-y-1/2 text-[var(--ink-muted)]" />
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="admin-header-search-input"
        placeholder="Cari menu admin..."
      />
      {results.length > 0 ? (
        <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-40 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1 shadow-lg">
          {results.map(({ label, href }) => (
            <button
              key={href}
              type="button"
              onClick={() => {
                setQuery("");
                void navigate({ href });
              }}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
            >
              <span className="min-w-0 flex-1 truncate">{label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function NotificationButtons({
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

function AdminNotificationButtonsFallback() {
  return (
    <div className="flex items-center gap-2" role="status">
      <HeaderIconLink to="/admin/inbox" label="Admin Inbox" icon={Bell} />
      <HeaderIconLink to="/admin/inbox" label="Buka Admin Inbox" icon={Inbox} />
    </div>
  );
}

function AdminSearchUnavailable() {
  return (
    <span className="text-xs text-[var(--ink-muted)]" role="status">
      Pencarian sementara tidak tersedia.
    </span>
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

function ProfileDropdown({
  displayName,
  roleLabel,
  imageUrl,
  onLogout,
}: {
  displayName: string;
  roleLabel: string;
  imageUrl?: string;
  onLogout: () => void;
}) {
  const initials = getInitials(displayName);
  const activeAccess = roleLabel === "Admin" || roleLabel === "Superadmin";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex min-h-11 max-w-full items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] px-2 py-1 text-left hover:border-[var(--ink-muted)] sm:min-w-[190px]"
        >
          <Avatar displayName={displayName} imageUrl={imageUrl} />
          <span className="hidden min-w-0 flex-1 sm:block">
            <span className="block truncate text-sm font-bold leading-tight text-[var(--ink)]">
              {displayName}
            </span>
            <span className="block text-[11px] font-semibold leading-tight text-[var(--ink-muted)]">
              {roleLabel}
            </span>
          </span>
          <ChevronDown className="hidden h-4 w-4 shrink-0 text-[var(--ink-muted)] sm:block" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-72 rounded-2xl border-[var(--line)] bg-[var(--surface)] p-2 shadow-xl"
      >
        <div className="flex items-center gap-3 rounded-xl bg-[var(--surface-frame)] p-3">
          <Avatar displayName={displayName} imageUrl={imageUrl} />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[var(--ink)]">{displayName}</p>
            <p className="text-xs font-semibold text-[var(--ink-muted)]">{roleLabel}</p>
          </div>
        </div>
        <div className="mt-2 rounded-xl border border-[var(--line)] px-3 py-2 text-xs font-semibold text-[var(--ink-secondary)]">
          <span
            className={`mr-2 inline-block h-2 w-2 rounded-full ${
              activeAccess ? "bg-emerald-500" : "bg-amber-500"
            }`}
          />
          {activeAccess ? "Admin active" : "Akses admin tidak aktif"}
        </div>
        <DropdownMenuSeparator className="my-2 bg-[var(--line)]" />
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            void onLogout();
          }}
          className="cursor-pointer rounded-xl px-3 py-2 text-sm font-semibold text-rose-700 focus:bg-rose-50 focus:text-rose-800"
        >
          <LogOut className="h-4 w-4" />
          Logout
        </DropdownMenuItem>
        <span className="sr-only">{initials}</span>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Avatar({ displayName, imageUrl }: { displayName: string; imageUrl?: string }) {
  const initials = getInitials(displayName);
  return imageUrl ? (
    <img
      src={imageUrl}
      alt=""
      className="h-9 w-9 shrink-0 rounded-full object-cover"
      referrerPolicy="no-referrer"
    />
  ) : (
    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] text-xs font-bold text-[var(--surface)]">
      {initials || <UserRound className="h-4 w-4" />}
    </span>
  );
}

function PendingReviewBadge({ active, count }: { active: boolean; count?: number }) {
  if (!count || count <= 0) return null;

  return (
    <span
      className={
        "inline-flex min-w-5 justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none " +
        (active ? "bg-[var(--surface)] text-[var(--ink)]" : "bg-amber-500 text-white")
      }
      aria-label={`${count} pending review`}
    >
      {count}
    </span>
  );
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
