import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin } from "./test_admin_helpers";

function createTest() { return convexTest(schema, convexModules); }
type Test = ReturnType<typeof createTest>;
async function setup(format = "single_elimination", teams = ["Alpha", "Beta", "Gamma", "Delta"]) {
  const t = createTest();
  const adminToken = await t.run(ctx => createTestAdmin(ctx, "legacy-bracket-baseline", ["bracket_match"]));
  await t.mutation(api.brackets.createBracketFromGeneratedTeams, { adminToken, roomCode: "legacy", title: "Legacy", teamNames: teams, tournamentFormat: format, creationMode: "manual" });
  return { t, adminToken };
}
async function matches(t: Test) { return t.query(api.brackets.listBracketMatchesByRoom, { roomCode: "legacy" }); }
async function win(t: Test, adminToken: string, match: Doc<"bracketMatches">) {
  return t.mutation(api.brackets.updateMatchResult, { adminToken, matchId: match._id, teamAScore: 2, teamBScore: 0, winnerTeamName: match.teamAName! });
}
async function member(t: Test, teamName: string) {
  return t.run(ctx => ctx.db.insert("players", { name: "Player", nickname: "Player", mainRole: "Mid", secondaryRole: "Flex", rank: "Epic", status: "Ready", isValid: true, teamName, roomCode: "legacy", createdAt: 1, updatedAt: 1 }));
}

// Bracket Active → Finished → Active; match Upcoming → Finished → Upcoming;
// permanently empty Bye is terminal, while unresolved feeder slots stay pending.
// Result/reset mutations preserve schedules; MVP persistence is independent.
describe("Legacy bracket persistence baseline", () => {
  it("propagates single-elimination winners, finishes and recursively resets without schedule changes", async () => {
    const { t, adminToken } = await setup();
    const first = (await matches(t)).filter(row => row.round === 1);
    const schedule = "2026-10-08T12:00:00.000Z";
    await t.mutation(api.brackets.setMatchTimesBulk, { adminToken, items: (await matches(t)).map(row => ({ matchId: row._id, matchTime: schedule })) });
    for (const match of first) await win(t, adminToken, match);
    const final = (await matches(t)).find(row => row.round === 2)!;
    expect([final.teamAName, final.teamBName]).toEqual(first.map(row => row.teamAName));
    await win(t, adminToken, final);
    await expect(t.query(api.brackets.getBracketByRoom, { roomCode: "legacy" })).resolves.toMatchObject({ status: "Finished", championTeamName: final.teamAName });
    await t.mutation(api.brackets.resetMatchResult, { adminToken, matchId: first[0]._id });
    const after = await matches(t);
    expect(after.find(row => row._id === first[0]._id)).toMatchObject({ status: "Upcoming" });
    const resetFinal = after.find(row => row._id === final._id)!;
    expect(resetFinal.status).toBe("Upcoming"); expect(resetFinal.teamAName).toBeUndefined();
    expect(resetFinal.winnerTeamName).toBeUndefined();
    expect(after.every(row => row.matchTime === schedule)).toBe(true);
    await expect(t.query(api.brackets.getBracketByRoom, { roomCode: "legacy" })).resolves.toMatchObject({ status: "Active" });
  });

  it("propagates and clears double-elimination winner and loser slots", async () => {
    const { t, adminToken } = await setup("double_elimination");
    const first = (await matches(t)).find(row => row.round === 1 && row.bracketSection === "winner")!;
    await win(t, adminToken, first);
    const after = await matches(t);
    const winnerTarget = after.find(row => row._id === first.nextMatchId)!;
    const loserTarget = after.find(row => row._id === first.loserNextMatchId)!;
    expect(first.nextSlot === "B" ? winnerTarget.teamBName : winnerTarget.teamAName).toBe(first.teamAName);
    expect(first.loserNextSlot === "B" ? loserTarget.teamBName : loserTarget.teamAName).toBe(first.teamBName);
    await t.mutation(api.brackets.resetMatchResult, { adminToken, matchId: first._id });
    const reset = await matches(t);
    const winnerReset = reset.find(row => row._id === winnerTarget._id)!;
    const loserReset = reset.find(row => row._id === loserTarget._id)!;
    expect(first.nextSlot === "B" ? winnerReset.teamBName : winnerReset.teamAName).toBeUndefined();
    expect(first.loserNextSlot === "B" ? loserReset.teamBName : loserReset.teamAName).toBeUndefined();
  });

  it.each([false, true])("distinguishes pending feeder from permanent empty BYE (empty=%s)", async empty => {
    const t = createTest(); const adminToken = await t.run(ctx => createTestAdmin(ctx, "legacy-bracket-empty", ["bracket_match"]));
    const ids = await t.run(async ctx => {
      const bracketId = await ctx.db.insert("brackets", { roomCode: "legacy", title: "Legacy", mode: "Single Elimination", tournamentFormat: "single_elimination", status: "Active", createdAt: 1, updatedAt: 1 });
      const common = { bracketId, roomCode: "legacy", status: "Upcoming", createdAt: 1, updatedAt: 1 };
      const target = await ctx.db.insert("bracketMatches", { ...common, round: 2, matchNumber: 3, slotBBye: empty });
      const root = await ctx.db.insert("bracketMatches", { ...common, round: 1, matchNumber: 1, teamAName: "Alpha", teamBName: "Beta", nextMatchId: target, nextSlot: "A" });
      if (!empty) await ctx.db.insert("bracketMatches", { ...common, round: 1, matchNumber: 2, teamAName: "Gamma", teamBName: "Delta", nextMatchId: target, nextSlot: "B" });
      return { root, target };
    });
    await win(t, adminToken, (await matches(t)).find(row => row._id === ids.root)!);
    const target = (await matches(t)).find(row => row._id === ids.target)!;
    expect(target).toMatchObject({ teamAName: "Alpha", status: empty ? "Bye" : "Upcoming" });
    if (empty) expect(target.byeTeamName).toBe("Alpha"); else expect(target.winnerTeamName).toBeUndefined();
  });

  it("finishes round robin from all persisted matches and resets standings/champion", async () => {
    const { t, adminToken } = await setup("round_robin", ["Alpha", "Beta", "Gamma"]);
    const all = await matches(t); expect(all).toHaveLength(3);
    for (const match of all) await win(t, adminToken, match);
    const finished = await t.query(api.brackets.getBracketBoard, { roomCode: "legacy" });
    expect(finished.bracket?.status).toBe("Finished"); expect(finished.standings).toHaveLength(3);
    expect(finished.bracket?.championTeamName).toBe(finished.standings![0].teamName);
    await t.mutation(api.brackets.resetMatchResult, { adminToken, matchId: all[0]._id });
    const reset = await t.query(api.brackets.getBracketBoard, { roomCode: "legacy" });
    expect(reset.bracket?.status).toBe("Active"); expect(reset.bracket?.championTeamName).toBeUndefined();
    expect(reset.matches.filter(row => row.status === "Finished")).toHaveLength(2);
  });

  it("persists/clears MVP independently and keeps the existing result-reset MVP contract", async () => {
    const { t, adminToken } = await setup(); const first = (await matches(t))[0];
    const mvpPlayerId = await member(t, first.teamAName!);
    await t.mutation(api.brackets.setMatchMvp, { adminToken, matchId: first._id, mvpPlayerId });
    await win(t, adminToken, first);
    await t.mutation(api.brackets.resetMatchResult, { adminToken, matchId: first._id });
    expect((await matches(t)).find(row => row._id === first._id)?.mvpPlayerId).toBe(mvpPlayerId);
    await t.mutation(api.brackets.setMatchMvp, { adminToken, matchId: first._id });
    expect((await matches(t)).find(row => row._id === first._id)?.mvpPlayerId).toBeUndefined();
    const wrong = await member(t, "Other Team");
    await expect(t.mutation(api.brackets.setMatchMvp, { adminToken, matchId: first._id, mvpPlayerId: wrong })).rejects.toThrow("Player MVP harus dari Team A atau Team B match ini.");
  });

  it("preserves bulk schedule input-count semantics and single-time clearing", async () => {
    const { t, adminToken } = await setup(); const first = (await matches(t))[0];
    const missing = await t.run(async ctx => {
      const { _id, _creationTime, ...fields } = first;
      const id = await ctx.db.insert("bracketMatches", fields); await ctx.db.delete(id); return id;
    });
    await expect(t.mutation(api.brackets.setMatchTimesBulk, { adminToken, items: [{ matchId: first._id, matchTime: " 21:00 " }, { matchId: missing, matchTime: "ignored" }] })).resolves.toEqual({ updated: 2 });
    expect((await matches(t))[0].matchTime).toBe("21:00");
    await t.mutation(api.brackets.setMatchTime, { adminToken, matchId: first._id, matchTime: "" });
    expect((await matches(t))[0].matchTime).toBeUndefined();
  });

  it("creates/configures/starts a draft bracket and clears only legacy bracket tables on reset", async () => {
    const t = createTest(); const adminToken = await t.run(ctx => createTestAdmin(ctx, "legacy-bracket-builder", ["bracket_match"]));
    await t.mutation(api.brackets.createTournamentStructure, { adminToken, roomCode: "legacy", title: "Builder", teamCount: 4, tournamentFormat: "single_elimination", creationMode: "manual" });
    const first = (await matches(t)).filter(row => row.round === 1);
    await t.mutation(api.brackets.assignTeamToSlot, { adminToken, matchId: first[0]._id, slot: "A", teamName: "Alpha" });
    await t.mutation(api.brackets.autoAssignTeams, { adminToken, roomCode: "legacy", teamNames: ["Alpha", "Beta", "Gamma", "Delta"], mode: "seeded" });
    await t.mutation(api.brackets.startTournament, { adminToken, roomCode: "legacy" });
    await expect(t.query(api.brackets.getBracketByRoom, { roomCode: "legacy" })).resolves.toMatchObject({ status: "Active" });
    const playerId = await member(t, "Alpha");
    await t.mutation(api.brackets.resetBracket, { adminToken, roomCode: "legacy" });
    await expect(t.query(api.brackets.getBracketByRoom, { roomCode: "legacy" })).resolves.toBeNull();
    await expect(matches(t)).resolves.toEqual([]); await expect(t.query(api.brackets.listBrackets, {})).resolves.toEqual([]);
    expect(await t.run(ctx => ctx.db.get(playerId))).not.toBeNull();
  });
});
