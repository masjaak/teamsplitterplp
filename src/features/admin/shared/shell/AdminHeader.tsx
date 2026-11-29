import { useNavigate } from "@tanstack/react-router";
import { useUser } from "@clerk/tanstack-react-start";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { ChevronDown, LogOut, Menu, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import {
  effectiveAdminRoleLabel,
  resolveEffectiveAdminAccess,
  type AdminAccessSnapshot,
} from "@/lib/admin-access-state";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { getCurrentAdmin, getCurrentAdminAccess, logoutAdmin } from "@/lib/admin-auth";
import { useAdminSessionLifecycle } from "@/lib/admin-session-lifecycle";
import {
  AdminNotificationButtonsFallback,
  NotificationButtons,
  type AdminNotificationCounts,
  useHydratedAdminToken,
} from "./AdminNotifications";
import { SidebarContent } from "./AdminSidebar";
import { AdminSearch, AdminSearchUnavailable } from "./AdminSearch";
import { AdminBreadcrumb } from "./AdminBreadcrumb";
import { getSupabaseDevRoomsEnvFromVite } from "@/lib/plp-supabase-dev-config";
import { isSupabaseAdminShellRuntime } from "@/lib/plp-supabase-admin";

type AdminHeaderProps = {
  currentPath: string;
  selectedRoomCode?: string;
  adminName?: string;
  title: string;
  subtitle: string;
  sectionTitle?: string;
  onLogout?: () => void;
  notifications: AdminNotificationCounts;
};

export function AdminHeaderBoundary(props: AdminHeaderProps) {
  if (isSupabaseAdminShellRuntime(getSupabaseDevRoomsEnvFromVite(), props.currentPath)) {
    return (
      <RouteErrorBoundary label="Header Admin">
        <SupabaseAdminHeader {...props} />
      </RouteErrorBoundary>
    );
  }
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
  sectionTitle,
  onLogout,
  notifications,
}: AdminHeaderProps) {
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
            <AdminBreadcrumb
              currentPath={currentPath}
              sectionTitle={sectionTitle ?? title}
              title={title}
            />
            <h1 className="mt-1 truncate text-[24px] font-bold leading-tight text-[var(--ink)] sm:text-[28px]">
              {title}
            </h1>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[var(--ink-secondary)]">
              {subtitle}
            </p>
          </div>

          <div className="hidden items-center gap-2 xl:flex">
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

        <div className="grid gap-2 xl:hidden">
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

function SupabaseAdminHeader({
  currentPath,
  adminName,
  title,
  subtitle,
  sectionTitle,
  onLogout,
}: AdminHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [identity, setIdentity] = useState<{
    admin: { _id: string; username: string; label: string } | null;
    access: AdminAccessSnapshot | null;
  }>();
  const navigate = useNavigate();
  const { token, revision } = useAdminSessionLifecycle();
  const { user } = useUser();

  useEffect(() => {
    if (!token) {
      setIdentity({ admin: null, access: null });
      return;
    }
    let active = true;
    setIdentity(undefined);
    void Promise.all([getCurrentAdmin(), getCurrentAdminAccess()])
      .then(([admin, access]) => active && setIdentity({ admin, access }))
      .catch(() => active && setIdentity({ admin: null, access: null }));
    return () => {
      active = false;
    };
  }, [revision, token]);

  const displayName =
    adminName?.trim() ||
    identity?.admin?.label?.trim() ||
    identity?.admin?.username?.trim() ||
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
      <div className="mx-auto flex w-full max-w-[1500px] items-center gap-3 px-4 py-4 sm:px-6 lg:px-8 xl:px-10">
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
              <SidebarContent currentPath={currentPath} onNavigate={() => setMobileOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>
        <div className="min-w-0 flex-1">
          <AdminBreadcrumb
            currentPath={currentPath}
            sectionTitle={sectionTitle ?? title}
            title={title}
          />
          <h1 className="mt-1 truncate text-[24px] font-bold leading-tight text-[var(--ink)] sm:text-[28px]">
            {title}
          </h1>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[var(--ink-secondary)]">
            {subtitle}
          </p>
        </div>
        <ProfileDropdown
          displayName={displayName}
          roleLabel={effectiveAdminRoleLabel(identity?.access ?? null)}
          imageUrl={user?.imageUrl}
          onLogout={signOut}
        />
      </div>
    </header>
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

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
