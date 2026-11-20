import { Link, useNavigate } from "@tanstack/react-router";
import {
  BarChart3,
  Crown,
  DatabaseBackup,
  ImageIcon,
  LayoutDashboard,
  Megaphone,
  MessageSquareText,
  RadioTower,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Trophy,
  UserCheck,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import {
  resolveEffectiveAdminCapabilities,
  type EffectiveAdminCapabilities,
} from "@/lib/admin-access-state";
import { ADMIN_ACCESS_CHANGED_EVENT, getAdminToken } from "@/lib/admin-auth";
import {
  getSupabaseDevRoomsEnvFromVite,
  isSupabaseDevMemberDatabaseEnabled,
  isSupabaseDevProfileUpdatesEnabled,
} from "@/lib/plp-supabase-dev-config";
import {
  ADMIN_NAV_GROUPS,
  filterNavGroupsByCapabilities,
  isAdminNavItemActiveWithAliases,
  resolveAdminNavHref,
  type AdminNavItem,
} from "@/lib/admin-nav";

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

export function SidebarContent({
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

  const env = getSupabaseDevRoomsEnvFromVite();
  const supabaseCapabilities = isSupabaseDevMemberDatabaseEnabled(env)
    ? ["member_database"]
    : isSupabaseDevProfileUpdatesEnabled(env)
      ? ["member_review"]
      : myCapabilities;
  const filteredGroups = filterNavGroupsByCapabilities(ADMIN_NAV_GROUPS, supabaseCapabilities);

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
