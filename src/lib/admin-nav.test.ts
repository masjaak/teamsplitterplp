import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ADMIN_NAV_GROUPS,
  filterNavGroupsByCapabilities,
  getAdminRouteCapability,
  isAdminNavItemActive,
  resolveAdminNavHref,
} from "./admin-nav";
import { ADMIN_CAPABILITIES } from "./admin-capabilities";

const adminNavSource = [
  "src/features/admin/shared/shell/AdminShell.tsx",
  "src/features/admin/shared/shell/AdminHeader.tsx",
  "src/features/admin/shared/shell/AdminSidebar.tsx",
  "src/features/admin/shared/shell/AdminSearch.tsx",
  "src/features/admin/shared/shell/AdminNotifications.tsx",
  "src/components/admin/AdminNav.tsx",
]
  .map((path) => readFileSync(path, "utf8"))
  .join("\n");
const adminHeaderSource = readFileSync("src/features/admin/shared/shell/AdminHeader.tsx", "utf8");
const adminInboxRouteSource = [
  readFileSync("src/routes/admin_.inbox.tsx", "utf8"),
  readFileSync("src/features/admin/inbox/AdminInboxContent.tsx", "utf8"),
].join("\n");
const reviewApprovalRouteSource = readFileSync("src/routes/admin_.review-approval.tsx", "utf8");

// State machine for the active admin nav item:
//   states:  "active" | "inactive"
//   event:   pathname change
//   rules:
//     - The dashboard root ("/admin") is active ONLY for the exact path,
//       never for sub-routes (would otherwise highlight Dashboard for
//       every page under /admin/*).
//     - Every other item is active when pathname === itemHref OR
//       pathname starts with `${itemHref}/` (prefix match for nested
//       sub-routes like `/admin/bracket/season2`).
//     - Deceptive prefixes (e.g. `/admin/teams-archive`) MUST NOT match
//       `/admin/teams` — the trailing slash check enforces this.
describe("isAdminNavItemActive", () => {
  it("dashboard root: exact match only", () => {
    expect(isAdminNavItemActive("/admin", "/admin")).toBe(true);
    expect(isAdminNavItemActive("/admin", "/admin/badges")).toBe(false);
    expect(isAdminNavItemActive("/admin", "/admin/bracket/season2")).toBe(false);
  });

  it("sub-route exact match", () => {
    expect(isAdminNavItemActive("/admin/badges", "/admin/badges")).toBe(true);
    expect(isAdminNavItemActive("/admin/teams", "/admin/teams")).toBe(true);
  });

  it("sub-route prefix match (nested URLs like bracket/$code)", () => {
    expect(isAdminNavItemActive("/admin/bracket", "/admin/bracket/season2")).toBe(true);
    expect(isAdminNavItemActive("/admin/bracket", "/admin/bracket/season2/edit")).toBe(true);
  });

  it("rejects deceptively-similar prefix names", () => {
    expect(isAdminNavItemActive("/admin/teams", "/admin/teams-archive")).toBe(false);
    expect(isAdminNavItemActive("/admin/badges", "/admin/badges2")).toBe(false);
  });

  it("returns false when paths don't overlap", () => {
    expect(isAdminNavItemActive("/admin/badges", "/admin/teams")).toBe(false);
    expect(isAdminNavItemActive("/admin/teams", "/")).toBe(false);
  });
});

describe("getAdminRouteCapability", () => {
  it.each([
    ["/admin", "dashboard"],
    ["/admin/community", "community_settings"],
    ["/admin/distribution", "analytics"],
    ["/admin/tournaments/abc123", "tournament_management"],
    ["/admin/bracket/ROOM-1", "bracket_match"],
    ["/admin/inbox", undefined],
  ])("resolves %s to its canonical capability", (path, capability) => {
    expect(getAdminRouteCapability(path)).toBe(capability);
  });
});

// Bracket Match is a special case — it has a dynamic param (roomCode).
// The href the nav button points to depends on the currently selected
// admin room. When no room is selected it falls back to the in-shell
// Bracket Match panel instead of redirecting to Dashboard.
describe("resolveAdminNavHref", () => {
  it("returns the static href as-is when item has no template", () => {
    expect(resolveAdminNavHref({ href: "/admin/badges" }, undefined)).toBe("/admin/badges");
  });

  it("substitutes :roomCode when room selected", () => {
    expect(
      resolveAdminNavHref({ href: "/admin/bracket/:roomCode", requiresRoom: true }, "season2"),
    ).toBe("/admin/bracket/season2");
  });

  it("keeps Bracket Match in-shell when no room selected", () => {
    expect(resolveAdminNavHref({ href: "/admin/bracket-match" }, undefined)).toBe(
      "/admin/bracket-match",
    );
  });

  it("returns null for room-required items when no room selected", () => {
    expect(
      resolveAdminNavHref({ href: "/admin/bracket/:roomCode", requiresRoom: true }, undefined),
    ).toBeNull();
  });
});

// Catalog test — guards against accidental config drift. If you add a
// new admin route, you MUST register it in ADMIN_NAV_GROUPS, and this
// test confirms the registry is non-empty + every group has items.
describe("ADMIN_NAV_GROUPS catalog", () => {
  it("requires every navigation capability to exist in the canonical registry", () => {
    const registered = new Set<string>(ADMIN_CAPABILITIES.map(({ id }) => id));
    const referenced = new Set(
      ADMIN_NAV_GROUPS.flatMap((group) => group.items.flatMap((item) => item.capability ?? [])),
    );
    expect([...referenced].filter((capability) => !registered.has(capability)).sort()).toEqual([]);
  });

  it("has at least one group", () => {
    expect(ADMIN_NAV_GROUPS.length).toBeGreaterThan(0);
  });

  it("every group has a label and at least one item", () => {
    for (const g of ADMIN_NAV_GROUPS) {
      expect(g.label.length).toBeGreaterThan(0);
      expect(g.items.length).toBeGreaterThan(0);
    }
  });

  it("every item href starts with /admin (lives under admin scope)", () => {
    for (const g of ADMIN_NAV_GROUPS) {
      for (const item of g.items) {
        expect(item.href.startsWith("/admin")).toBe(true);
      }
    }
  });

  it("Database Member has a slot reserved (future scaling)", () => {
    const allItems = ADMIN_NAV_GROUPS.flatMap((g) => g.items);
    expect(allItems.some((i) => i.href === "/admin/database-member")).toBe(true);
  });

  it("Member Verification has a dedicated admin menu item", () => {
    const allItems = ADMIN_NAV_GROUPS.flatMap((g) => g.items);
    expect(allItems.some((i) => i.href === "/admin/member-verification")).toBe(true);
  });
});

describe("Admin navigation access state machine", () => {
  it("shows all sections only for explicit Superadmin state", () => {
    expect(filterNavGroupsByCapabilities(ADMIN_NAV_GROUPS, null)).toEqual(ADMIN_NAV_GROUPS);
  });

  it("treats semantic Superadmin access as full even with empty permissions", () => {
    expect(filterNavGroupsByCapabilities(ADMIN_NAV_GROUPS, "all")).toEqual(ADMIN_NAV_GROUPS);
  });

  it("keeps Admin management Superadmin-only even if a legacy Admin row lists it", () => {
    const visible = filterNavGroupsByCapabilities(ADMIN_NAV_GROUPS, ["admin_management"]);
    expect(visible.flatMap((group) => group.items)).not.toContainEqual(
      expect.objectContaining({ href: "/admin/admins" }),
    );
  });

  it.each([{ permissions: [] as string[] }, { permissions: ["member_review"] }])(
    "does not show unscoped operational sections for non-Superadmin state %j",
    ({ permissions }) => {
      const visible = filterNavGroupsByCapabilities(ADMIN_NAV_GROUPS, permissions);
      expect(visible.flatMap((group) => group.items)).not.toContainEqual(
        expect.objectContaining({ href: "/admin" }),
      );
    },
  );

  it("fails closed while access is unavailable", () => {
    expect(filterNavGroupsByCapabilities(ADMIN_NAV_GROUPS, undefined)).toEqual([]);
  });
});

describe("Admin header notification contract", () => {
  it("keeps the title readable until the desktop action toolbar fits", () => {
    expect(adminHeaderSource).toContain('className="hidden items-center gap-2 xl:flex"');
    expect(adminHeaderSource).toContain('className="grid gap-2 xl:hidden"');
  });

  it("keeps Admin Inbox, media, and profile controls", () => {
    expect(adminNavSource).toContain(
      "<AdminInboxBell count={adminInboxUnread} adminToken={adminInboxToken} />",
    );
    expect(adminNavSource).toContain(
      "filterNavGroupsByCapabilities(ADMIN_NAV_GROUPS, myCapabilities)",
    );
    expect(adminNavSource).toContain('to="/admin/landing-assets"');
    expect(adminNavSource).toContain("Lihat Semua");
    expect(adminNavSource).toContain("<ProfileDropdown");
  });

  it("uses one stable Bell + Inbox slot and only feeds unread rows to the Bell", () => {
    expect(adminNavSource).toContain("anyApi.notifications.listAdminUnreadPreview");
    expect(adminNavSource).not.toContain("anyApi.notifications.listAdminMine");
    expect(adminNavSource).toContain('label="Buka Admin Inbox"');
    expect(adminNavSource).toContain('to="/admin/inbox"');
    expect(adminNavSource).not.toContain("fallback={null}>\n              <NotificationButtons");
  });

  it("keeps shared Admin chrome outside page-failure blast radius", () => {
    const shell = adminNavSource.slice(
      adminNavSource.indexOf("export function AdminShell"),
      adminNavSource.indexOf("export function AdminNav"),
    );
    expect(adminNavSource.indexOf("export function AdminShell")).toBeGreaterThanOrEqual(0);
    expect(adminNavSource.indexOf("export function AdminNav")).toBeGreaterThan(
      adminNavSource.indexOf("export function AdminShell"),
    );
    expect(shell).not.toContain("useAdminNotificationCounts(currentPath)");
    expect(adminNavSource).toContain("<AdminNotificationDataBridge");
    expect(adminNavSource).toContain("<AdminHeaderBoundary");
    expect(adminNavSource).toContain("<AdminNotificationButtonsFallback />");
  });

  it("keeps the bounded Admin Inbox history route and lifecycle filters", () => {
    expect(adminInboxRouteSource).toContain('createFileRoute("/admin_/inbox")');
    expect(adminInboxRouteSource).toContain('"Semua"');
    expect(adminInboxRouteSource).toContain('"Belum Dibaca"');
    expect(adminInboxRouteSource).toContain('"Selesai"');
    expect(adminInboxRouteSource).toContain("Muat Lebih Banyak");
    expect(adminInboxRouteSource).toContain("anyApi.notifications.listAdminMine");
  });

  it("does not render the legacy Review Approval header bell", () => {
    expect(adminNavSource).not.toContain('to="/admin/review-approval"');
    expect(adminNavSource).not.toContain('label="Pending Review Approval"');
  });

  it("keeps Review Approval in the canonical queue and route", () => {
    const reviewApprovalItem = ADMIN_NAV_GROUPS.flatMap((group) => group.items).find(
      (item) => item.href === "/admin/review-approval",
    );
    expect(reviewApprovalItem).toMatchObject({ badge: "pendingReviews" });
    expect(reviewApprovalRouteSource).toContain('currentPath="/admin/review-approval"');
  });
});
