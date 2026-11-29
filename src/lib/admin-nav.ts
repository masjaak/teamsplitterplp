// Admin navigation — config + pure helpers.
//
// Lives outside the React tree so:
//   1. The admin nav routes are unit-testable (see admin-nav.test.ts).
//   2. Adding a future admin route is one config entry, no JSX edit.
//   3. The active-state rule is a single shared function — the same
//      helper drives both the desktop grouped layout and any future
//      mobile drawer.
//
// State machine guards in admin-nav.test.ts cover:
//   - dashboard root exact-only match
//   - sub-route exact + prefix match (e.g. /admin/bracket/season2)
//   - deceptive prefix rejection (/admin/teams-archive does NOT match
//     /admin/teams)
//   - dynamic-href items (Bracket Match needs roomCode) returning null
//     when the required param is absent.

import type { EffectiveAdminCapabilities } from "./admin-access-state";

export type AdminNavItem = {
  /** Display label, kept short — readable on mobile chip buttons. */
  label: string;
  /** Sub-text shown on grouped detail layouts (desktop / drawer). */
  description?: string;
  /** Static path or template using `:roomCode` placeholder. */
  href: string;
  /** Optional active-match aliases for legacy routes that render the same tool. */
  activeHrefs?: string[];
  /** Lucide icon name; the rendering component imports + maps it. */
  icon?: string;
  /** Optional dynamic count badge rendered by AdminNav. */
  badge?: "pendingReviews";
  /** When true, the item is hidden until a room is selected. */
  requiresRoom?: boolean;
  /** RBAC capability required to see this item. If omitted, always visible. */
  capability?: string;
};

export type AdminNavGroup = {
  /** Stable id for the group — used as React key. */
  id: string;
  /** Section heading shown above the items. */
  label: string;
  items: AdminNavItem[];
};

/**
 * Single source of truth for admin navigation. Adding a new admin
 * page = add one entry here. The catalog test asserts every group
 * has items and every href stays under `/admin`.
 */
export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    id: "main",
    label: "Main Menu",
    items: [
      {
        label: "Ringkasan",
        description: "Ringkasan operasional komunitas.",
        href: "/admin",
        icon: "LayoutDashboard",
        capability: "dashboard",
      },
      {
        label: "Hermes Ops",
        description: "Status runtime dan kontrol fitur Hermes.",
        href: "/admin/hermes",
        icon: "RadioTower",
        capability: "hermes_ops",
      },
      {
        label: "Analytics",
        description: "Sebaran komunitas + distribusi map.",
        href: "/admin/analytics",
        activeHrefs: ["/admin/distribution"],
        icon: "BarChart3",
        capability: "analytics",
      },
      {
        label: "Database Member",
        description: "Data lengkap member PLP.",
        href: "/admin/database-member",
        icon: "Users",
        capability: "member_database",
      },
      {
        label: "Verifikasi Member",
        description: "Approve onboarding member baru.",
        href: "/admin/member-verification",
        icon: "UserCheck",
        capability: "member_review",
      },
      {
        label: "Player Badges",
        description: "Achievement + champion auto-award.",
        href: "/admin/player-badges",
        activeHrefs: ["/admin/badges"],
        icon: "Crown",
        capability: "player_badges",
      },
    ],
  },
  {
    id: "competition",
    label: "Kompetisi",
    items: [
      {
        label: "Tournament Management",
        description: "Format, participant, standings, bracket, dan match.",
        href: "/admin/tournaments",
        icon: "Trophy",
        capability: "tournament_management",
      },
      {
        label: "Team Management",
        description: "Daftar tim + identitas branded.",
        href: "/admin/team-management",
        activeHrefs: ["/admin/teams"],
        icon: "Shield",
        capability: "team_management",
      },
      {
        label: "Bracket Match",
        description: "Editor bracket per room.",
        href: "/admin/bracket-match",
        activeHrefs: ["/admin/bracket"],
        icon: "Trophy",
        capability: "bracket_match",
      },
    ],
  },
  {
    id: "communication",
    label: "Komunikasi",
    items: [
      {
        label: "Announcements",
        description: "Push notification + announcement history.",
        href: "/admin/announcements",
        icon: "Megaphone",
        capability: "announcements",
      },
      {
        label: "Review Approval",
        description: "Moderasi review user untuk landing page.",
        href: "/admin/review-approval",
        icon: "MessageSquareText",
        badge: "pendingReviews",
        capability: "review_approval",
      },
    ],
  },
  {
    id: "merch",
    label: "MERCH",
    items: [
      {
        label: "Merch Management",
        description: "Kelola produk, gambar, status, dan tampilan Merch.",
        href: "/admin/merch",
        icon: "ShoppingBag",
        capability: "merch",
      },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    items: [
      {
        label: "Community Settings",
        description: "Hero banner, sosmed, intro.",
        href: "/admin/community-settings",
        activeHrefs: ["/admin/community"],
        icon: "Settings",
        capability: "community_settings",
      },
      {
        label: "Landing Assets",
        description: "Upload gambar landing page.",
        href: "/admin/landing-assets",
        icon: "ImageIcon",
        capability: "landing_assets",
      },
      {
        label: "Kelola Admin",
        description: "Hak akses dan password admin.",
        href: "/admin/admins",
        icon: "ShieldCheck",
        capability: "admin_management",
      },
      {
        label: "Backup Center",
        description: "Export snapshot data PLP ke CSV untuk arsip dan audit.",
        href: "/admin/backup",
        icon: "DatabaseBackup",
        capability: "backup",
      },
    ],
  },
];

/**
 * Pure active-state derivation for an admin nav item.
 *
 * The dashboard root (`/admin`) is exact-only — without this carve-out
 * it would match every page under `/admin/*` and Dashboard would
 * always look active.
 *
 * Other items match exact OR `${href}/` prefix, NOT `${href}` prefix —
 * the trailing slash blocks deceptive look-alikes like
 * `/admin/teams-archive` from highlighting `/admin/teams`.
 */
export function isAdminNavItemActive(itemHref: string, currentPath: string): boolean {
  if (itemHref === "/admin") return currentPath === "/admin";
  if (currentPath === itemHref) return true;
  return currentPath.startsWith(`${itemHref}/`);
}

export function isAdminNavItemActiveWithAliases(item: AdminNavItem, currentPath: string): boolean {
  if (isAdminNavItemActive(item.href, currentPath)) return true;
  return (item.activeHrefs ?? []).some((href) => isAdminNavItemActive(href, currentPath));
}

export function getAdminRouteCapability(currentPath: string): string | undefined {
  return ADMIN_NAV_GROUPS.flatMap((group) => group.items).find(
    (item) => item.capability && isAdminNavItemActiveWithAliases(item, currentPath),
  )?.capability;
}

/**
 * Resolve a nav item's actual href. Items with `:roomCode` in their
 * template require a selected room; without one we return `null` so
 * the renderer can suppress the button rather than navigate to a
 * dead link.
 */
export function resolveAdminNavHref(
  item: Pick<AdminNavItem, "href" | "requiresRoom">,
  selectedRoomCode: string | undefined,
): string | null {
  if (item.href === "/admin/bracket-match") {
    return selectedRoomCode ? `/admin/bracket/${selectedRoomCode}` : "/admin/bracket-match";
  }
  if (item.requiresRoom) {
    if (!selectedRoomCode) return null;
    return item.href.replace(":roomCode", selectedRoomCode);
  }
  return item.href;
}

/**
 * Filter nav groups based on the current admin's capabilities.
 * Items without a `capability` field are always shown.
 * `"all"` means the canonical resolver confirmed Superadmin; `undefined`
 * means access is unavailable/loading and fails closed. `null` remains a
 * compatible alias for older callers.
 */
export function filterNavGroupsByCapabilities(
  groups: AdminNavGroup[],
  myCapabilities: EffectiveAdminCapabilities | null | undefined,
): AdminNavGroup[] {
  if (myCapabilities === "all" || myCapabilities === null) return groups;
  if (myCapabilities === undefined) return [];
  const visibleCapabilities = myCapabilities.filter(
    (capability) => capability !== "admin_management",
  );
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        Boolean(item.capability && visibleCapabilities.includes(item.capability)),
      ),
    }))
    .filter((group) => group.items.length > 0);
}
