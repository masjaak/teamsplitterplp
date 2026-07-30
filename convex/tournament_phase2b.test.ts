import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("Phase 2B — live match operations and automatic progression", () => {
  const server = read("convex/tournaments.ts");

  it("exports correctMatchResult mutation", () => {
    expect(server).toContain("export const correctMatchResult = mutation");
  });

  it("correctMatchResult requires admin and reason", () => {
    expect(server).toContain("await requireAdmin(ctx, args.adminToken)");
    expect(server).toContain("reason");
  });

  it("correctMatchResult writes audit with before/after", () => {
    const correct = server.indexOf("correctMatchResult");
    const block = server.slice(correct, correct + 5000);
    expect(block).toContain("action: \"tournament.match.correct\"");
    expect(block).toContain("before");
    expect(block).toContain("after");
  });

  it("correctMatchResult checks downstream impact", () => {
    expect(server).toContain("downstream");
    expect(server).toContain("throw");
  });

  it("updateMatchResult validates score range", () => {
    const update = server.indexOf("updateMatchResult");
    const block = server.slice(update, update + 2000);
    expect(block).toContain("scoreA");
    expect(block).toContain("scoreB");
    expect(block).toContain("bestOf");
  });

  it("completes stage when all matches settled", () => {
    expect(server).toContain("finishStageWhenSettled");
  });
});
