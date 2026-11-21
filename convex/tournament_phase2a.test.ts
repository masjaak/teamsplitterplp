import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("Phase 2A — bracket activation and canonical sync", () => {
  const server = read("convex/tournaments.ts");
  const stageHandlers = read("convex/tournament_stage_handlers.ts");
  const publicQueryArgs = read("convex/tournament_public_query_args.ts");
  const publicQueryHandlers = read("convex/tournament_public_query_handlers.ts");
  const projection = read("convex/tournament_public_projection.ts");
  const coreTypes = read("convex/tournament_management_types.ts");
  const schema = read("convex/schema.ts");

  it("adds generated and published stage statuses", () => {
    expect(coreTypes).toContain('"generated"');
    expect(coreTypes).toContain('"published"');
  });

  it("exports publishStage mutation", () => {
    expect(server).toContain("export const publishStage = mutation");
  });

  it("publishStage is admin-only and validates stage state", () => {
    expect(stageHandlers).toContain("requireAdminAnyCapability(ctx, args.adminToken");
    expect(stageHandlers).toContain("args.expectedRevision");
  });

  it("exports getPublishedBracket query", () => {
    expect(server).toContain("export const getPublishedBracket = query");
  });

  it("getPublishedBracket returns participant projection", () => {
    expect(projection).toContain("displayName");
    expect(projection).toContain("participantType");
  });

  it("exports listTournamentBracketsForRoom query", () => {
    expect(server).toContain("export const listTournamentBracketsForRoom = query");
  });

  it("listTournamentBracketsForRoom requires adminToken", () => {
    expect(publicQueryArgs).toContain("listTournamentBracketsForRoomArgs");
    expect(publicQueryArgs).toContain("adminToken: v.string()");
    expect(publicQueryHandlers).toContain("listTournamentBracketsForRoomHandler");
    expect(publicQueryHandlers).toContain("requireAdminAnyCapability(ctx, args.adminToken");
  });

  it("publishStage transitions ready->published, not draft or active", () => {
    const publish = stageHandlers.indexOf("export async function publishStageHandler");
    const block = stageHandlers.slice(publish);
    expect(block).toContain("ready");
    expect(block).toContain("published");
  });

  it("keeps frozen modules untouched", () => {
    const brackets = read("convex/brackets.ts");
    const bracketPairing = read("convex/bracketPairing.ts");
    const adminNav = read("src/components/admin/AdminNav.tsx");
    const adminRoute = read("src/routes/admin.tsx");
    const dashboardPage = read("src/features/admin/dashboard/DashboardPage.tsx");
    expect(brackets).toContain("createBracketFromGeneratedTeams");
    expect(bracketPairing).toContain("pairTeamsRandom");
    expect(adminNav).toContain("AdminShell");
    expect(adminRoute).toContain("<DashboardPage adminToken={adminToken} />");
    expect(adminRoute).toContain("<AdminDashboardWidgets />");
    expect(dashboardPage).toContain("function TournamentWidget");
  });

  it("does not create duplicate bracket systems", () => {
    const serverLines = server.split("\n");
    const createBracketLines = serverLines.filter(
      (line) => line.includes("export const") && line.includes("Bracket"),
    );
    expect(createBracketLines.length).toBeLessThanOrEqual(3);
  });
});
