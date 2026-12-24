import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_NAV_GROUPS } from "../src/lib/admin-nav";
import {
  collectImportEdges,
  findRuntimeCycles,
  findUnexpectedAdminImports,
  getSizeAuditExclusion,
  inspectFileSizes,
  resolveLocalImportTarget,
} from "./architecture-contract-lib.mjs";
import { CRITICAL_ROUTES } from "./route-smoke-lib.mjs";

const root = process.cwd();
const routeTreeSource = readFileSync(join(root, "src/routeTree.gen.ts"), "utf8");
const routePathBlock = routeTreeSource.match(
  /export interface FileRoutesByFullPath\s*\{([\s\S]*?)^\}/m,
)?.[1];
const generatedRoutePaths = [...(routePathBlock ?? "").matchAll(/^\s*'([^']+)':\s*typeof/gm)].map(
  ([, routePath]) => routePath,
);
const normalizeRoutePath = (routePath: string) => routePath.replace(/\/+$/, "") || "/";
const routePathForSmoke = (routePath: string) =>
  normalizeRoutePath(
    routePath
      .replaceAll("$roomCode", "tn6uxn")
      .replaceAll("$tournamentId", "s5738f3prkp5yys9s5v5f8kntx8bjfa8")
      .replaceAll("$participantId", "participant-smoke"),
  );
const smokeRoutePaths = new Set(
  CRITICAL_ROUTES.map((route) => normalizeRoutePath(new URL(route, "http://localhost").pathname)),
);

function sourceFiles(directory: string): Array<{ path: string; source: string }> {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    if (!/\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(path)) return [];
    return [{ path, source: readFileSync(join(root, path), "utf8") }];
  });
}

describe("architecture contract fixtures", () => {
  it("resolves every admin navigation and generated route in the route smoke catalog", () => {
    expect(generatedRoutePaths.length).toBeGreaterThan(0);
    const navEntries = ADMIN_NAV_GROUPS.flatMap((group) =>
      group.items.flatMap((item) => [
        { path: item.href, canonical: true },
        ...(item.activeHrefs ?? []).map((path) => ({ path, canonical: false })),
      ]),
    ).map((entry) => ({ ...entry, path: normalizeRoutePath(entry.path) }));

    for (const { path: navPath, canonical } of navEntries) {
      const matchingRoutes = generatedRoutePaths.filter((routePath) => {
        const normalized = normalizeRoutePath(routePath);
        return normalized === navPath || (!canonical && normalized.startsWith(`${navPath}/`));
      });
      expect(matchingRoutes.length > 0, `admin navigation path ${navPath}`).toBe(true);
      expect(
        matchingRoutes.some((routePath) => smokeRoutePaths.has(routePathForSmoke(routePath))),
        `smoke path ${navPath}`,
      ).toBe(true);
    }

    for (const routePath of generatedRoutePaths.filter((path) => path.startsWith("/admin"))) {
      expect(
        smokeRoutePaths.has(routePathForSmoke(routePath)),
        `generated admin route ${routePath}`,
      ).toBe(true);
    }

    const spacedRouteImports = [...routeTreeSource.matchAll(/from ['"]\.\/routes\/([^'"]+)['"]/g)]
      .map(([, routeFile]) => routeFile)
      .filter((routeFile) => /\s2(?:\.[^.]+)?$/.test(routeFile));
    expect(spacedRouteImports).toEqual([]);
  });

  it("collects static imports, reexports, literal dynamic imports and type-only edges", () => {
    const edges = collectImportEdges(
      `import type { Shape } from "./shape";
       export { value } from "./value";
       export type { Shared } from "./shared";
       const lazy = import("./lazy");
       const text = "import('./not-an-edge')";`,
      "src/features/admin/alpha/page.tsx",
    );
    expect(edges).toEqual([
      {
        from: "src/features/admin/alpha/page.tsx",
        specifier: "./shape",
        kind: "import",
        typeOnly: true,
      },
      {
        from: "src/features/admin/alpha/page.tsx",
        specifier: "./value",
        kind: "reexport",
        typeOnly: false,
      },
      {
        from: "src/features/admin/alpha/page.tsx",
        specifier: "./shared",
        kind: "reexport",
        typeOnly: true,
      },
      {
        from: "src/features/admin/alpha/page.tsx",
        specifier: "./lazy",
        kind: "dynamic",
        typeOnly: false,
      },
    ]);
  });

  it("resolves relative and tsconfig alias imports to the same owner and recognizes assets", () => {
    const importer = "src/features/admin/tournaments/LegacyRoomToolsPage.tsx";
    const relativeOwner = resolveLocalImportTarget(root, importer, "../players/ManualPlayerDialog");
    const aliasOwner = resolveLocalImportTarget(
      root,
      importer,
      "@/features/admin/players/ManualPlayerDialog",
    );
    expect(relativeOwner).toEqual({
      path: "src/features/admin/players/ManualPlayerDialog.tsx",
      kind: "source",
    });
    expect(aliasOwner).toEqual(relativeOwner);
    expect(resolveLocalImportTarget(root, "src/routes/__root.tsx", "../styles.css?url")).toEqual({
      path: "src/styles.css",
      kind: "asset",
    });
    expect(resolveLocalImportTarget(root, "src/router.tsx", "./routeTree.gen")).toEqual({
      path: "src/routeTree.gen.ts",
      kind: "generated",
    });
  });

  it("rejects new admin cross-domain, shared-to-domain and route edges while requiring exact allowances", () => {
    const allowed = {
      from: "src/features/admin/alpha/page.tsx",
      to: "src/features/admin/beta/types.ts",
      kind: "import",
      typeOnly: true,
    };
    const sameDomain = {
      from: "src/features/admin/alpha/page.tsx",
      to: "src/features/admin/alpha/model.ts",
      kind: "import",
      typeOnly: false,
    };
    const sharedEdge = {
      from: "src/features/admin/shared/Shell.tsx",
      to: "src/features/admin/alpha/model.ts",
      kind: "import",
      typeOnly: false,
    };
    const featureToRoute = {
      from: "src/features/admin/alpha/page.tsx",
      to: "src/routes/admin_.alpha.tsx",
      kind: "import",
      typeOnly: false,
    };
    const routeToRoute = {
      from: "src/routes/admin_.alpha.tsx",
      to: "src/routes/admin_.beta.tsx",
      kind: "import",
      typeOnly: false,
    };
    expect(findUnexpectedAdminImports([allowed, sameDomain], [allowed])).toEqual({
      unexpected: [],
      stale: [],
    });
    expect(findUnexpectedAdminImports([sameDomain], [allowed]).stale).toEqual([allowed]);
    expect(
      findUnexpectedAdminImports([sharedEdge, featureToRoute, routeToRoute], []).unexpected,
    ).toEqual([sharedEdge, featureToRoute, routeToRoute]);
  });

  it("detects runtime cycles and does not treat type-only cycles as runtime", () => {
    const valueEdge = {
      from: "src/features/admin/alpha/a.ts",
      to: "src/features/admin/beta/b.ts",
      kind: "import",
      typeOnly: false,
    };
    const typeEdge = {
      from: "src/features/admin/beta/b.ts",
      to: "src/features/admin/alpha/a.ts",
      kind: "import",
      typeOnly: true,
    };
    expect(findRuntimeCycles([valueEdge, typeEdge])).toEqual([]);
    expect(findRuntimeCycles([valueEdge, { ...typeEdge, typeOnly: false }])).toEqual([
      [
        "src/features/admin/alpha/a.ts",
        "src/features/admin/beta/b.ts",
        "src/features/admin/alpha/a.ts",
      ],
    ]);
  });

  it("keeps test/generated datasets out of application sizing and keeps model code in scope", () => {
    expect(getSizeAuditExclusion("src/features/admin/alpha/model.ts")).toBeNull();
    expect(getSizeAuditExclusion("convex/schema.ts")).toBe("schema");
    expect(getSizeAuditExclusion("src/routeTree.gen.ts")).toBe("generated");
    expect(getSizeAuditExclusion("convex/_generated/api.ts")).toBe("generated");
    expect(getSizeAuditExclusion("convex/seedData.ts")).toBe("generated-dataset");
    expect(getSizeAuditExclusion("src/services/indonesia-regencies.ts")).toBe("generated-dataset");
    expect(getSizeAuditExclusion("src/lib/admin-database-member.test-support.ts")).toBe(
      "test-support",
    );
    expect(getSizeAuditExclusion("src/features/admin/alpha/model.test.ts")).toBe("test");
  });

  it("fails unrecorded 1,000-line files, frozen debt growth and stale or renamed allowances", () => {
    const record = {
      path: "src/features/admin/old/Workflow.tsx",
      maxLines: 820,
      targetLines: 500,
      responsibility: "Legacy workflow retained until its domain split.",
      status: "UNFINISHED",
    };
    const schema = {
      path: "convex/schema.ts",
      maxLines: 2,
      responsibility: "Fixture schema.",
      status: "SCHEMA_BOUNDARY",
    };
    const baseline = { files: [record], schema };
    const atBaseline = inspectFileSizes(
      [
        { path: record.path, source: "x\n".repeat(819) },
        { path: schema.path, source: "x\n" },
      ],
      baseline,
    );
    expect(atBaseline.failures).toEqual([]);
    expect(atBaseline.debt.map(({ path }: { path: string }) => path)).toEqual([record.path]);

    const growth = inspectFileSizes(
      [
        { path: record.path, source: "x\n".repeat(820) },
        { path: schema.path, source: "x\n" },
      ],
      baseline,
    );
    expect(growth.failures).toContainEqual({
      kind: "growth",
      path: record.path,
      lines: 821,
      maxLines: 820,
    });

    const renamed = inspectFileSizes(
      [
        { path: "src/features/admin/new/Workflow.tsx", source: "x\n".repeat(999) },
        { path: schema.path, source: "x\n" },
      ],
      baseline,
    );
    expect(renamed.failures).toContainEqual({
      kind: "unrecorded-oversized",
      path: "src/features/admin/new/Workflow.tsx",
      lines: 1000,
    });
    expect(renamed.failures).toContainEqual({ kind: "stale-record", path: record.path });
  });

  it("reports target overruns and hard warnings for new source files", () => {
    const schema = {
      path: "convex/schema.ts",
      maxLines: 2,
      responsibility: "Fixture schema.",
      status: "SCHEMA_BOUNDARY",
    };
    const result = inspectFileSizes(
      [
        { path: "src/routes/admin_.new.tsx", source: "x\n".repeat(250) },
        { path: "src/features/admin/new/Workflow.tsx", source: "x\n".repeat(799) },
        { path: schema.path, source: "x\n" },
      ],
      { files: [], schema },
    );
    expect(result.warnings).toEqual([
      { kind: "target-overrun", path: "src/routes/admin_.new.tsx", lines: 251, targetLines: 250 },
      {
        kind: "target-overrun",
        path: "src/features/admin/new/Workflow.tsx",
        lines: 800,
        targetLines: 500,
      },
      { kind: "hard-warning", path: "src/features/admin/new/Workflow.tsx", lines: 800 },
    ]);
  });
});

describe("repository architecture contract", () => {
  it("keeps Tournament Detail composition and format workflow in bounded owners", () => {
    const detailPath = "src/features/admin/tournaments/TournamentDetailPage.tsx";
    const formatPath = "src/features/admin/tournaments/tabs/TournamentFormatTab.tsx";
    const summaryPath = "src/features/admin/tournaments/tabs/format/TournamentFormatSummary.tsx";
    const detail = readFileSync(join(root, detailPath), "utf8");
    const format = readFileSync(join(root, formatPath), "utf8");
    const summary = readFileSync(join(root, summaryPath), "utf8");

    expect(detail.split("\n").length, detailPath).toBeLessThanOrEqual(250);
    expect(detail).toContain("<TournamentFormatTab data={data} adminToken={adminToken} />");
    expect(format.split("\n").length, formatPath).toBeLessThanOrEqual(500);
    expect(format).not.toMatch(/from ["']@\/routes\//);
    expect(format).not.toMatch(/from ["']@\/features\/admin\/(?!tournaments\/|shared\/)/);
    expect(summary.split("\n").length, summaryPath).toBeLessThanOrEqual(100);
    expect(summary).not.toMatch(/from ["']@\/routes\//);
  });

  it("keeps the shared profile form behind a compatibility facade and bounded workflow owners", () => {
    const facadePath = "src/components/ProfileForm.tsx";
    const facade = readFileSync(join(root, facadePath), "utf8");
    expect(facade.split("\n").length, facadePath).toBeLessThanOrEqual(250);
    expect(facade).toContain("@/features/profile-form/ProfileForm");

    const featureFiles = sourceFiles("src/features/profile-form").filter(
      ({ path }) => !path.includes("/__tests__/"),
    );
    expect(featureFiles.length).toBeGreaterThan(0);
    for (const file of featureFiles) {
      expect(file.source.split("\n").length, file.path).toBeLessThanOrEqual(500);
      expect(file.source).not.toMatch(/from ["']@\/routes\//);
      expect(file.source).not.toMatch(/from ["']@\/features\/admin\//);
    }
  });

  it("keeps complete-profile route and onboarding owners bounded", () => {
    const routePath = "src/routes/complete-profile.tsx";
    const route = readFileSync(join(root, routePath), "utf8");
    expect(route.split("\n").length, routePath).toBeLessThanOrEqual(250);
    expect(route).toContain('createFileRoute("/complete-profile")');
    expect(route).toContain("component: CompleteProfilePage");

    const featureFiles = sourceFiles("src/features/onboarding").filter(
      ({ path }) => !path.includes("/__tests__/"),
    );
    expect(featureFiles.length).toBeGreaterThan(0);
    for (const file of featureFiles) {
      expect(file.source.split("\n").length, file.path).toBeLessThanOrEqual(500);
      expect(file.source).not.toMatch(/from ["']@\/routes\//);
      expect(file.source).not.toMatch(/from ["']@\/features\/admin\//);
    }
  });

  it("keeps the root route as a thin shell over bounded application owners", () => {
    const routePath = "src/routes/__root.tsx";
    const route = readFileSync(join(root, routePath), "utf8");
    expect(route.split("\n").length, routePath).toBeLessThanOrEqual(250);
    expect(route).toContain("createRootRouteWithContext");
    expect(route).toContain("component: RootRouteComponent");
    expect(route).toContain("<RootApp queryClient={queryClient} />");

    for (const name of [
      "RootApp",
      "RootShell",
      "RootRouteFallbacks",
      "AuthFlowComponents",
      "SignedInWithProfileGate",
      "MemberAccessScreens",
    ]) {
      const path = `src/components/root/${name}.tsx`;
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toContain("@/routes/");
    }
  });

  it("keeps Admin Management route as a thin access and feature composition shell", () => {
    const routePath = "src/routes/admin_.admins.tsx";
    const route = readFileSync(join(root, routePath), "utf8");
    expect(route.split("\n").length, routePath).toBeLessThanOrEqual(250);
    expect(route).toContain('createFileRoute("/admin_/admins")');
    expect(route).toContain("AdminLoginGate");
    expect(route).toContain("AdminShell");
    expect(route).toContain("<AdminManagementPage");

    const featureFiles = sourceFiles("src/features/admin/admin-management");
    expect(featureFiles.length).toBeGreaterThan(0);
    for (const file of featureFiles) {
      expect(file.source.split("\n").length, file.path).toBeLessThanOrEqual(500);
    }
  });

  it("keeps Backup Center route as a thin access and feature composition shell", () => {
    const routePath = "src/routes/admin_.backup.tsx";
    const route = readFileSync(join(root, routePath), "utf8");
    expect(route.split("\n").length, routePath).toBeLessThanOrEqual(250);
    expect(route).toContain('createFileRoute("/admin_/backup")');
    expect(route).toContain("AdminLoginGate");
    expect(route).toContain("AdminShell");
    expect(route).toContain("<BackupCenterPage");

    const featureFiles = sourceFiles("src/features/admin/backup");
    expect(featureFiles.length).toBeGreaterThan(0);
    for (const file of featureFiles) {
      expect(file.source.split("\n").length, file.path).toBeLessThanOrEqual(500);
    }
  });

  it("keeps Admin Inbox route as a thin ownership and feature composition shell", () => {
    const routePath = "src/routes/admin_.inbox.tsx";
    const route = readFileSync(join(root, routePath), "utf8");
    expect(route.split("\n").length, routePath).toBeLessThanOrEqual(250);
    expect(route).toContain('createFileRoute("/admin_/inbox")');
    expect(route).toContain("AdminLoginGate");
    expect(route).toContain("AdminShell");
    expect(route).toContain("<AdminInboxContent");

    const featureFiles = sourceFiles("src/features/admin/inbox");
    expect(featureFiles.length).toBeGreaterThan(0);
    for (const file of featureFiles) {
      expect(file.source.split("\n").length, file.path).toBeLessThanOrEqual(500);
    }
  });

  it("keeps application imports resolvable and admin feature and route edges within reviewed boundaries", () => {
    const files = sourceFiles("src").filter(({ path }) => getSizeAuditExclusion(path) === null);
    const resolutions = files
      .flatMap(({ path, source }) => collectImportEdges(source, path))
      .map((edge) => ({
        edge,
        resolved: resolveLocalImportTarget(root, edge.from, edge.specifier),
      }));
    const unresolved = resolutions.filter(({ resolved }) => resolved?.kind === "unresolved");
    expect(unresolved, JSON.stringify(unresolved, null, 2)).toEqual([]);
    const edges = resolutions
      .filter(({ resolved }) => resolved?.kind === "source")
      .map(({ edge, resolved }) => ({ ...edge, to: resolved.path }));
    const allowed = JSON.parse(
      readFileSync(join(root, "docs/architecture/admin-import-allowlist.json"), "utf8"),
    );
    const result = findUnexpectedAdminImports(edges, allowed);
    expect(result, JSON.stringify(result, null, 2)).toEqual({ unexpected: [], stale: [] });
    expect(findRuntimeCycles(edges)).toEqual([]);
  }, 60_000);

  it("keeps handwritten source below its target or on a frozen, reported debt record", () => {
    const application = ["src", "convex", "scripts"]
      .flatMap(sourceFiles)
      .map((file) => ({ ...file, path: relative(root, resolve(root, file.path)) }));
    const baseline = JSON.parse(
      readFileSync(join(root, "docs/architecture/admin-file-size-baseline.json"), "utf8"),
    );
    const result = inspectFileSizes(application, baseline);
    const targetOverruns = new Map(
      (baseline.targetOverruns ?? []).map((record: { path: string }) => [record.path, record]),
    );
    const activeWarningPaths = new Set(result.warnings.map(({ path }) => path));
    const staleWarnings = [...targetOverruns.keys()].filter(
      (path) => !activeWarningPaths.has(path),
    );
    const unreviewedWarnings = result.warnings.filter((warning) => {
      const record = targetOverruns.get(warning.path) as
        { maxLines: number; targetLines: number } | undefined;
      return (
        !record || warning.targetLines !== record.targetLines || warning.lines > record.maxLines
      );
    });
    expect(targetOverruns.size).toBe((baseline.targetOverruns ?? []).length);
    expect(staleWarnings).toEqual([]);
    expect(result.failures, JSON.stringify(result.failures, null, 2)).toEqual([]);
    expect(unreviewedWarnings, JSON.stringify(unreviewedWarnings, null, 2)).toEqual([]);
    expect(result.debt.map(({ path }: { path: string }) => path).sort()).toEqual(
      baseline.files.map(({ path }: { path: string }) => path).sort(),
    );
  }, 60_000);

  it("keeps AdminSearch styles isolated to the shell feature", () => {
    const css = readFileSync(
      join(root, "src/features/admin/shared/shell/AdminSearch.module.css"),
      "utf8",
    );
    const component = readFileSync(
      join(root, "src/features/admin/shared/shell/AdminSearch.tsx"),
      "utf8",
    );
    expect(css).toContain(".icon {");
    expect(css).toContain(".input {");
    expect(css).toContain(".input:focus");
    expect(css).toContain(".input::placeholder");
    expect(component).toContain('from "./AdminSearch.module.css"');
    expect(component).toContain("styles.icon");
    expect(component).toContain("styles.input");
    const consumers = sourceFiles("src")
      .filter(({ path }) => /\.tsx$/.test(path) && !path.includes(".test."))
      .filter(({ source }) => source.includes("styles.icon") || source.includes("styles.input"));
    expect(consumers.map(({ path }) => path)).toEqual([
      "src/features/admin/shared/shell/AdminSearch.tsx",
    ]);
  });

  it("preserves Tournament public entrypoints while splitting core rules into bounded owners", () => {
    const apiSource = readFileSync(join(root, "convex/tournaments.ts"), "utf8");
    expect(apiSource.split("\n").length).toBeLessThanOrEqual(700);
    const registered = [...apiSource.matchAll(/^export const (\w+) = (?:query|mutation)\(/gm)].map(
      ([, name]) => name,
    );
    expect(registered).toEqual([
      "list",
      "dashboardSummary",
      "roomOptions",
      "getAdmin",
      "getRuntimeCapabilities",
      "previewPermanentDelete",
      "saveTeamDraft",
      "publishTeamDraft",
      "updateTeamDetails",
      "generateTeamLogoUploadUrl",
      "previewEventPurge",
      "purgeEvent",
      "markLegacyTestEvent",
      "trashEvent",
      "restoreEventFromTrash",
      "deletePermanent",
      "updateSettings",
      "repairFutureArchivedRoom",
      "previewTeamNameRegeneration",
      "regenerateTeamNames",
      "repairParticipantIdentities",
      "getPublic",
      "create",
      "previewCapacityChange",
      "applyCapacityChange",
      "createEvent",
      "promoteWaitlistEntry",
      "syncParticipants",
      "generateTeams",
      "previewTeamGeneration",
      "lockRoster",
      "previewSubstitution",
      "substituteRosterMember",
      "saveFormat",
      "previewStage",
      "updateGroupAssignments",
      "applyStage",
      "transition",
      "startStage",
      "updateMatchResult",
      "setTournamentMatchSchedule",
      "setTournamentMatchBroadcast",
      "previewMatchSchedule",
      "previewSchedule",
      "applySchedule",
      "previewMatchCorrection",
      "saveKillRecap",
      "correctMatchResult",
      "previewAdvancement",
      "confirmAdvancement",
      "publishStage",
      "getPublishedBracket",
      "getPublishedBracketForRoom",
      "listTournamentBracketsForRoom",
      "healthCheck",
      "repairStage",
    ]);

    const core = readFileSync(join(root, "convex/tournament_management_core.ts"), "utf8");
    const owners = [
      "tournament_management_types.ts",
      "tournament_management_preview_token.ts",
      "tournament_management_participants.ts",
      "tournament_management_plan.ts",
      "tournament_management_preview.ts",
      "tournament_management_runtime.ts",
    ];
    for (const owner of owners) {
      const path = `convex/${owner}`;
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(700);
      expect(source).not.toMatch(/from ["']\.\/tournaments["']/);
      expect(core).toContain(`./${owner.replace(/\.ts$/, "")}`);
    }
    expect(core.split("\n").length).toBeLessThanOrEqual(100);
  });

  it("keeps Tournament database access helpers in a bounded internal module", () => {
    const source = readFileSync(join(root, "convex/tournament_api_db.ts"), "utf8");
    expect(source.split("\n").length).toBeLessThanOrEqual(500);
    expect(source).not.toMatch(/from ["']\.\/tournaments["']/);
  });

  it("keeps member tournament public paths in a bounded facade over plain helpers", () => {
    const facade = readFileSync(join(root, "convex/tournamentParticipation.ts"), "utf8");
    const helper = readFileSync(join(root, "convex/tournamentParticipationHelpers.ts"), "utf8");
    expect(facade.split("\n").length).toBeLessThanOrEqual(500);
    expect(
      [...facade.matchAll(/^export const (\w+) = (?:query|mutation)\(/gm)].map(([, name]) => name),
    ).toEqual([
      "getMyTournamentParticipation",
      "listMyActiveTournamentParticipations",
      "listMemberPickerOptions",
      "joinTournamentSolo",
      "joinTournamentWithParty",
      "leaveTournament",
    ]);
    expect(helper).not.toMatch(
      /\b(?:query|mutation|action|internalQuery|internalMutation|internalAction)\(\{/,
    );
    expect(helper).not.toMatch(/from ["']\.\/tournamentParticipation["']/);
  });

  it("keeps Admin auth API paths in a bounded facade over plain handler owners", () => {
    const facadePath = "convex/auth.ts";
    const facade = readFileSync(join(root, facadePath), "utf8");
    expect(facade.split("\n").length, facadePath).toBeLessThanOrEqual(700);
    const registrations = [
      ...facade.matchAll(
        /^export const (\w+) = (internalQuery|internalMutation|internalAction|query|mutation|action)\(/gm,
      ),
    ].map(([, name, kind]) => `${name}:${kind}`);
    expect(registrations).toEqual([
      "_insertAdminSession:internalMutation",
      "revokeAdminSession:mutation",
      "_reserveLoginAttempt:internalMutation",
      "_confirmLoginAttempt:internalMutation",
      "createAdminInvite:action",
      "registerAdminWithInvite:action",
      "loginAdmin:action",
      "updateMyAdminProfile:mutation",
      "changeMyAdminPassword:action",
      "_registerAdminWithInvite:internalMutation",
      "_getAdminByUsername:internalQuery",
      "_getCurrentAdminForPassword:internalQuery",
      "_changeMyAdminPassword:internalMutation",
      "_assertSuperadmin:internalQuery",
      "_createAdminInvite:internalMutation",
      "_touchAdminLogin:internalMutation",
      "getCurrentAdmin:query",
      "listAdmins:query",
      "deleteAdmin:mutation",
      "getCurrentAdminAccess:query",
      "listAdminAccess:query",
      "listAdminInvites:query",
      "revokeAdminInvite:mutation",
      "activateAdmin:mutation",
      "disableAdmin:mutation",
      "grantPermission:mutation",
      "revokePermission:mutation",
    ]);

    const handlers = sourceFiles("convex").filter(({ path }) =>
      /convex\/auth(?:Crypto|.*Handlers)\.ts$/.test(path),
    );
    expect(handlers.length).toBeGreaterThan(0);
    for (const { path, source } of handlers) {
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(
        /^export const \w+ = (?:internalQuery|internalMutation|internalAction|query|mutation|action)\(/m,
      );
      expect(source, path).not.toMatch(/from ["']\.\/auth["']/);
    }
  });

  it("keeps room player API paths in a bounded facade over plain domain handlers", () => {
    const facadePath = "convex/players.ts";
    const facade = readFileSync(join(root, facadePath), "utf8");
    expect(facade.split("\n").length, facadePath).toBeLessThanOrEqual(700);
    const registrations = [...facade.matchAll(/^export const (\w+) = (query|mutation)\(/gm)].map(
      ([, name, kind]) => `${name}:${kind}`,
    );
    expect(registrations).toEqual([
      "listPlayers:query",
      "listPlayersByRoom:query",
      "listEligibleSubstitutes:query",
      "getValidPlayerCount:query",
      "getValidPlayerCountByRoom:query",
      "adminSearchManualRoomPlayerCandidates:query",
      "addManualPlayerToRoom:mutation",
      "submitPlayer:mutation",
      "submitPlayerToRoom:mutation",
      "updatePlayer:mutation",
      "deletePlayer:mutation",
      "promotePlayerToTeam:mutation",
      "markPlayerValid:mutation",
      "substitutePlayer:mutation",
      "assignTeamsToPlayers:mutation",
      "clearTeamAssignmentsForRoom:mutation",
      "movePlayerToTeam:mutation",
      "assignRoomPlayerToTeamSlot:mutation",
      "moveRoomPlayerToReserve:mutation",
      "submitTeamToRoom:mutation",
      "removeTeamFromRoom:mutation",
      "renameRegisteredTeam:mutation",
    ]);
    expect(facade).toContain('export { normalizeAdminManualPlayerInput } from "./playersInput";');

    const handlers = sourceFiles("convex").filter(({ path }) =>
      /convex\/players(?:Input|.*Handlers|HandlerTypes)\.ts$/.test(path),
    );
    expect(handlers.length).toBeGreaterThan(0);
    for (const { path, source } of handlers) {
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(
        /^export const \w+ = (?:internalQuery|internalMutation|internalAction|query|mutation|action)\(/m,
      );
      expect(source, path).not.toMatch(/from ["']\.\/players["']/);
    }
  });

  it("keeps room lifecycle, media, deletion, and reads behind the stable rooms facade", () => {
    const facadePath = "convex/rooms.ts";
    const facade = readFileSync(join(root, facadePath), "utf8");
    expect(facade.split("\n").length, facadePath).toBeLessThanOrEqual(700);
    const registrations = [
      ...facade.matchAll(/^export const (\w+) = (query|mutation|internalMutation)\(/gm),
    ].map(([, name, kind]) => `${name}:${kind}`);
    expect(registrations).toEqual([
      "listRooms:query",
      "listRoomsWithCounts:query",
      "getActiveRooms:query",
      "getLatestActiveRoom:query",
      "getRoomByCode:query",
      "createRoom:mutation",
      "updateRoom:mutation",
      "openRoom:mutation",
      "closeRoom:mutation",
      "openRegistration:mutation",
      "closeRegistration:mutation",
      "autoCloseRegistrations:internalMutation",
      "archiveRoom:mutation",
      "finishRoom:mutation",
      "deleteRoom:mutation",
      "deleteRoomWithCascade:mutation",
      "generateRoomOgUploadUrl:mutation",
      "setRoomOgImage:mutation",
      "clearRoomOgImage:mutation",
      "setRoomWinnerPhoto:mutation",
      "clearRoomWinnerPhoto:mutation",
    ]);
    expect(facade).toContain('internalMutation, mutation, query } from "./_generated/server"');

    const handlers = sourceFiles("convex").filter(({ path }) =>
      /^convex\/room(?:Query|Lifecycle|Delete|Media)Handlers\.ts$/.test(path),
    );
    expect(handlers.map(({ path }) => path).sort()).toEqual([
      "convex/roomDeleteHandlers.ts",
      "convex/roomLifecycleHandlers.ts",
      "convex/roomMediaHandlers.ts",
      "convex/roomQueryHandlers.ts",
    ]);
    for (const { path, source } of handlers) {
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(
        /^export const \w+ = (?:internalQuery|internalMutation|internalAction|query|mutation|action)\(/m,
      );
      expect(source, path).not.toMatch(/from ["']\.\/rooms["']/);
    }
  });

  it("keeps Community Settings API registrations in a bounded facade over feature handlers", () => {
    const facadePath = "convex/community.ts";
    const facade = readFileSync(join(root, facadePath), "utf8");
    expect(facade.split("\n").length, facadePath).toBeLessThanOrEqual(500);
    expect(facade).toContain('from "./communityReadHandlers"');
    expect(facade).toContain('from "./communitySettingsHandlers"');
    expect(facade).toContain('from "./communityUpcomingHandlers"');
    expect(facade).toContain('from "./communityShowcaseHandlers"');

    const handlers = sourceFiles("convex").filter(({ path }) =>
      /^convex\/community(?:Read|Settings|Upcoming|Showcase)Handlers\.ts$/.test(path),
    );
    expect(handlers.map(({ path }) => path).sort()).toEqual([
      "convex/communityReadHandlers.ts",
      "convex/communitySettingsHandlers.ts",
      "convex/communityShowcaseHandlers.ts",
      "convex/communityUpcomingHandlers.ts",
    ]);
    for (const { path, source } of handlers) {
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(
        /^export const \w+ = (?:internalQuery|internalMutation|internalAction|query|mutation|action)\(/m,
      );
      expect(source, path).not.toMatch(/from ["']\.\/community["']/);
    }
    expect(facade).toContain('from "./communityShared"');

    const capabilityProtectedHandlers = [
      ["communityReadHandlers.ts", "getAdminCommunitySettings"],
      ["communitySettingsHandlers.ts", "upsertCommunitySettings"],
      ["communitySettingsHandlers.ts", "generateCommunityImageUploadUrl"],
      ["communitySettingsHandlers.ts", "setHeroImage"],
      ["communitySettingsHandlers.ts", "clearHeroImage"],
      ["communitySettingsHandlers.ts", "setChampionPhoto"],
      ["communitySettingsHandlers.ts", "clearChampionPhoto"],
      ["communityUpcomingHandlers.ts", "createUpcomingEventSlide"],
      ["communityUpcomingHandlers.ts", "updateUpcomingEventSlide"],
      ["communityUpcomingHandlers.ts", "deleteUpcomingEventSlide"],
      ["communityUpcomingHandlers.ts", "reorderUpcomingEventSlides"],
      ["communityUpcomingHandlers.ts", "toggleUpcomingEventSlide"],
      ["communityShowcaseHandlers.ts", "createChampionShowcaseSlide"],
      ["communityShowcaseHandlers.ts", "updateChampionShowcaseSlide"],
      ["communityShowcaseHandlers.ts", "deleteChampionShowcaseSlide"],
      ["communityShowcaseHandlers.ts", "reorderChampionShowcaseSlides"],
      ["communityShowcaseHandlers.ts", "toggleChampionShowcaseSlide"],
    ] as const;
    for (const [file, name] of capabilityProtectedHandlers) {
      const source = readFileSync(join(root, "convex", file), "utf8");
      const start = source.indexOf(`export const ${name}Handler`);
      expect(start, `${file}:${name}`).toBeGreaterThanOrEqual(0);
      const next = source.indexOf("\nexport const ", start + 1);
      const handler = source.slice(start, next < 0 ? undefined : next);
      expect(handler, `${file}:${name}`).toMatch(
        /requireAdminCapability\(ctx,\s*(?:adminToken|args\.adminToken),\s*"community_settings"\)/,
      );
    }
  });

  it("keeps Player History API registrations in a bounded facade over focused handlers", () => {
    const facadePath = "convex/playerHistory.ts";
    const facade = readFileSync(join(root, facadePath), "utf8");
    expect(facade.split("\n").length, facadePath).toBeLessThanOrEqual(250);
    expect(facade).toContain('from "./playerHistoryMemberHandlers"');
    expect(facade).toContain('from "./playerHistoryPageHandlers"');
    expect(facade).toContain('from "./playerHistoryAdminHandlers"');
    expect(facade).toContain('from "./playerHistoryProjection"');

    const expectedOwners = [
      "convex/playerHistoryAdminHandlers.ts",
      "convex/playerHistoryMemberHandlers.ts",
      "convex/playerHistoryPageHandlers.ts",
      "convex/playerHistoryProjection.ts",
    ];
    for (const path of expectedOwners) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(
        /^export const \w+ = (?:internalQuery|internalMutation|internalAction|query|mutation|action)\(/m,
      );
      expect(source, path).not.toMatch(/from ["']\.\/playerHistory["']/);
    }
    const types = readFileSync(join(root, "convex/playerHistoryHandlerTypes.ts"), "utf8");
    expect(types.split("\n").length).toBeLessThanOrEqual(250);
  });

  it("keeps Legacy Room Tools workflows in bounded domain owners", () => {
    const page = readFileSync(
      join(root, "src/features/admin/tournaments/LegacyRoomToolsPage.tsx"),
      "utf8",
    );
    const workflow = readFileSync(
      join(root, "src/features/admin/competitive/CompetitiveRoomWorkflow.ts"),
      "utf8",
    );
    const splitWorkflow = readFileSync(
      join(root, "src/features/admin/competitive/useLegacySplitWorkflow.ts"),
      "utf8",
    );
    const playerActions = readFileSync(
      join(root, "src/features/admin/players/LegacyRoomPlayerActions.ts"),
      "utf8",
    );
    expect(page).toContain("useCompetitiveRoomWorkflow(selectedRoom, sessionToken)");
    expect(page).not.toContain("anyApi.competitive_selection");
    expect(workflow).toContain("anyApi.competitive_selection.generateBalancedTeamsByRoom");
    expect(workflow.split("\n").length).toBeLessThanOrEqual(500);
    expect(page).toContain("useLegacySplitWorkflow({");
    expect(splitWorkflow).toContain("splitTeamsIncremental");
    expect(splitWorkflow.split("\n").length).toBeLessThanOrEqual(500);
    expect(page).toContain("useLegacyRoomPlayerActions({");
    expect(playerActions).toContain("substitutePlayer({");
    expect(playerActions.split("\n").length).toBeLessThanOrEqual(500);
  });

  it("keeps Room Management forms and media workflows in bounded room owners", () => {
    const owners = [
      "src/features/admin/rooms/RoomSection.tsx",
      "src/features/admin/rooms/components/RoomCreateForm.tsx",
      "src/features/admin/rooms/components/RoomEditSection.tsx",
      "src/features/admin/rooms/components/RoomFormFields.tsx",
      "src/features/admin/rooms/components/RoomMediaFields.tsx",
      "src/features/admin/rooms/components/RoomStatusCard.tsx",
      "src/features/admin/rooms/model/room-form-utils.ts",
    ];
    const sources = new Map(owners.map((path) => [path, readFileSync(join(root, path), "utf8")]));
    for (const [path, source] of sources) {
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
    }
    expect(sources.get("src/features/admin/rooms/RoomSection.tsx")).toContain(
      'export { RoomEditSection } from "./components/RoomEditSection";',
    );
    expect(sources.get("src/features/admin/rooms/RoomSection.tsx")).toContain(
      'export { RoomStatusCard } from "./components/RoomStatusCard";',
    );
    expect(sources.get("src/features/admin/rooms/components/RoomEditSection.tsx")).toContain(
      "RoomMediaFields",
    );
    expect(sources.get("src/features/admin/rooms/components/RoomMediaFields.tsx")).toContain(
      "setRoomOgImage",
    );
  });

  it("keeps notification API paths in a bounded facade over plain helpers", () => {
    const facadePath = "convex/notifications.ts";
    const facade = readFileSync(join(root, facadePath), "utf8");
    expect(facade.split("\n").length, facadePath).toBeLessThanOrEqual(700);
    const registrations = [
      ...facade.matchAll(
        /^export const (\w+) = (?:internalQuery|internalMutation|query|mutation)\(/gm,
      ),
    ].map(([, name]) => name);
    expect(registrations).toEqual([
      "_internalReconcileAdminOperationalNotifications",
      "_internalCreate",
      "createAdminTestNotification",
      "_internalCreateAdminTestNotification",
      "listAdminMine",
      "listAdminUnreadPreview",
      "adminUnreadSummary",
      "markAdminRead",
      "_internalCreateAnnouncement",
      "listMine",
      "getMine",
      "getMineDetail",
      "getAdminDetail",
      "resolveAttachment",
      "unreadSummary",
      "markRead",
      "_internalListEligibleRecipients",
      "_internalGetForDelivery",
      "_internalPurgeExpired",
      "_internalGetSubscriptionsForRecipient",
      "_internalBeginDelivery",
      "_internalCompleteDelivery",
      "_internalRefreshDispatchSummary",
    ]);
    for (const path of [
      "convex/notificationModel.ts",
      "convex/notificationAdminOps.ts",
      "convex/notificationAnnouncement.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(
        /^export const \w+ = (?:internalQuery|internalMutation|query|mutation)\(/m,
      );
    }
  });

  it("keeps competitive selection API paths in a bounded facade over domain helpers", () => {
    const facadePath = "convex/competitive_selection.ts";
    const facade = readFileSync(join(root, facadePath), "utf8");
    expect(facade.split("\n").length, facadePath).toBeLessThanOrEqual(700);
    const registrations = [
      ...facade.matchAll(
        /^export const (\w+) = (?:internalQuery|internalMutation|query|mutation)\(/gm,
      ),
    ].map(([, name]) => name);
    expect(registrations).toEqual([
      "previewByRoom",
      "runSelectionByRoom",
      "getSavedSelectionByRoom",
      "resetSelectionByRoom",
      "overridePlayerSelection",
      "generateBalancedTeamsByRoom",
      "getBalancedTeamsByRoom",
      "getApplyPreviewByRoom",
      "applyBalancedTeamsToSplit",
      "resetBalancedTeamsByRoom",
    ]);
    for (const path of [
      "convex/competitiveSelectionModel.ts",
      "convex/competitiveSelectionPreview.ts",
      "convex/competitiveSelectionStorage.ts",
      "convex/competitiveTeamApply.ts",
      "convex/competitiveTeamGeneration.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(
        /^export const \w+ = (?:internalQuery|internalMutation|query|mutation)\(/m,
      );
    }
  });

  it("keeps Hermes analytics in a bounded non-endpoint module", () => {
    const path = "convex/hermesOpsAnalytics.ts";
    const source = readFileSync(join(root, path), "utf8");
    expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
    expect(source, path).not.toMatch(
      /^export const \w+ = (?:internalQuery|internalMutation|internalAction|query|mutation|action)\(/m,
    );
  });

  it("keeps Hermes workflow owners bounded and outside the API facade", () => {
    for (const path of [
      "convex/hermesOpsAnalytics.ts",
      "convex/hermesOpsLearning.ts",
      "convex/hermesOpsOutbound.ts",
      "convex/hermesOpsReadModel.ts",
      "convex/hermesOpsFeatureControl.ts",
      "convex/hermesOpsReports.ts",
      "convex/hermesOpsTournamentEvents.ts",
      "convex/hermesOpsUtils.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(
        /^export const \w+ = (?:internalQuery|internalMutation|internalAction|query|mutation|action)\(/m,
      );
    }
  });

  it("keeps room tournament participation in a bounded feature owner", () => {
    const page = readFileSync(join(root, "src/features/room/RoomRegistrationPage.tsx"), "utf8");
    const featurePath = "src/features/tournament-participation/TournamentParticipationCard.tsx";
    const feature = readFileSync(join(root, featurePath), "utf8");
    const bracketPath = "src/features/tournament-participation/TournamentMemberBracketSection.tsx";
    const bracket = readFileSync(join(root, bracketPath), "utf8");
    expect(page).toContain("<TournamentParticipationCard");
    expect(page).not.toContain("function TournamentParticipationCard(");
    expect(page).toContain("<TournamentMemberBracketSection");
    expect(page).not.toContain("function TournamentMemberBracketSection(");
    expect(feature.split("\n").length, featurePath).toBeLessThanOrEqual(500);
    expect(feature).not.toMatch(/from ["']@\/features\/admin\//);
    expect(feature).not.toMatch(/from ["']@\/routes\//);
    expect(bracket.split("\n").length, bracketPath).toBeLessThanOrEqual(500);
    expect(bracket).not.toMatch(/from ["']@\/features\/admin\//);
    expect(bracket).not.toMatch(/from ["']@\/routes\//);
  });

  it("keeps public room bracket workflows in bounded feature owners", () => {
    const page = readFileSync(join(root, "src/features/room/RoomRegistrationPage.tsx"), "utf8");
    expect(page).toContain('from "@/features/room-bracket/PublicRoomBracketSection"');
    for (const [path, limit] of [
      ["src/features/room-bracket/PublicRoomBracketSection.tsx", 500],
      ["src/features/room-bracket/RoundRobinEmbeddedPublic.tsx", 500],
      ["src/features/room-bracket/RoomMatchList.tsx", 500],
    ] as const) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(limit);
      expect(source, path).not.toMatch(/from ["']@\/routes\//);
      expect(source, path).not.toMatch(/from ["']@\/features\/admin\//);
    }
  });

  it("keeps public room participant rendering in a bounded feature owner", () => {
    const page = readFileSync(join(root, "src/features/room/RoomRegistrationPage.tsx"), "utf8");
    const path = "src/features/room-participants/PublicParticipantList.tsx";
    const source = readFileSync(join(root, path), "utf8");
    expect(page).toContain("<PublicParticipantList");
    expect(page).not.toContain("function PublicParticipantListImpl(");
    expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
    expect(source).not.toMatch(/from ["']@\/routes\//);
    expect(source).not.toMatch(/from ["']@\/features\/admin\//);
  });

  it("keeps submitted room confirmation and share actions in a bounded feature owner", () => {
    const page = readFileSync(join(root, "src/features/room/RoomRegistrationPage.tsx"), "utf8");
    const path = "src/features/room-confirmation/SubmittedConfirmationCard.tsx";
    const source = readFileSync(join(root, path), "utf8");
    expect(page).toContain("<SubmittedConfirmationCard");
    expect(page).not.toContain("function ShareMyTeamButton(");
    expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
    expect(source).not.toMatch(/from ["']@\/routes\//);
    expect(source).not.toMatch(/from ["']@\/features\/admin\//);
  });

  it("keeps the room URL as a thin route over a bounded registration page", () => {
    const routePath = "src/routes/room.$roomCode.tsx";
    const route = readFileSync(join(root, routePath), "utf8");
    const featurePath = "src/features/room/RoomRegistrationPage.tsx";
    const feature = readFileSync(join(root, featurePath), "utf8");
    expect(route.split("\n").length, routePath).toBeLessThanOrEqual(250);
    expect(route).toContain('createFileRoute("/room/$roomCode")');
    expect(route).toContain("Route.useParams()");
    expect(route).toContain("<RoomRegistrationPage roomCode={roomCode} />");
    expect(feature.split("\n").length, featurePath).toBeLessThanOrEqual(700);
    expect(feature).not.toMatch(/from ["']@\/routes\//);
    expect(feature).not.toMatch(/from ["']@\/features\/admin\//);
  });

  it("keeps signed-in Home composition and supporting workflows in bounded owners", () => {
    const pagePath = "src/components/HomeTab.tsx";
    const page = readFileSync(join(root, pagePath), "utf8");
    expect(page.split("\n").length, pagePath).toBeLessThanOrEqual(700);
    for (const path of [
      "src/components/home/HomeSupportingSections.tsx",
      "src/components/home/HomeChampionShowcase.tsx",
      "src/components/home/HomeUpcomingEventCard.tsx",
      "src/components/home/HomeCarouselMedia.tsx",
      "src/components/home/homeTypes.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source).not.toMatch(/from ["']@\/routes\//);
      expect(source).not.toMatch(/from ["']@\/features\/admin\//);
    }
    expect(page).toContain("<HomeChampionSection"); // owners split for the Pen V01.3 Home
    expect(page).toContain("<HomeSocialLinks");
    expect(page).toContain("<HomeUpcomingEventCard");
  });

  it("keeps Tournament public and bracket projections in a bounded internal module", () => {
    const source = readFileSync(join(root, "convex/tournament_public_projection.ts"), "utf8");
    expect(source.split("\n").length).toBeLessThanOrEqual(500);
    expect(source).not.toMatch(/from ["']\.\/tournaments["']/);
  });

  it("keeps Tournament match handlers bounded behind the public facade", () => {
    for (const path of ["convex/tournament_match_args.ts", "convex/tournament_match_handlers.ts"]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(700);
      expect(source, path).not.toMatch(/from ["']\.\/tournaments["']/);
    }
  });

  it("keeps Tournament registration and team generation handlers behind bounded internal modules", () => {
    for (const path of [
      "convex/tournament_api_validation.ts",
      "convex/tournament_team_helpers.ts",
      "convex/tournament_registration_args.ts",
      "convex/tournament_registration_handlers.ts",
      "convex/tournament_team_generation_args.ts",
      "convex/tournament_team_generation_handler.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(700);
      expect(source, path).not.toMatch(/from ["']\.\/tournaments["']/);
    }
  });

  it("keeps Tournament lifecycle handlers behind bounded internal modules", () => {
    for (const path of [
      "convex/tournament_lifecycle_args.ts",
      "convex/tournament_lifecycle_handlers.ts",
      "convex/tournament_lifecycle_helpers.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(700);
      expect(source, path).not.toMatch(/from ["']\.\/tournaments["']/);
    }
  });

  it("keeps Tournament advancement and publication handlers behind bounded internal modules", () => {
    for (const path of ["convex/tournament_stage_args.ts", "convex/tournament_stage_handlers.ts"]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(700);
      expect(source, path).not.toMatch(/from ["']\.\/tournaments["']/);
    }
  });

  it("keeps Tournament deletion planning behind bounded internal modules", () => {
    for (const path of [
      "convex/tournament_delete_args.ts",
      "convex/tournament_delete_handlers.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(700);
      expect(source, path).not.toMatch(/from ["']\.\/tournaments["']/);
    }
  });

  it("keeps Tournament room administration behind bounded internal modules", () => {
    for (const path of [
      "convex/tournament_room_admin_args.ts",
      "convex/tournament_room_admin_handlers.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(700);
      expect(source, path).not.toMatch(/from ["']\.\/tournaments["']/);
    }
  });

  it("keeps Tournament team naming and participant identity repair behind bounded modules", () => {
    for (const path of [
      "convex/tournament_identity_admin_args.ts",
      "convex/tournament_identity_admin_handlers.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(700);
      expect(source, path).not.toMatch(/from ["']\.\/tournaments["']/);
    }
  });

  it("keeps Tournament admin reads behind a bounded query owner", () => {
    for (const path of [
      "convex/tournament_admin_query_args.ts",
      "convex/tournament_admin_query_handlers.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(700);
      expect(source, path).not.toMatch(/from ["']\.\/tournaments["']/);
    }
  });

  it("keeps Tournament public and bracket queries behind bounded owners", () => {
    for (const path of [
      "convex/tournament_public_query_args.ts",
      "convex/tournament_public_query_handlers.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(700);
      expect(source, path).not.toMatch(/from ["']\.\/tournaments["']/);
    }
  });

  it("keeps Tournament stage planning and application behind bounded owners", () => {
    for (const path of [
      "convex/tournament_stage_management_args.ts",
      "convex/tournament_stage_management_handlers.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(700);
      expect(source, path).not.toMatch(/from ["']\.\/tournaments["']/);
    }
  });

  it("keeps Tournament stage diagnostics and repair behind bounded owners", () => {
    for (const path of [
      "convex/tournament_stage_recovery_args.ts",
      "convex/tournament_stage_recovery_handlers.ts",
    ]) {
      const source = readFileSync(join(root, path), "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(700);
      expect(source, path).not.toMatch(/from ["']\.\/tournaments["']/);
    }
  });
});
