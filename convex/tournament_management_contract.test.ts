import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("tournament management persistence contract", () => {
  const schema = readFileSync("convex/schema.ts", "utf8");
  const server = readFileSync("convex/tournaments.ts", "utf8");

  it("uses additive tournament, stage, participant, and match entities", () => {
    for (const table of [
      "tournaments: defineTable",
      "tournamentStages: defineTable",
      "tournamentParticipants: defineTable",
      "tournamentMatches: defineTable",
    ]) {
      expect(schema).toContain(table);
    }
  });

  it("keeps preview read-only and apply admin-only, versioned, and idempotent", () => {
    expect(server).toContain("export const previewStage = query");
    expect(server).toContain("export const applyStage = mutation");
    expect(server).toContain("await requireAdmin(ctx, args.adminToken)");
    expect(server).toContain("expectedRevision");
    expect(server).toContain("previewToken");
    expect(server).toContain("appliedRevision");
  });

  it("never routes new tournament apply through the destructive legacy reset", () => {
    expect(server).not.toContain("deleteAllBracketsForRoom");
    expect(server).not.toContain("resetBracket");
    expect(server).not.toMatch(/ctx\.db\.delete\([^)]*tournamentMatches/);
  });

  it("exposes a runtime capability query for frontend readiness", () => {
    expect(server).toContain("export const getRuntimeCapabilities = query");
    expect(server).toContain("tournamentBackendAvailable: true");
    expect(server).toContain("contractVersion: 1");
  });

  it("supports all required participant modes and stage types", () => {
    expect(server).toContain('"individual"');
    expect(server).toContain('"team"');
    expect(server).toContain('"round_robin"');
    expect(server).toContain('"single_elimination"');
    expect(server).toContain('"double_elimination"');
  });
});
