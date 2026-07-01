// AdminNav — grouped, config-driven admin navigation.
//
// Rendered at the top of every admin page. Reads from
// `ADMIN_NAV_GROUPS` (lib/admin-nav.ts) so adding a new admin route
// = one config entry, no JSX change needed here.
//
// Visual contract:
//   - Desktop: 5-column responsive grid per group, group heading above
//   - Mobile:  flex-wrap chips per group, group heading above
//   - Active item: filled (var(--ink) bg) for unmissable feedback
//   - Inactive item: outlined secondary, hover lifts to surface-frame
//
// Hidden items: `requiresRoom: true` items (currently Bracket Match)
// disappear when no room is selected — we don't want a dead link.
import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  BarChart3,
  Crown,
  DatabaseBackup,
  ImageIcon,
  LayoutDashboard,
  Megaphone,
  MessageSquareText,
  Settings,
  Shield,
  ShieldCheck,
  Trophy,
  Users,
} from "lucide-react";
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
};

export function AdminNav({ currentPath, selectedRoomCode }: Props) {
  return (
    <nav aria-label="Admin navigation" className="space-y-4">
      {ADMIN_NAV_GROUPS.map((group) => {
        // Pre-resolve hrefs so `requiresRoom` items can be filtered
        // out cleanly without rendering placeholder buttons.
        const visible = group.items
          .map((item) => ({
            item,
            href: resolveAdminNavHref(item, selectedRoomCode),
          }))
          .filter((entry): entry is { item: AdminNavItem; href: string } => entry.href !== null);

        if (visible.length === 0) return null;

        return (
          <section key={group.id} className="space-y-2">
            <h2 className="px-1 text-[10px] font-bold tracking-[0.18em] text-[var(--ink-muted)] uppercase">
              {group.label}
            </h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {visible.map(({ item, href }) => {
                const Icon = item.icon ? ICONS[item.icon] : null;
                const active = isAdminNavItemActive(item.href, currentPath);
                return (
                  <Link
                    key={item.href}
                    to={href}
                    className={
                      "group relative flex flex-col gap-1 rounded-xl border px-3 py-2.5 text-left transition-colors " +
                      (active
                        ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)] shadow-sm"
                        : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--ink-muted)] hover:bg-[var(--surface-frame)]")
                    }
                    aria-current={active ? "page" : undefined}
                    title={item.description}
                  >
                    <span className="flex items-center gap-1.5">
                      {Icon ? (
                        <Icon
                          className={
                            "h-3.5 w-3.5 " +
                            (active ? "text-[var(--surface)]" : "text-[var(--ink-muted)]")
                          }
                        />
                      ) : null}
                      <span className="truncate text-xs font-bold">{item.label}</span>
                    </span>
                    {item.description ? (
                      <span
                        className={
                          "truncate text-[10px] " +
                          (active ? "text-[var(--surface)]/80" : "text-[var(--ink-muted)]")
                        }
                      >
                        {item.description}
                      </span>
                    ) : null}
                    {item.badge === "pendingReviews" ? (
                      <RouteErrorBoundary fallback={null}>
                        <PendingReviewBadge active={active} />
                      </RouteErrorBoundary>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </nav>
  );
}

function PendingReviewBadge({ active }: { active: boolean }) {
  const adminToken = getAdminToken();
  const pendingReviewCount = useQuery(
    anyApi.publicReviews.pendingCount,
    adminToken ? { adminToken } : "skip",
  ) as number | undefined;

  if (!pendingReviewCount || pendingReviewCount <= 0) return null;

  return (
    <span
      className={
        "absolute right-2 top-2 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none " +
        (active ? "bg-[var(--surface)] text-[var(--ink)]" : "bg-amber-500 text-white")
      }
      aria-label={`${pendingReviewCount} pending review`}
    >
      {pendingReviewCount}
    </span>
  );
}
