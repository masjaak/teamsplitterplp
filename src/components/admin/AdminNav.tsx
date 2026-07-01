// AdminNav — top admin tool bar.
import { Link } from "@tanstack/react-router";
import { useUser } from "@clerk/tanstack-react-start";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  BarChart3,
  Bell,
  Crown,
  DatabaseBackup,
  ImageIcon,
  LayoutDashboard,
  Megaphone,
  MessageSquareText,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Trophy,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { getAdminToken } from "@/lib/admin-auth";
import {
  ADMIN_NAV_GROUPS,
  isAdminNavItemActive,
  resolveAdminNavHref,
  type AdminNavItem,
} from "@/lib/admin-nav";

// Map config string names → actual lucide components. Keeping this
// inside the component (vs in the config file) means lib/admin-nav.ts
// stays framework-free and testable.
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
};

type Props = {
  /** Current pathname — drives active-state highlighting. */
  currentPath: string;
  /** Pass selectedRoom?.roomCode so Bracket Match link works. */
  selectedRoomCode?: string;
  adminName?: string;
};

export function AdminNav({ currentPath, selectedRoomCode, adminName }: Props) {
  const [query, setQuery] = useState("");
  const navRef = useRef<HTMLElement | null>(null);
  const activeItemRef = useRef<HTMLAnchorElement | null>(null);
  const adminToken = getAdminToken();
  const normalizedQuery = query.trim().toLowerCase();
  const visibleItems = useMemo(
    () =>
      ADMIN_NAV_GROUPS.flatMap((group) => group.items)
        .map((item) => ({
          item,
          href: resolveAdminNavHref(item, selectedRoomCode),
        }))
        .filter((entry): entry is { item: AdminNavItem; href: string } => entry.href !== null)
        .filter(({ item }) => {
          if (!normalizedQuery) return true;
          return `${item.label} ${item.description ?? ""}`.toLowerCase().includes(normalizedQuery);
        }),
    [normalizedQuery, selectedRoomCode],
  );
  const { user } = useUser();
  const currentAdmin = useQuery(
    anyApi.auth.getCurrentAdmin,
    adminToken ? { adminToken } : "skip",
  ) as { _id: string; username: string; label: string } | null | undefined;
  const displayName =
    adminName?.trim() ||
    currentAdmin?.label?.trim() ||
    currentAdmin?.username?.trim() ||
    user?.fullName?.trim() ||
    user?.username?.trim() ||
    user?.firstName?.trim() ||
    "Admin";
  const initials = getInitials(displayName);

  useEffect(() => {
    activeItemRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [currentPath, normalizedQuery]);

  function handleNavWheel(event: React.WheelEvent<HTMLElement>) {
    if (!event.shiftKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.currentTarget.scrollLeft += event.deltaY;
    event.preventDefault();
  }

  return (
    <header className="sticky top-3 z-20 mb-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)]/95 p-3 shadow-sm backdrop-blur">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="flex min-w-0 items-center gap-3 xl:flex-1">
          <Link to="/admin" className="flex shrink-0 items-center gap-2" aria-label="Admin PLP">
            <img
              src="/plp-logo.png"
              alt="Pak Login Pak"
              className="h-10 w-10 rounded-xl object-contain"
            />
            <span className="hidden text-sm font-bold text-[var(--ink)] sm:inline">
              Pak Login Pak
            </span>
          </Link>

          <nav
            ref={navRef}
            aria-label="Admin tool navigation"
            onWheel={handleNavWheel}
            className="min-w-0 flex-1 touch-pan-x overflow-x-auto overscroll-x-contain scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <div className="flex min-w-max items-center gap-2 pr-1">
              {visibleItems.length > 0 ? (
                visibleItems.map(({ item, href }) => {
                  const Icon = item.icon ? ICONS[item.icon] : null;
                  const active = isAdminNavItemActive(item.href, currentPath);
                  return (
                    <Link
                      key={item.href}
                      ref={active ? activeItemRef : undefined}
                      to={href}
                      className={
                        "relative inline-flex min-h-10 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action)] " +
                        (active
                          ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)] shadow-sm"
                          : "border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink-secondary)] hover:border-[var(--ink-muted)] hover:text-[var(--ink)]")
                      }
                      aria-current={active ? "page" : undefined}
                      title={item.description}
                    >
                      {Icon ? (
                        <Icon
                          className={
                            "h-3.5 w-3.5 " +
                            (active ? "text-[var(--surface)]" : "text-[var(--ink-muted)]")
                          }
                        />
                      ) : null}
                      {item.label}
                      {item.badge === "pendingReviews" ? (
                        <RouteErrorBoundary fallback={null}>
                          <PendingReviewBadge active={active} compact />
                        </RouteErrorBoundary>
                      ) : null}
                    </Link>
                  );
                })
              ) : (
                <span className="rounded-full border border-dashed border-[var(--line)] px-3 py-2 text-xs font-semibold text-[var(--ink-muted)]">
                  Menu tidak ketemu
                </span>
              )}
            </div>
          </nav>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center xl:shrink-0">
          <label className="relative block sm:w-[280px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="soft-input min-h-10 w-full rounded-full pl-9 text-sm"
              placeholder="Cari menu admin..."
            />
          </label>

          <RouteErrorBoundary fallback={null}>
            <NotificationBell />
          </RouteErrorBoundary>

          <div className="flex min-h-10 items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface-frame)] px-2 py-1">
            {user?.imageUrl ? (
              <img
                src={user.imageUrl}
                alt=""
                className="h-8 w-8 rounded-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ink)] text-xs font-bold text-[var(--surface)]">
                {initials || <UserRound className="h-4 w-4" />}
              </span>
            )}
            <span className="min-w-0 pr-2">
              <span className="block max-w-[150px] truncate text-sm font-bold leading-tight text-[var(--ink)]">
                {displayName}
              </span>
              <span className="block text-[10px] font-semibold leading-tight text-[var(--ink-muted)]">
                Admin
              </span>
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}

function PendingReviewBadge({ active, compact = false }: { active: boolean; compact?: boolean }) {
  const adminToken = getAdminToken();
  const pendingReviewCount = useQuery(
    anyApi.publicReviews.pendingCount,
    adminToken ? { adminToken } : "skip",
  ) as number | undefined;

  if (!pendingReviewCount || pendingReviewCount <= 0) return null;

  return (
    <span
      className={
        (compact
          ? "-mr-1 ml-0.5 inline-flex min-w-5 justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none "
          : "absolute right-2 top-2 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ") +
        (active ? "bg-[var(--surface)] text-[var(--ink)]" : "bg-amber-500 text-white")
      }
      aria-label={`${pendingReviewCount} pending review`}
    >
      {pendingReviewCount}
    </span>
  );
}

function NotificationBell() {
  const adminToken = getAdminToken();
  const pendingReviewCount = useQuery(
    anyApi.publicReviews.pendingCount,
    adminToken ? { adminToken } : "skip",
  ) as number | undefined;

  return (
    <Link
      to="/admin/review-approval"
      className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink)] hover:border-[var(--ink-muted)]"
      title="Review Approval"
      aria-label={
        pendingReviewCount && pendingReviewCount > 0
          ? `${pendingReviewCount} review pending`
          : "Review Approval"
      }
    >
      <Bell className="h-4 w-4" />
      {pendingReviewCount && pendingReviewCount > 0 ? (
        <span className="absolute -right-1 -top-1 inline-flex min-w-5 justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
          {pendingReviewCount}
        </span>
      ) : null}
    </Link>
  );
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
