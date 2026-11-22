import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADMIN_CAPABILITIES } from "./admin-capabilities";
import { ADMIN_NAV_GROUPS } from "./admin-nav";

const shellFiles = [
  "src/features/admin/shared/shell/AdminShell.tsx",
  "src/features/admin/shared/shell/AdminHeader.tsx",
  "src/features/admin/shared/shell/AdminSidebar.tsx",
  "src/features/admin/shared/shell/AdminSearch.tsx",
  "src/features/admin/shared/shell/AdminNotifications.tsx",
  "src/features/admin/shared/shell/AdminCapabilityGate.tsx",
];
const adminShell = readFileSync("src/features/admin/shared/shell/AdminShell.tsx", "utf8");
const capabilityGate = readFileSync("src/features/admin/shared/shell/AdminCapabilityGate.tsx", "utf8");
const dashboardStatsBackend = readFileSync("convex/communityStats.ts", "utf8");
const dashboardSummaryBackend = readFileSync("convex/tournament_admin_query_handlers.ts", "utf8");
const adminAuthBackend = readFileSync("convex/admin_auth.ts", "utf8");

function findSpacedCopies(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) return findSpacedCopies(path);
    return entry.name.includes(" 2.") ? [path] : [];
  });
}

describe("admin shell architecture", () => {
  it("aligns every active Merch frontend operation with its backend capability", () => {
    expect(ADMIN_NAV_GROUPS.flatMap(({ items }) => items).find(({ href }) => href === "/admin/merch"))
      .toMatchObject({ capability: "merch" });
    const calls = new Set(readdirSync("src/features/admin/merch").filter(name => name.endsWith(".tsx") && !name.includes(".test."))
      .flatMap(name => [...readFileSync(`src/features/admin/merch/${name}`, "utf8").matchAll(/api\.(merch|merchVariants|merchOrders)\.(\w+)/g)].map(([, module, name]) => `${module}.${name}`)));
    expect(calls.size).toBe(27);
    for (const call of [...calls, "merch.updateLandingAutoplaySettings", "merch.activateManagedCatalog", "merch.setSourceMode"]) {
      const [module, name] = call.split(".");
      const source = readFileSync(`convex/${module}.ts`, "utf8").split(`export const ${name} =`)[1]?.split("export const ")[0];
      expect(source, call).toMatch(/requireAdminCapability\(ctx, (?:args\.)?adminToken, "merch"\)/);
    }
  });

  it("preserves bounded Merch API facades over plain domain owners", () => {
    for (const module of ["merch", "merchOrders", "merchVariants"]) {
      const source = readFileSync(`convex/${module}.ts`, "utf8");
      expect(source.split("\n").length, module).toBeLessThanOrEqual(700);
    }
    for (const module of [
      "merchCatalogPolicy", "merchPublicCatalog", "merchAdminQueries", "merchCatalogMutations",
      "merchMediaMutations", "merchLandingSettings", "merchOrderPolicy",
    ]) {
      const path = `convex/lib/${module}.ts`;
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(/\b(?:query|mutation|action|internalQuery|internalMutation|internalAction)\(\{/);
      expect(source, path).not.toMatch(/from ["']\.\.\/(?:merch|merchOrders)["']/);
      expect(source, path).not.toMatch(/throw\s+new\s+Error\s*\(/);
    }
    expect(readFileSync("convex/merchOrders.ts", "utf8"))
      .toContain('export { generateOrderNumber } from "./lib/merchOrderPolicy"');
  });

  it("bounds Merch route composition and isolates coherent feature workflows", () => {
    const route = readFileSync("src/routes/admin_.merch.tsx", "utf8");
    expect(route.split("\n").length).toBeLessThanOrEqual(250);
    expect(route).toContain("features/admin/merch/MerchAdminSection");
    for (const name of [
      "MerchAdminSection.tsx", "types.ts", "constants.ts", "HomepageShowcaseSection.tsx",
      "OrderingActivationSection.tsx", "MerchProductList.tsx", "MerchEditor.tsx",
      "MerchDetailTab.tsx", "MerchMediaTab.tsx", "MerchPreviewTab.tsx",
      "MerchVariantTab.tsx", "MerchVariantForms.tsx",
    ]) {
      const path = `src/features/admin/merch/${name}`;
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      for (const [, specifier] of source.matchAll(/from ["']([^"']+)["']/g)) {
        expect(specifier, path).not.toMatch(/@\/features\/admin\/(?!merch\/|shared\/)/);
        expect(specifier, path).not.toContain("@/routes/");
        expect(specifier, path).not.toMatch(/(?:\.\.\/)+routes\//);
      }
    }
  });

  it("composes both Player Badges URLs from one bounded feature owner", () => {
    const badgeRouteOwner = '@/features/admin/player-badges/PlayerBadgesAdminPage';
    for (const route of ["badges", "player-badges"]) {
      const source = readFileSync(`src/routes/admin_.${route}.tsx`, "utf8");
      expect(source.split("\n").length, route).toBeLessThanOrEqual(250);
      expect(source, route).toContain(`from "${badgeRouteOwner}"`);
      expect(source, route).toContain("component: PlayerBadgesAdminPage");
      expect(source, route).not.toContain("useState");
      expect(source, route).not.toMatch(/from ["']\.\/admin_/);
    }
    const page = readFileSync("src/features/admin/player-badges/PlayerBadgesAdminPage.tsx", "utf8");
    expect(page.split("\n").length).toBeLessThanOrEqual(500);
    expect(page).toContain('from "./BadgeManagement"');
    const source = readFileSync("src/features/admin/player-badges/BadgeManagement.tsx", "utf8");
    expect(source.split("\n").length).toBeLessThanOrEqual(500);
    expect(source).not.toContain("@/routes/");
    expect(source).not.toMatch(/@\/features\/admin\/(?!player-badges\/|shared\/)/);
    expect(ADMIN_NAV_GROUPS.flatMap(({ items }) => items).find(({ href }) => href === "/admin/player-badges"))
      .toMatchObject({ capability: "player_badges" });
    const backend = readFileSync("convex/player_badges.ts", "utf8");
    const commands = [...source.matchAll(/anyApi\.player_badges\.(\w+)/g)].map(([, name]) => name)
      .filter(name => name !== "listPlayerBadges");
    expect(commands).toHaveLength(3);
    for (const name of commands) {
      expect(backend.split("export const ").find(source => source.startsWith(`${name} =`)), name)
        .toMatch(/requireAdminCapability\(ctx, (?:args\.)?adminToken, "player_badges"\)/);
    }
    const accessMatrix = readFileSync("docs/security-function-access-matrix.md", "utf8");
    const badgeAccessRow = accessMatrix.split("\n").find(line => line.includes("player_badges.addPlayerBadge"));
    expect(badgeAccessRow).toContain('requireAdminCapability(ctx, adminToken, "player_badges")');
  });

  it("composes both Team Management URLs through one bounded access owner", () => {
    const teamRouteOwner = '@/features/admin/teams/TeamManagementAdminPage';
    for (const route of ["team-management", "teams"]) {
      const source = readFileSync(`src/routes/admin_.${route}.tsx`, "utf8");
      expect(source.split("\n").length, route).toBeLessThanOrEqual(250);
      expect(source, route).toContain(`from "${teamRouteOwner}"`);
      expect(source, route).toContain("component: TeamManagementAdminPage");
      expect(source, route).not.toContain("useState");
    }
    const page = readFileSync("src/features/admin/teams/TeamManagementAdminPage.tsx", "utf8");
    expect(page.split("\n").length).toBeLessThanOrEqual(500);
    expect(page).toContain('from "./TeamManagementSection"');
    expect(ADMIN_NAV_GROUPS.flatMap(({ items }) => items).find(({ href }) => href === "/admin/team-management"))
      .toMatchObject({ capability: "team_management", activeHrefs: ["/admin/teams"] });
    const backend = readFileSync("convex/teams.ts", "utf8").split("export const setTeamDisabled =")[1]?.split("export const ")[0];
    expect(backend).toMatch(/requireAdminCapability\(ctx, adminToken, "team_management"\)/);
    const accessMatrix = readFileSync("docs/security-function-access-matrix.md", "utf8");
    const accessRow = accessMatrix.split("\n").find(line => line.includes("teams.setTeamDisabled"));
    expect(accessRow).toContain('requireAdminCapability(ctx, adminToken, "team_management")');
  });

  it("isolates profile policy and workflows from the registered API facade", () => {
    expect(readFileSync("convex/profiles.ts", "utf8").split("\n").length).toBeLessThanOrEqual(700);
    for (const name of [
      "profileModel", "profileMembershipPolicy", "profileVerificationSearch", "profileMemberWorkflow", "profileVerificationActions",
      "profileVerificationProjection", "profileUpdateReview", "profileVerificationQueries",
      "profileOnboarding", "profileMemberEditing", "profileMapExports",
    ]) {
      const path = `convex/lib/${name}.ts`;
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(/\b(?:query|mutation|action|internalQuery|internalMutation|internalAction)\(\{/);
      expect(source, path).not.toMatch(/from ["'](?:\.\/|\.\.\/)profiles["']/);
      expect(source, path).not.toMatch(/throw\s+new\s+Error\s*\(/);
    }
    const campaigns = readFileSync("convex/communityInviteCampaigns.ts", "utf8");
    const selection = readFileSync("convex/lib/communityInviteSelection.ts", "utf8");
    const delivery = readFileSync("convex/lib/communityInviteCampaignDelivery.ts", "utf8");
    expect(selection).toContain('from "./profileVerificationSearch"');
    expect(selection).toContain('from "./profileMemberWorkflow"');
    expect(delivery).toContain('from "./profileMemberWorkflow"');
    expect(campaigns).not.toContain('from "./profiles"');
    for (const path of ["convex/hermesOnboarding.ts", "convex/communityInviteJoinClaims.ts"]) {
      const source = readFileSync(path, "utf8");
      expect(source, path).toContain('from "./lib/profileVerificationActions"');
      expect(source, path).not.toContain('from "./profiles"');
    }
  });

  it("bounds invitation facades and isolates selection delivery and review logic", () => {
    for (const module of ["communityInviteCampaigns", "communityInviteJoinClaims"]) {
      expect(readFileSync(`convex/${module}.ts`, "utf8").split("\n").length, module).toBeLessThanOrEqual(700);
    }
    for (const name of [
      "communityInviteCampaignCore", "communityInviteSelection", "communityInviteCampaignAdmin",
      "communityInviteCampaignDelivery", "communityInviteReviewNotifications", "communityInviteJoinClaimReview",
    ]) {
      const path = `convex/lib/${name}.ts`;
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(/\b(?:query|mutation|action|internalQuery|internalMutation|internalAction)\(\{/);
      expect(source, path).not.toMatch(/from ["']\.\.\/(?:communityInviteCampaigns|communityInviteJoinClaims)["']/);
      expect(source, path).not.toMatch(/throw\s+new\s+Error\s*\(/);
    }
    expect(readFileSync("convex/lib/communityInviteCampaignDelivery.ts", "utf8"))
      .toContain("internal.communityInviteCampaigns.processCampaignBatch");
    expect(readFileSync("convex/lib/communityInviteCampaignAdmin.ts", "utf8"))
      .toContain("internal.communityInviteCampaigns.expireCampaign");
    expect(readFileSync("convex/crons.ts", "utf8"))
      .toContain("internal.communityInviteCampaigns.runNoonInvitationJob");
  });

  it("bounds Member Verification composition and invitation workflows", () => {
    const route = readFileSync("src/routes/admin_.member-verification.tsx", "utf8");
    expect(route.split("\n").length).toBeLessThanOrEqual(250);
    for (const file of [
      "MemberVerificationAdminSection.tsx", "CommunityInviteNeedsReviewTools.tsx",
      "memberVerificationState.ts", "memberVerificationTypes.ts", "useMemberVerificationRows.ts",
      "useMemberVerificationActions.ts", "VerificationProfileCards.tsx", "VerificationQueryStates.tsx",
      "VerificationRolloutPanel.tsx", "CommunityInviteTypes.ts", "CommunityInviteRecipients.tsx",
      "CommunityInviteComposers.tsx", "CommunityInviteCampaignPanels.tsx",
    ]) {
      const path = `src/features/admin/member-verification/${file}`;
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      for (const [, specifier] of source.matchAll(/from ["']([^"']+)["']/g)) {
        expect(specifier, path).not.toMatch(/@\/features\/admin\/(?!member-verification\/|shared\/)/);
        expect(specifier, path).not.toContain("@/routes/");
      }
    }
  });

  it("aligns every active Member Verification caller with navigation and backend guards", () => {
    expect(ADMIN_NAV_GROUPS.flatMap(({ items }) => items).find(({ href }) => href === "/admin/member-verification"))
      .toMatchObject({ capability: "member_review" });
    const callers = new Set<string>();
    for (const entry of readdirSync("src/features/admin/member-verification", { recursive: true, encoding: "utf8" })) {
      if (!/\.(tsx?|jsx?)$/.test(entry) || /\.test\./.test(entry)) continue;
      const source = readFileSync(`src/features/admin/member-verification/${entry}`, "utf8");
      for (const [, module, name] of source.matchAll(/(?:api|anyApi)\.(profiles|communityInviteCampaigns|communityInviteJoinClaims)\.(\w+)/g)) {
        callers.add(`${module}.${name}`);
      }
    }
    expect(callers.size).toBe(30);
    for (const caller of callers) {
      const [module, name] = caller.split(".");
      const backend = readFileSync(`convex/${module}.ts`, "utf8");
      const registration = backend.split("export const ").find(source => source.startsWith(`${name} =`));
      const capability = name === "previewMemberDeletion" || name === "deleteMember" ? "member_delete" : "member_review";
      expect(registration, caller).toMatch(new RegExp(`requireAdminCapability\\(ctx, (?:args\\.)?adminToken, "${capability}"\\)`));
    }
  });

  it("aligns all private Database Member APIs with navigation", () => {
    expect(ADMIN_NAV_GROUPS.flatMap(({ items }) => items).find(({ href }) => href === "/admin/database-member"))
      .toMatchObject({ capability: "member_database" });
    const expected = { memberDatabase: 10, memberDatabaseAdmin: 8, memberLink: 4 };
    for (const [module, count] of Object.entries(expected)) {
      const backend = readFileSync(`convex/${module}.ts`, "utf8");
      const privateFunctions = backend.split("export const ").slice(1)
        .filter(source => source.includes("adminToken: v.string()"));
      expect(privateFunctions, module).toHaveLength(count);
      for (const source of privateFunctions) {
        expect(source, `${module}.${source.split(" =")[0]}`).toMatch(
          /requireAdminCapability\(ctx, (?:args\.)?adminToken, "member_database"\)/,
        );
      }
    }
  });

  it("keeps Database Member composition thin and coherent workflows bounded", () => {
    const route = readFileSync("src/routes/admin_.database-member.tsx", "utf8");
    expect(route.split("\n").length).toBeLessThanOrEqual(250);
    expect(route).toContain("@/features/admin/member-database/DatabaseMemberPanel");
    for (const file of [
      "DatabaseMemberPanel.tsx", "MemberDatabaseBoundary.tsx", "model.ts", "types.ts",
      "components/ImportControls.tsx", "components/MemberDatabasePresentation.tsx",
      "components/MemberDatabaseTable.tsx", "components/MemberDrawers.tsx",
      "components/MemberClaimsSection.tsx", "components/ImportHistoryTab.tsx",
      "components/DuplicateResolverTab.tsx", "components/AuditLogTab.tsx",
    ]) {
      const path = `src/features/admin/member-database/${file}`;
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      for (const [, specifier] of source.matchAll(/from ["']([^"']+)["']/g)) {
        expect(specifier, `${path} imports ${specifier}`).not.toMatch(
          /@\/features\/admin\/(?!member-database\/|shared\/)/,
        );
        expect(specifier, `${path} imports a route`).not.toContain("@/routes/");
      }
    }
  });

  it("aligns every private Review Approval API with its navigation capability", () => {
    expect(ADMIN_NAV_GROUPS.flatMap(({ items }) => items).find(({ href }) => href === "/admin/review-approval"))
      .toMatchObject({ capability: "review_approval" });
    const backend = readFileSync("convex/publicReviews.ts", "utf8");
    const privateFunctions = backend.split("export const ").slice(1)
      .filter((source) => source.includes("adminToken: v.string()"));
    expect(privateFunctions).toHaveLength(6);
    for (const source of privateFunctions) {
      expect(source, source.split(" =")[0]).toContain('requireAdminCapability(ctx, adminToken, "review_approval")');
    }
  });

  it("gives Review Approval its own bounded workflow and presentation owners", () => {
    const page = readFileSync("src/features/admin/review-approval/ReviewApprovalPage.tsx", "utf8");
    expect(page.split("\n").length).toBeLessThanOrEqual(250);
    expect(page).toContain("useReviewApproval(adminToken, true)");
    expect(page).toContain("useSupabaseReviewApproval(adminToken, true)");
    expect(page).toContain("isSupabaseDevPublicReviewsEnabled(env)");
    expect(page).toContain("getSupabaseAdminToken()");
    expect(page).toContain("<ReviewApprovalPanel");
    const supabaseHook = readFileSync(
      "src/features/admin/review-approval/useSupabaseReviewApproval.ts",
      "utf8",
    );
    expect(supabaseHook).not.toContain('from "convex/react"');
    expect(supabaseHook).not.toContain('from "convex/server"');
    for (const path of [
      "src/features/admin/review-approval/ReviewApprovalPage.tsx",
      "src/features/admin/review-approval/useReviewApproval.ts",
      "src/features/admin/review-approval/useSupabaseReviewApproval.ts",
      "src/features/admin/review-approval/ReviewApprovalPanel.tsx",
      "src/features/admin/review-approval/types.ts",
    ]) {
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      for (const [, specifier] of source.matchAll(/from ["']([^"']+)["']/g)) {
        expect(specifier, `${path} imports ${specifier}`).not.toMatch(
          /@\/features\/admin\/(?!review-approval\/|shared\/)/,
        );
      }
    }
  });

  it("keeps Landing Assets and Review Approval behind independent feature owners", () => {
    const landingRoute = readFileSync("src/routes/admin_.landing-assets.tsx", "utf8");
    const reviewRoute = readFileSync("src/routes/admin_.review-approval.tsx", "utf8");
    const landingSection = readFileSync(
      "src/features/admin/landing/LandingAssetsPage.tsx",
      "utf8",
    );
    expect(landingRoute).toContain("@/features/admin/shared/shell/AdminFeatureRouteShell");
    expect(landingRoute).toContain("@/features/admin/landing/LandingAssetsPage");
    expect(reviewRoute).toContain("@/features/admin/shared/shell/AdminFeatureRouteShell");
    expect(reviewRoute).toContain("@/features/admin/review-approval/ReviewApprovalPage");
    expect(landingSection).not.toContain("useReviewApproval(");
    expect(landingSection).not.toContain("ReviewApprovalPanel");
  });

  it("aligns Announcements reads, uploads and history mutations with navigation", () => {
    expect(ADMIN_NAV_GROUPS.flatMap(({ items }) => items).find(({ href }) => href === "/admin/announcements"))
      .toMatchObject({ capability: "announcements" });
    const backend = readFileSync("convex/push.ts", "utf8");
    for (const name of [
      "getAnnouncementAudienceStats", "listAnnouncementHistory",
      "generateAnnouncementImageUploadUrl", "getAnnouncementImageUrl",
      "listDeliveriesForAnnouncement", "deleteAnnouncement",
    ]) {
      const section = backend.split(`export const ${name} =`)[1]?.split("export const ")[0];
      expect(section, name).toContain('requireAdminCapability(ctx, adminToken, "announcements")');
    }
  });

  it("keeps the push API facade bounded and internal helpers free of registrations", () => {
    const facade = readFileSync("convex/push.ts", "utf8");
    expect(facade.split("\n").length).toBeLessThanOrEqual(700);
    for (const path of [
      "convex/pushSubscriptionModel.ts",
      "convex/pushAudience.ts",
      "convex/pushAnnouncementQueries.ts",
    ]) {
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(/\b(?:query|mutation|action|internalQuery|internalMutation|internalAction)\(\{/);
      expect(source, path).not.toMatch(/from ["']\.\/push["']/);
    }
  });

  it("keeps Announcements composition thin and workflows within their own domain", () => {
    const route = readFileSync("src/routes/admin_.announcements.tsx", "utf8");
    expect(route.split("\n").length).toBeLessThanOrEqual(250);
    expect(route).toContain("@/features/admin/announcements/AnnouncementsPanel");
    for (const path of [
      "src/features/admin/announcements/AnnouncementsPanel.tsx",
      "src/features/admin/announcements/AnnouncementHistoryItem.tsx",
      "src/features/admin/announcements/types.ts",
    ]) {
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      for (const [, specifier] of source.matchAll(/from ["']([^"']+)["']/g)) {
        expect(specifier, `${path} imports ${specifier}`).not.toMatch(
          /@\/features\/admin\/(?!announcements\/|shared\/)/,
        );
      }
    }
  });

  it("keeps the compatibility route shell thin and preserves its public imports", () => {
    const facade = readFileSync("src/components/admin/AdminNav.tsx", "utf8");
    expect(facade.split("\n").length).toBeLessThanOrEqual(250);
    expect(facade).toContain("export { AdminShell, AdminNav }");
  });

  it("keeps shell responsibilities below the normal module size limit", () => {
    for (const path of shellFiles) {
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
    }
  });

  it("does not reach into another admin feature from shared shell modules", () => {
    for (const path of shellFiles) {
      const source = readFileSync(path, "utf8");
      for (const [, specifier] of source.matchAll(/from ["']([^"']+)["']/g)) {
        expect(specifier, `${path} imports ${specifier}`).not.toMatch(
          /@\/features\/admin\/(?!shared\/shell\/)/,
        );
        expect(specifier, `${path} imports the compatibility facade`).not.toContain(
          "@/components/admin/AdminNav",
        );
      }
    }
  });

  it("keeps proven spaced duplicate copies out of application and Convex sources", () => {
    expect([...findSpacedCopies("src"), ...findSpacedCopies("convex")]).toEqual([]);
  });

  it("keeps the Dashboard capability aligned across navigation, route, and backend", () => {
    expect(ADMIN_CAPABILITIES.some(({ id }) => id === "dashboard")).toBe(true);
    expect(
      ADMIN_NAV_GROUPS.flatMap((group) => group.items).find((item) => item.href === "/admin"),
    ).toMatchObject({ capability: "dashboard" });
    expect(adminShell).toContain("getAdminRouteCapability(currentPath)");
    expect(capabilityGate).toContain("hasAdminCapability(access, capability)");
    expect(adminAuthBackend).toContain('import { ADMIN_CAPABILITIES } from "../src/lib/admin-capabilities"');
    const summary = dashboardSummaryBackend.slice(
      dashboardSummaryBackend.indexOf("export async function dashboardSummaryHandler"),
      dashboardSummaryBackend.indexOf("export async function roomOptionsHandler"),
    );
    const stats = dashboardStatsBackend.slice(
      dashboardStatsBackend.indexOf("export const getAdminDashboardStats"),
      dashboardStatsBackend.indexOf("export const getAdminAnalyticsStats"),
    );
    expect(summary).toContain('requireAdminCapability(ctx, args.adminToken, "dashboard")');
    expect(stats).toContain('requireAdminCapability(ctx, adminToken, "dashboard")');
  });

  it("keeps Dashboard route composition thin and its owners within the module target", () => {
    const route = readFileSync("src/routes/admin.tsx", "utf8");
    const owners = [
      "src/features/admin/dashboard/DashboardPage.tsx",
      "src/features/admin/shared/overview/AdminDashboardWidgets.tsx",
      "src/features/admin/shared/overview/DashboardPrimitives.tsx",
    ];
    expect(route.split("\n").length).toBeLessThanOrEqual(250);
    expect(route).toContain("<DashboardPage adminToken={adminToken} />");
    expect(route).not.toMatch(/\b(?:useQuery|anyApi)\b/);
    for (const path of owners) {
      expect(readFileSync(path, "utf8").split("\n").length, path).toBeLessThanOrEqual(500);
    }
  });

  it("keeps the Analytics route owner and backend on the registered capability", () => {
    expect(ADMIN_CAPABILITIES.some(({ id }) => id === "analytics")).toBe(true);
    const snapshotsBackend = readFileSync("convex/distributionSnapshots.ts", "utf8");
    for (const functionName of [
      "listAdmin",
      "getLiveCensus",
      "generate",
      "repairActiveSnapshotMembers",
      "publishGenerated",
      "archive",
    ]) {
      const start = snapshotsBackend.indexOf(`export const ${functionName} =`);
      expect(start, functionName).toBeGreaterThanOrEqual(0);
      const next = snapshotsBackend.indexOf("export const ", start + 1);
      expect(snapshotsBackend.slice(start, next === -1 ? undefined : next)).toContain(
        '"analytics"',
      );
    }
  });

  it("keeps Community aliases on one bounded feature owner", () => {
    const routePaths = [
      "src/routes/admin_.community.tsx",
      "src/routes/admin_.community-settings.tsx",
    ];
    for (const path of routePaths) {
      const route = readFileSync(path, "utf8");
      expect(route.split("\n").length, path).toBeLessThanOrEqual(250);
      expect(route).toContain("CommunitySettingsPage");
    }

    const featureFiles = [
      "src/features/admin/community/CommunitySettingsPage.tsx",
      "src/features/admin/community/CommunitySettingsAccessGate.tsx",
      "src/features/admin/community/CommunityForm.tsx",
      "src/features/admin/community/model.ts",
      "src/features/admin/community/components/ChampionShowcaseSlideEditor.tsx",
      "src/features/admin/community/components/CommunitySettingsFields.tsx",
      "src/features/admin/community/components/SlidePreview.tsx",
    ];
    for (const path of featureFiles) {
      const source = readFileSync(path, "utf8");
      const limit = path.endsWith("/CommunityForm.tsx") ? 700 : 500;
      expect(source.split("\n").length, path).toBeLessThanOrEqual(limit);
      for (const [, specifier] of source.matchAll(/from ["']([^"']+)["']/g)) {
        expect(specifier, `${path} imports ${specifier}`).not.toMatch(
          /@\/features\/admin\/(?!community\/|shared\/)/,
        );
      }
    }
  });

  it("keeps Landing Assets and Review Approval route shells and workflows bounded", () => {
    const routePages = [
      ["src/routes/admin_.landing-assets.tsx", "@/features/admin/landing/LandingAssetsPage"],
      ["src/routes/admin_.review-approval.tsx", "@/features/admin/review-approval/ReviewApprovalPage"],
    ] as const;
    for (const [path, pageImport] of routePages) {
      const route = readFileSync(path, "utf8");
      expect(route.split("\n").length, path).toBeLessThanOrEqual(250);
      expect(route).toContain("@/features/admin/shared/shell/AdminFeatureRouteShell");
      expect(route).toContain(pageImport);
      expect(route).not.toContain('from "./admin_.');
    }
    const featureFiles = [
      "src/features/admin/shared/shell/AdminFeatureRouteShell.tsx",
      "src/features/admin/landing/LandingAssetsPage.tsx",
      "src/features/admin/landing/model.ts",
      "src/features/admin/landing/components/AssetFields.tsx",
      "src/features/admin/landing/components/LandingAssetEditor.tsx",
      "src/features/admin/landing/components/LandingAssetsPanel.tsx",
      "src/features/admin/landing/components/UpcomingEventAdminSection.tsx",
      "src/features/admin/landing/components/UpcomingEventSlideEditor.tsx",
    ];
    for (const path of featureFiles) {
      const source = readFileSync(path, "utf8");
      const limit = 500;
      expect(source.split("\n").length, path).toBeLessThanOrEqual(limit);
      for (const [, specifier] of source.matchAll(/from ["']([^"']+)["']/g)) {
        expect(specifier, `${path} imports ${specifier}`).not.toMatch(
          /@\/features\/admin\/(?!landing\/|shared\/)/,
        );
      }
    }
    const reviewPage = readFileSync(
      "src/features/admin/review-approval/ReviewApprovalPage.tsx",
      "utf8",
    );
    expect(reviewPage.split("\n").length).toBeLessThanOrEqual(250);
    for (const [, specifier] of reviewPage.matchAll(/from ["']([^"']+)["']/g)) {
      expect(specifier, `ReviewApprovalPage imports ${specifier}`).not.toMatch(
        /@\/features\/admin\/(?!review-approval\/|shared\/)/,
      );
    }
  });

  it("aligns every private Landing Assets endpoint with its registered capability", () => {
    expect(ADMIN_CAPABILITIES.some(({ id }) => id === "landing_assets")).toBe(true);
    expect(ADMIN_NAV_GROUPS.flatMap(({ items }) => items).find(({ href }) => href === "/admin/landing-assets"))
      .toMatchObject({ capability: "landing_assets" });
    const backend = readFileSync("convex/landingAssets.ts", "utf8");
    const privateFunctions = backend.split("export const ").slice(1)
      .filter((source) => source.includes("adminToken: v.string()"));
    expect(privateFunctions.length).toBeGreaterThan(0);
    for (const source of privateFunctions) {
      expect(source, source.split(" =")[0]).toContain("requireAdminCapability");
      expect(source, source.split(" =")[0]).toContain('"landing_assets"');
    }
  });
});
