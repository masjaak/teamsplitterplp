import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexModules } from "../test.setup";

const ADMIN_AUTHORIZATION_ERROR = "Akses admin ditolak.";
const VALID_ADMIN_TOKEN = "admin-session-token-that-is-long-enough";
const EXPIRED_ADMIN_TOKEN = "expired-admin-session-token-long-enough";
// Exact former bypass, kept only as a hostile regression input.
const FORMER_BYPASS_TOKEN = ["bypass", "local", "dev", "backfill", "token"].join("-");

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedPlayerHistory(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const ownerProfileId = await ctx.db.insert("profiles", {
      clerkUserId: "user-owner-private-clerk-id",
      displayName: "Owner",
      whatsappName: "Owner",
      ingameNickname: "owner",
      mobileLegendId: "123456789",
      mainRole: "Mid",
      currentRank: "Mythic",
      memberStatus: "verified_member",
      submittedAt: now,
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta",
      reasonToJoin: "History",
      cultureConsent: true,
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
    });
    const targetHistoryId = await ctx.db.insert("playerTournamentHistory", {
      tournamentId: "tournament-1",
      roomCode: "room-1",
      tournamentName: "Security Test Tournament",
      seasonLabel: "Season 1",
      teamName: "Test Team",
      rosterSnapshot: [],
      playerNameSnapshot: "Unmatched Player",
      mlbbNicknameSnapshot: "unmatched-player",
      achievementLabels: [],
      createdAt: now,
      updatedAt: now,
      source: "test",
      deterministicKey: "unmatched-player-history",
      adminReviewStatus: "unknown",
    });
    const unrelatedHistoryId = await ctx.db.insert("playerTournamentHistory", {
      profileId: ownerProfileId,
      clerkUserId: "user-owner-private-clerk-id",
      tournamentId: "owner-tournament",
      roomCode: "owner-room",
      tournamentName: "Owner Tournament",
      seasonLabel: "Season 1",
      teamName: "Owner Team",
      rosterSnapshot: [],
      playerNameSnapshot: "Owner",
      mlbbNicknameSnapshot: "owner",
      achievementLabels: [],
      createdAt: now,
      updatedAt: now,
      source: "test",
      deterministicKey: "owner-history",
      adminReviewStatus: "linked",
    });
    const targetMatchId = await ctx.db.insert("playerMatchHistory", {
      tournamentId: "tournament-1",
      roomCode: "room-1",
      matchId: "match-target",
      teamName: "Test Team",
      opponentTeamName: "Opponent",
      roundLabel: "Final",
      scoreFor: 2,
      scoreAgainst: 1,
      result: "win",
      createdAt: now,
      updatedAt: now,
      deterministicKey: "match-target_nick_unmatched-player",
    });
    const unrelatedMatchId = await ctx.db.insert("playerMatchHistory", {
      tournamentId: "tournament-1",
      roomCode: "room-1",
      matchId: "match-unrelated",
      teamName: "Other Team",
      opponentTeamName: "Opponent",
      roundLabel: "Final",
      scoreFor: 0,
      scoreAgainst: 2,
      result: "loss",
      createdAt: now,
      updatedAt: now,
      deterministicKey: "match-unrelated_nick_someone-else",
    });
    await ctx.db.insert("adminSessions", {
      token: VALID_ADMIN_TOKEN,
      expiresAt: now + 60_000,
      createdAt: now,
      label: "Security test admin",
    });
    await ctx.db.insert("adminSessions", {
      token: EXPIRED_ADMIN_TOKEN,
      expiresAt: now - 1,
      createdAt: now,
      label: "Expired security test admin",
    });
    return { ownerProfileId, targetHistoryId, unrelatedHistoryId, targetMatchId, unrelatedMatchId };
  });
}

async function expectAdminDenied(operation: Promise<unknown>) {
  await expect(operation).rejects.toThrow(ADMIN_AUTHORIZATION_ERROR);
}

describe("playerHistory authorization integration", () => {
  it("rejects anonymous and signed-in non-admin callers before every admin query returns data", async () => {
    const t = createTest();
    await seedPlayerHistory(t);
    const signedInNonAdmin = t.withIdentity({
      subject: "user-signed-in-non-admin",
      issuer: "https://clerk.test",
    });

    await expectAdminDenied(t.query(api.playerHistory.getUnmatchedPlayers, { adminToken: "" }));
    await expectAdminDenied(t.query(api.playerHistory.getCalendarEngagementSummary, { adminToken: "" }));
    await expectAdminDenied(
      signedInNonAdmin.query(api.playerHistory.getUnmatchedPlayers, { adminToken: "malformed" }),
    );
    await expectAdminDenied(
      signedInNonAdmin.query(api.playerHistory.getCalendarEngagementSummary, { adminToken: "malformed" }),
    );
  });

  it("rejects empty, malformed, expired, and former hardcoded admin credentials", async () => {
    const t = createTest();
    await seedPlayerHistory(t);

    for (const adminToken of ["", "malformed", EXPIRED_ADMIN_TOKEN, FORMER_BYPASS_TOKEN]) {
      await expectAdminDenied(t.query(api.playerHistory.getUnmatchedPlayers, { adminToken }));
      await expectAdminDenied(t.query(api.playerHistory.getCalendarEngagementSummary, { adminToken }));
    }
  });

  it("rejects the former hardcoded playerHistory admin bypass without returning rows or modifying rows", async () => {
    const t = createTest();
    const { ownerProfileId, targetHistoryId, unrelatedHistoryId } = await seedPlayerHistory(t);

    await expectAdminDenied(
      t.query(api.playerHistory.getUnmatchedPlayers, { adminToken: FORMER_BYPASS_TOKEN }),
    );
    await expectAdminDenied(
      t.mutation(api.playerHistory.ignoreUnmatchedPlayer, {
        adminToken: FORMER_BYPASS_TOKEN,
        historyId: targetHistoryId,
      }),
    );
    await expectAdminDenied(
      t.mutation(api.playerHistory.linkUnmatchedPlayer, {
        adminToken: FORMER_BYPASS_TOKEN,
        historyId: targetHistoryId,
        profileId: ownerProfileId,
      }),
    );
    await expectAdminDenied(
      t.mutation(api.playerHistory.adminBackfillTournamentHistory, {
        adminToken: FORMER_BYPASS_TOKEN,
        dryRun: false,
      }),
    );

    const rows = await t.run(async (ctx) => ({
      target: await ctx.db.get(targetHistoryId),
      unrelated: await ctx.db.get(unrelatedHistoryId),
      tournaments: await ctx.db.query("playerTournamentHistory").collect(),
      matches: await ctx.db.query("playerMatchHistory").collect(),
    }));
    expect(rows.target?.adminReviewStatus).toBe("unknown");
    expect(rows.unrelated?.adminReviewStatus).toBe("linked");
    expect(rows.tournaments).toHaveLength(2);
    expect(rows.matches).toHaveLength(2);
  });

  it("allows a valid admin to receive the safe projection and mutate only the selected record", async () => {
    const t = createTest();
    const { ownerProfileId, targetHistoryId, unrelatedHistoryId, targetMatchId, unrelatedMatchId } =
      await seedPlayerHistory(t);

    const result = await t.query(api.playerHistory.getUnmatchedPlayers, {
      adminToken: VALID_ADMIN_TOKEN,
    });
    expect(result.unmatched).toHaveLength(1);
    expect(result.profiles).toEqual([
      expect.objectContaining({ id: expect.any(String), displayName: "Owner", ingameNickname: "owner" }),
    ]);
    expect(JSON.stringify(result)).not.toContain("user-owner-private-clerk-id");
    expect(result.profiles[0]).not.toHaveProperty("clerkUserId");
    expect(Object.keys(result.profiles[0]).sort()).toEqual(["displayName", "id", "ingameNickname"]);
    await expect(
      t.query(api.playerHistory.getCalendarEngagementSummary, { adminToken: VALID_ADMIN_TOKEN }),
    ).resolves.toEqual({ total: 0, uniqueUsers: 0, byFormat: { google: 0, ics: 0 }, topRooms: [] });

    await expect(
      t.mutation(api.playerHistory.linkUnmatchedPlayer, {
        adminToken: VALID_ADMIN_TOKEN,
        historyId: targetHistoryId,
        profileId: ownerProfileId,
      }),
    ).resolves.toEqual({ ok: true, affectedCount: 2 });

    const rows = await t.run(async (ctx) => ({
      target: await ctx.db.get(targetHistoryId),
      unrelated: await ctx.db.get(unrelatedHistoryId),
      targetMatch: await ctx.db.get(targetMatchId),
      unrelatedMatch: await ctx.db.get(unrelatedMatchId),
    }));
    expect(rows.target?.adminReviewStatus).toBe("linked");
    expect(rows.target?.profileId).toBe(ownerProfileId);
    expect(rows.unrelated?.adminReviewStatus).toBe("linked");
    expect(rows.targetMatch?.profileId).toBe(ownerProfileId);
    expect(rows.unrelatedMatch?.profileId).toBeUndefined();
  });

  it("keeps member-owned history private to the authenticated owner", async () => {
    const t = createTest();
    await seedPlayerHistory(t);
    const owner = t.withIdentity({
      subject: "user-owner-private-clerk-id",
      issuer: "https://clerk.test",
    });
    const anotherMember = t.withIdentity({ subject: "user-another", issuer: "https://clerk.test" });

    await expect(t.query(api.playerHistory.getPlayerHistory, {})).rejects.toThrow("Unauthorized");
    await expect(owner.query(api.playerHistory.getPlayerHistory, {})).resolves.toMatchObject({
      tournamentsParticipated: 1,
      tournamentHistory: [expect.objectContaining({ tournamentId: "owner-tournament" })],
    });
    await expect(anotherMember.query(api.playerHistory.getPlayerHistory, {})).resolves.toMatchObject({
      tournamentsParticipated: 0,
      tournamentHistory: [],
      matchHistory: [],
    });
  });
});
