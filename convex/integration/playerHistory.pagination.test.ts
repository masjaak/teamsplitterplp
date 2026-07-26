import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexModules } from "../test.setup";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedHistory(
  t: ReturnType<typeof createTest>,
  { tournaments = 0, matches = 0, sameTimestamp = false } = {},
) {
  await t.run(async (ctx) => {
    const now = 1_750_000_000_000;
    const profileId = await ctx.db.insert("profiles", {
      clerkUserId: "clerk-history-owner-secret",
      displayName: "History Owner",
      whatsappName: "History Owner",
      ingameNickname: "history-owner",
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

    for (let index = 0; index < tournaments; index += 1) {
      const suffix = String(index).padStart(3, "0");
      await ctx.db.insert("playerTournamentHistory", {
        profileId,
        clerkUserId: "clerk-history-owner-secret",
        tournamentId: `tournament-${suffix}`,
        roomCode: `room-${suffix}`,
        tournamentName: `Tournament ${suffix}`,
        seasonLabel: "Season Test",
        teamName: "Test Team",
        rosterSnapshot: [],
        playerNameSnapshot: "History Owner",
        mlbbNicknameSnapshot: "history-owner",
        achievementLabels: [],
        createdAt: sameTimestamp ? now : now - index * 2,
        updatedAt: now,
        source: "test",
        deterministicKey: `tournament-${suffix}`,
        adminReviewStatus: "linked",
      });
    }

    for (let index = 0; index < matches; index += 1) {
      const suffix = String(index).padStart(3, "0");
      await ctx.db.insert("playerMatchHistory", {
        profileId,
        clerkUserId: "clerk-history-owner-secret",
        tournamentId: `tournament-${suffix}`,
        roomCode: `room-${suffix}`,
        matchId: `match-${suffix}`,
        teamName: "Test Team",
        opponentTeamName: "Opponent",
        roundLabel: "Round",
        matchDate: now - index * 2,
        scoreFor: 2,
        scoreAgainst: 1,
        result: "win",
        createdAt: sameTimestamp ? now : now - index * 2 - 1,
        updatedAt: now,
        deterministicKey: `match-${suffix}`,
      });
    }
  });
}

const owner = (t: ReturnType<typeof createTest>) =>
  t.withIdentity({ subject: "clerk-history-owner-secret", issuer: "https://clerk.test" });

describe("paginated member History", () => {
  it("rejects signed-out callers and derives the owner from server auth", async () => {
    const t = createTest();
    await seedHistory(t, { tournaments: 1 });

    await expect(t.query(api.playerHistory.getPlayerHistoryPage, {})).rejects.toThrow(
      "Unauthorized",
    );
    const result = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {
      clerkUserId: "another-user",
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0].data.tournamentId).toBe("tournament-000");
    expect(JSON.stringify(result)).not.toContain("clerk-history-owner-secret");
  });

  it("fails closed when the authenticated identity has ambiguous profile linkage", async () => {
    const t = createTest();
    await seedHistory(t, { tournaments: 1 });
    await t.run(async (ctx) => {
      const profile = await ctx.db
        .query("profiles")
        .withIndex("by_clerkUserId", (q) =>
          q.eq("clerkUserId", "clerk-history-owner-secret"),
        )
        .first();
      if (!profile) throw new Error("test profile missing");
      const { _id: _profileId, _creationTime: _created, ...duplicate } = profile;
      await ctx.db.insert("profiles", duplicate);
    });

    await expect(owner(t).query(api.playerHistory.getPlayerHistoryPage, {})).rejects.toThrow(
      "Linkage profile History ambigu",
    );
  });

  it.each([
    [0, 0],
    [1, 1],
    [25, 20],
    [125, 20],
  ])("bounds the first page for %i records", async (count, expected) => {
    const t = createTest();
    await seedHistory(t, { tournaments: count });
    const result = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {});
    expect(result.items).toHaveLength(expected);
    expect(result.hasMore).toBe(count > 20);
    expect(result.nextCursor === null).toBe(count <= 20);
  });

  it("clamps arbitrary client limits to the maximum", async () => {
    const t = createTest();
    await seedHistory(t, { tournaments: 70 });
    const result = await owner(t).query(api.playerHistory.getPlayerHistoryPage, { limit: 10_000 });
    expect(result.items).toHaveLength(50);
    expect(result.hasMore).toBe(true);
  });

  it("merges both sources with a deterministic timestamp/type/key order", async () => {
    const t = createTest();
    await seedHistory(t, { tournaments: 3, matches: 3, sameTimestamp: true });
    const result = await owner(t).query(api.playerHistory.getPlayerHistoryPage, { limit: 20 });
    expect(
      result.items.map((item) =>
        item.type === "tournament"
          ? `tournament:${item.data.tournamentName}`
          : `match:${item.data.matchId}`,
      ),
    ).toEqual([
      "tournament:Tournament 002",
      "tournament:Tournament 001",
      "tournament:Tournament 000",
      "match:match-002",
      "match:match-001",
      "match:match-000",
    ]);
  });

  it("uses an opaque cursor without duplicates or skipped records through the final page", async () => {
    const t = createTest();
    await seedHistory(t, { tournaments: 63, matches: 62, sameTimestamp: true });
    const seen: string[] = [];
    let cursor: string | null = null;
    let hasMore = true;

    while (hasMore) {
      const page = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {
        limit: 25,
        cursor: cursor ?? undefined,
      });
      seen.push(...page.items.map((item) => item.key));
      cursor = page.nextCursor;
      hasMore = page.hasMore;
      if (cursor) expect(() => JSON.parse(cursor!)).toThrow();
    }

    expect(seen).toHaveLength(125);
    expect(new Set(seen).size).toBe(125);
    expect(cursor).toBeNull();
  });

  it("rejects malformed cursors with a controlled error", async () => {
    const t = createTest();
    await seedHistory(t, { tournaments: 1 });
    await expect(
      owner(t).query(api.playerHistory.getPlayerHistoryPage, { cursor: "not-a-cursor" }),
    ).rejects.toThrow("Cursor History tidak valid.");
  });
});
