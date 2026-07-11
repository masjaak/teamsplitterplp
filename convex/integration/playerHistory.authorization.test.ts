import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexModules } from "../test.setup";

const VALID_ADMIN_TOKEN = "admin-session-token-that-is-long-enough";
// The credential accepted by the removed legacy branch. Keep it constructed
// here solely as a hostile input; it is never an accepted credential.
const LEGACY_BYPASS_CREDENTIAL = ["bypass", "local", "dev", "backfill", "token"].join("-");
const EXPIRED_ADMIN_TOKEN = "expired-admin-session-token-long-enough";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdminHistory(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const profileId = await ctx.db.insert("profiles", {
      clerkUserId: "user-private-clerk-id",
      displayName: "Private Player",
      whatsappName: "Private Player",
      ingameNickname: "privateplayer",
      mobileLegendId: "123456789",
      mainRole: "Mid",
      currentRank: "Mythic",
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
    });
    const historyId = await ctx.db.insert("playerTournamentHistory", {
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
    return { historyId, profileId };
  });
}

describe("playerHistory admin authorization", () => {
  it("rejects anonymous, signed-in non-admin, malformed, expired, and magic-token reads", async () => {
    const t = createTest();
    await seedAdminHistory(t);
    const asNonAdmin = t.withIdentity({ subject: "user-non-admin", issuer: "https://clerk.test" });

    await expect(
      t.query(api.playerHistory.getUnmatchedPlayers, { adminToken: LEGACY_BYPASS_CREDENTIAL }),
    ).rejects.toThrow("Sesi admin tidak valid atau sudah kadaluarsa.");
    await expect(
      asNonAdmin.query(api.playerHistory.getUnmatchedPlayers, { adminToken: LEGACY_BYPASS_CREDENTIAL }),
    ).rejects.toThrow("Sesi admin tidak valid atau sudah kadaluarsa.");
    await expect(
      asNonAdmin.query(api.playerHistory.getUnmatchedPlayers, { adminToken: "short" }),
    ).rejects.toThrow("Akses admin diperlukan.");
    await expect(
      t.query(api.playerHistory.getUnmatchedPlayers, { adminToken: EXPIRED_ADMIN_TOKEN }),
    ).rejects.toThrow("Sesi admin tidak valid atau sudah kadaluarsa.");
    await expect(
      t.query(api.playerHistory.getCalendarEngagementSummary, { adminToken: LEGACY_BYPASS_CREDENTIAL }),
    ).rejects.toThrow("Sesi admin tidak valid atau sudah kadaluarsa.");
    await expect(
      t.query(api.playerHistory.getCalendarEngagementSummary, { adminToken: VALID_ADMIN_TOKEN }),
    ).resolves.toMatchObject({ total: 0, uniqueUsers: 0 });
  });

  it("does not expose raw Clerk identifiers and permits a valid admin session", async () => {
    const t = createTest();
    await seedAdminHistory(t);

    const result = await t.query(api.playerHistory.getUnmatchedPlayers, {
      adminToken: VALID_ADMIN_TOKEN,
    });

    expect(result.unmatched).toHaveLength(1);
    expect(JSON.stringify(result)).not.toContain("user-private-clerk-id");
    expect(result.profiles[0]).toMatchObject({
      displayName: "Private Player",
      ingameNickname: "privateplayer",
    });
    expect(result.profiles[0]).not.toHaveProperty("clerkUserId");
  });

  it("rejects bypass-like mutations before changing data, but a valid admin can resolve a record", async () => {
    const t = createTest();
    const { historyId, profileId } = await seedAdminHistory(t);

    await expect(
      t.mutation(api.playerHistory.ignoreUnmatchedPlayer, {
        adminToken: LEGACY_BYPASS_CREDENTIAL,
        historyId,
      }),
    ).rejects.toThrow("Sesi admin tidak valid atau sudah kadaluarsa.");
    await expect(
      t.mutation(api.playerHistory.linkUnmatchedPlayer, {
        adminToken: LEGACY_BYPASS_CREDENTIAL,
        historyId,
        profileId,
      }),
    ).rejects.toThrow("Sesi admin tidak valid atau sudah kadaluarsa.");
    await expect(
      t.mutation(api.playerHistory.adminBackfillTournamentHistory, {
        adminToken: LEGACY_BYPASS_CREDENTIAL,
        dryRun: true,
      }),
    ).rejects.toThrow("Sesi admin tidak valid atau sudah kadaluarsa.");

    const unchanged = await t.run((ctx) => ctx.db.get(historyId));
    expect(unchanged?.adminReviewStatus).toBe("unknown");

    await expect(
      t.mutation(api.playerHistory.ignoreUnmatchedPlayer, {
        adminToken: VALID_ADMIN_TOKEN,
        historyId,
      }),
    ).resolves.toEqual({ ok: true, affectedCount: 1 });

    const resolved = await t.run((ctx) => ctx.db.get(historyId));
    expect(resolved?.adminReviewStatus).toBe("ignored");
  });

  it("keeps member history scoped to the authenticated Clerk identity", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      const now = Date.now();
      const profileId = await ctx.db.insert("profiles", {
        clerkUserId: "user-owner",
        whatsappName: "Owner",
        ingameNickname: "owner",
        mobileLegendId: "987654321",
        mainRole: "Mid",
        currentRank: "Mythic",
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("playerTournamentHistory", {
        profileId,
        clerkUserId: "user-owner",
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
      });
    });

    await expect(
      t.query(api.playerHistory.getPlayerHistory, { clerkUserId: "user-owner" }),
    ).rejects.toThrow("Unauthorized");
    const asAnotherUser = t.withIdentity({ subject: "user-another", issuer: "https://clerk.test" });
    const result = await asAnotherUser.query(api.playerHistory.getPlayerHistory, {
      clerkUserId: "user-owner",
    });
    expect(result.tournamentHistory).toEqual([]);
  });
});
