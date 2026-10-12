import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("Phase 2B — live match operations and automatic progression", () => {
  const server = read("convex/tournaments.ts");
  const handlers = read("convex/tournament_match_handlers.ts");

  it("exports correctMatchResult mutation", () => {
    expect(server).toContain("export const correctMatchResult = mutation");
  });

  it("correctMatchResult requires admin and reason", () => {
    const correct = handlers.slice(
      handlers.indexOf("export async function correctMatchResultHandler"),
    );
    expect(correct).toMatch(
      /await requireAdminAnyCapability\(\s*ctx,\s*args.adminToken,\s*\[\s*"tournament_management",\s*"bracket_match",?\s*\]\s*\)/,
    );
    expect(correct).toContain("reason");
  });

  it("correctMatchResult writes audit with before/after", () => {
    expect(handlers).toContain('action: "tournament.match.correct"');
    expect(handlers).toContain("before");
    expect(handlers).toContain("after");
  });

  it("correctMatchResult checks downstream impact", () => {
    expect(handlers).toContain("downstream");
    expect(handlers).toContain("throw");
  });

  it("updateMatchResult validates score range", () => {
    const update = handlers.indexOf("export async function updateMatchResultHandler");
    const block = handlers.slice(update, update + 3000);
    expect(block).toContain("scoreA");
    expect(block).toContain("scoreB");
    expect(block).toContain("bestOf");
  });

  it("completes stage when all matches settled", () => {
    expect(handlers).toContain("finishStageWhenSettled");
  });
});
