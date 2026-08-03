import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexModules } from "../test.setup";

const NOW = Date.parse("2026-08-02T12:00:00Z");

function createTest() {
  return convexTest(schema, convexModules);
}

function profile(clerkUserId: string, nickname: string) {
  return {
    clerkUserId,
    displayName: nickname,
    whatsappName: nickname,
    ingameNickname: nickname.toLowerCase(),
    ingameNicknameDisplay: nickname,
    mobileLegendId: `${clerkUserId.length}12345678`,
    mainRole: "Mid",
    currentRank: "Mythic",
    memberStatus: "verified_member" as const,
    submittedAt: NOW,
    province: "DKI Jakarta",
    cityOrRegency: "Jakarta",
    reasonToJoin: "History fixture",
    cultureConsent: true,
    participationStatus: "active",
    allowNotifications: true,
    calendarConnected: false,
    registrationMode: "solo",
    createdAt: NOW,
    updatedAt: NOW,
  };
}

async function seedCanonicalHistory(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const ownerProfileId = await ctx.db.insert("profiles", profile("history-owner", "Owner"));
    const opponentProfileId = await ctx.db.insert(
      "profiles",
      profile("history-opponent", "Opponent"),
    );

    const roomId = await ctx.db.insert("rooms", {
      roomCode: "canonical-individual",
      title: "Canonical Cup",
      status: "Open",
      matchTime: "19.00",
      matchAt: "2026-08-17T12:00:00.000Z",
      registrationDeadline: "18.00",
      maxPlayers: 64,
      closedMessage: "Closed",
      registrationState: "closed",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const ownerPlayerId = await ctx.db.insert("players", {
      name: "Owner",
      nickname: "Owner",
      mainRole: "Midlaner",
      secondaryRole: "",
      rank: "Mythic",
      status: "Ready",
      isValid: true,
      roomId,
      roomCode: "canonical-individual",
      clerkUserId: "history-owner",
      profileId: ownerProfileId,
      participationMode: "solo",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const opponentPlayerId = await ctx.db.insert("players", {
      name: "Opponent",
      nickname: "Opponent",
      mainRole: "Goldlaner",
      secondaryRole: "",
      rank: "Mythic",
      status: "Ready",
      isValid: true,
      roomId,
      roomCode: "canonical-individual",
      clerkUserId: "history-opponent",
      profileId: opponentProfileId,
      participationMode: "solo",
      createdAt: NOW + 1,
      updatedAt: NOW + 1,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Canonical Cup",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "single_elimination",
      status: "draft",
      revision: 1,
      createdAt: NOW,
      updatedAt: NOW,
      createdBy: "fixture",
      updatedBy: "fixture",
    });
    const ownerParticipantId = await ctx.db.insert("tournamentParticipants", {
      tournamentId,
      sourceType: "player",
      sourcePlayerId: ownerPlayerId,
      sourceProfileId: ownerProfileId,
      displayName: "Owner",
      status: "selected",
      seed: 1,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const opponentParticipantId = await ctx.db.insert("tournamentParticipants", {
      tournamentId,
      sourceType: "player",
      sourcePlayerId: opponentPlayerId,
      sourceProfileId: opponentProfileId,
      displayName: "Opponent",
      status: "selected",
      seed: 2,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const stageId = await ctx.db.insert("tournamentStages", {
      tournamentId,
      order: 1,
      type: "single_elimination",
      name: "Final",
      status: "ready",
      config: "{}",
      participantIds: [ownerParticipantId, opponentParticipantId],
      appliedRevision: 1,
      revision: 1,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const matchId = await ctx.db.insert("tournamentMatches", {
      tournamentId,
      stageId,
      matchKey: "final-1",
      bracketSection: "winner",
      round: 1,
      matchNumber: 1,
      participantAId: ownerParticipantId,
      participantBId: opponentParticipantId,
      status: "scheduled",
      bestOf: 3,
      revision: 1,
      createdAt: NOW,
      updatedAt: NOW,
    });

    const roomOnlyId = await ctx.db.insert("rooms", {
      roomCode: "room-only",
      title: "Room Only Event",
      status: "Closed",
      matchTime: "20.00",
      matchAt: "2026-08-20T13:00:00.000Z",
      registrationDeadline: "19.00",
      maxPlayers: 40,
      closedMessage: "Closed",
      registrationState: "closed",
      createdAt: NOW + 2,
      updatedAt: NOW + 2,
    });
    await ctx.db.insert("players", {
      name: "Owner",
      nickname: "Owner",
      mainRole: "Midlaner",
      secondaryRole: "",
      rank: "Mythic",
      status: "Ready",
      isValid: true,
      roomId: roomOnlyId,
      roomCode: "room-only",
      clerkUserId: "history-owner",
      profileId: ownerProfileId,
      participationMode: "solo",
      createdAt: NOW + 2,
      updatedAt: NOW + 2,
    });

    await ctx.db.insert("playerTournamentHistory", {
      profileId: ownerProfileId,
      tournamentId: String(tournamentId),
      roomCode: "canonical-individual",
      tournamentName: "Canonical Cup legacy duplicate",
      seasonLabel: "Legacy",
      teamName: "Legacy Team",
      rosterSnapshot: [],
      playerNameSnapshot: "Owner",
      mlbbNicknameSnapshot: "Owner",
      achievementLabels: [],
      createdAt: NOW - 1,
      updatedAt: NOW,
      source: "test",
      deterministicKey: "exact-canonical-duplicate",
      adminReviewStatus: "linked",
    });
    await ctx.db.insert("playerMatchHistory", {
      profileId: ownerProfileId,
      tournamentId: String(tournamentId),
      roomCode: "canonical-individual",
      matchId: String(matchId),
      teamName: "Legacy Team",
      opponentTeamName: "Legacy Opponent",
      roundLabel: "Legacy Final",
      scoreFor: 0,
      scoreAgainst: 0,
      result: "draw",
      createdAt: NOW - 1,
      updatedAt: NOW,
      deterministicKey: "exact-canonical-match-duplicate",
    });
    await ctx.db.insert("playerTournamentHistory", {
      profileId: ownerProfileId,
      tournamentId: "legacy-other-id",
      roomCode: "canonical-individual",
      tournamentName: "Canonical Cup",
      seasonLabel: "Legacy",
      teamName: "Legacy Team",
      rosterSnapshot: [],
      playerNameSnapshot: "Owner",
      mlbbNicknameSnapshot: "Owner",
      achievementLabels: [],
      createdAt: NOW - 2,
      updatedAt: NOW,
      source: "test",
      deterministicKey: "same-name-not-same-entity",
      adminReviewStatus: "linked",
    });

    return {
      ownerProfileId,
      tournamentId,
      stageId,
      matchId,
      ownerParticipantId,
      opponentParticipantId,
    };
  });
}

const owner = (t: ReturnType<typeof createTest>) =>
  t.withIdentity({ subject: "history-owner", issuer: "https://clerk.test" });

describe("canonical user History derived read model", () => {
  it("maps the explicit tournament lifecycle without treating registration close as completion", async () => {
    const transitions = [
      ["draft", "upcoming"],
      ["registration_open", "upcoming"],
      ["registration_closed", "upcoming"],
      ["ready", "ready"],
      ["ongoing", "ongoing"],
      ["completed", "completed"],
      ["archived", "archived"],
    ] as const;
    for (const [status, expected] of transitions) {
      const t = createTest();
      const ids = await seedCanonicalHistory(t);
      await t.run(async (ctx) => ctx.db.patch(ids.tournamentId, { status }));
      const page = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {});
      const tournament = page.items.find(
        (item) => item.type === "tournament" && item.data.tournamentId === ids.tournamentId,
      );
      expect(tournament?.data.lifecycle).toBe(expected);
    }
  });

  it("shows one canonical individual tournament and one room-only registration", async () => {
    const t = createTest();
    const ids = await seedCanonicalHistory(t);
    const page = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {});
    const canonical = page.items.filter(
      (item) => item.type === "tournament" && item.data.source === "canonical",
    );
    expect(canonical).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: `tournament:${ids.tournamentId}:profile:${ids.ownerProfileId}`,
          data: expect.objectContaining({ participantMode: "individual", lifecycle: "upcoming" }),
        }),
        expect.objectContaining({ data: expect.objectContaining({ roomCode: "room-only" }) }),
      ]),
    );
    expect(canonical.filter((item) => item.data.roomCode === "canonical-individual")).toHaveLength(
      1,
    );
    const scheduled = page.items.find((item) => item.type === "match")?.data;
    expect(scheduled).toMatchObject({ result: "scheduled" });
    expect(scheduled).not.toHaveProperty("scoreFor");
    expect(scheduled).not.toHaveProperty("scoreAgainst");
  });

  it("reacts to title, schedule, start, score correction, winner, and completion on the same keys", async () => {
    const t = createTest();
    const ids = await seedCanonicalHistory(t);
    const before = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {});
    await t.run(async (ctx) => {
      const tournament = await ctx.db.get(ids.tournamentId);
      if (!tournament) throw new Error("fixture tournament missing");
      const room = await ctx.db.get(tournament.roomId);
      if (!room) throw new Error("fixture room missing");
      await ctx.db.patch(room._id, { matchAt: "2026-08-18T12:00:00.000Z" });
      await ctx.db.patch(ids.tournamentId, { name: "Canonical Cup Updated", status: "ongoing" });
      await ctx.db.patch(ids.stageId, { status: "active" });
      await ctx.db.patch(ids.matchId, {
        scoreA: 2,
        scoreB: 1,
        winnerParticipantId: ids.ownerParticipantId,
        loserParticipantId: ids.opponentParticipantId,
        status: "finished",
        nextMatchKey: "next-round",
      });
    });
    const ongoing = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {});
    const tournament = ongoing.items.find((item) => item.key.startsWith("tournament:"));
    const match = ongoing.items.find((item) => item.type === "match");
    expect(tournament).toMatchObject({
      key: before.items.find((item) => item.key.startsWith("tournament:"))?.key,
      data: { tournamentName: "Canonical Cup Updated", lifecycle: "ongoing" },
    });
    expect(match).toMatchObject({
      key: `match:${ids.matchId}:profile:${ids.ownerProfileId}`,
      data: { result: "win", scoreFor: 2, scoreAgainst: 1, advanced: true },
    });

    await t.run(async (ctx) => {
      await ctx.db.patch(ids.matchId, { scoreA: 3, scoreB: 1 });
      await ctx.db.patch(ids.tournamentId, {
        status: "completed",
        championParticipantId: ids.ownerParticipantId,
        completedAt: NOW + 10,
      });
    });
    const completed = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {});
    expect(completed.items.filter((item) => item.key === match?.key)).toHaveLength(1);
    expect(completed.items.find((item) => item.key === match?.key)?.data).toMatchObject({
      scoreFor: 3,
      result: "win",
    });
    expect(completed.items.find((item) => item.key === tournament?.key)?.data).toMatchObject({
      lifecycle: "completed",
      resultLabel: "Champion",
    });
  });

  it("deduplicates only exact canonical IDs and preserves ambiguous same-name legacy rows", async () => {
    const t = createTest();
    const ids = await seedCanonicalHistory(t);
    const page = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {});
    const exact = page.items.filter(
      (item) => item.type === "tournament" && item.data.tournamentId === ids.tournamentId,
    );
    expect(exact).toHaveLength(1);
    expect(
      page.items.some(
        (item) => item.type === "tournament" && item.data.tournamentId === "legacy-other-id",
      ),
    ).toBe(true);
  });

  it("ignores client owner injection and never returns another profile participant", async () => {
    const t = createTest();
    await seedCanonicalHistory(t);
    const page = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {
      clerkUserId: "history-opponent",
    });
    expect(JSON.stringify(page)).not.toContain("history-opponent");
    expect(
      page.items.some(
        (item) => item.type === "tournament" && item.data.playerNameSnapshot === "Opponent",
      ),
    ).toBe(false);
  });

  it("deduplicates duplicate owned room rows by the stable room/profile key", async () => {
    const t = createTest();
    const ids = await seedCanonicalHistory(t);
    await t.run(async (ctx) => {
      const room = await ctx.db
        .query("rooms")
        .withIndex("by_roomCode", (q) => q.eq("roomCode", "room-only"))
        .unique();
      if (!room) throw new Error("fixture room missing");
      await ctx.db.insert("players", {
        name: "Owner duplicate",
        nickname: "Owner duplicate",
        mainRole: "Midlaner",
        secondaryRole: "",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
        roomId: room._id,
        roomCode: room.roomCode,
        clerkUserId: "history-owner",
        profileId: ids.ownerProfileId,
        createdAt: NOW + 3,
        updatedAt: NOW + 3,
      });
    });
    const page = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {});
    expect(
      page.items.filter((item) => item.type === "tournament" && item.data.roomCode === "room-only"),
    ).toHaveLength(1);
  });

  it("keeps a room registration after close/full and maps an explicit withdrawal", async () => {
    const t = createTest();
    await seedCanonicalHistory(t);
    const roomAndPlayer = await t.run(async (ctx) => {
      const room = await ctx.db
        .query("rooms")
        .withIndex("by_roomCode", (q) => q.eq("roomCode", "room-only"))
        .unique();
      if (!room) throw new Error("fixture room missing");
      const player = await ctx.db
        .query("players")
        .withIndex("by_roomId_clerkUserId", (q) =>
          q.eq("roomId", room._id).eq("clerkUserId", "history-owner"),
        )
        .unique();
      if (!player) throw new Error("fixture player missing");
      await ctx.db.patch(room._id, { registrationState: "closed", maxPlayers: 1 });
      return { roomId: room._id, playerId: player._id };
    });
    const closed = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {});
    const key = `room:${roomAndPlayer.roomId}:profile:`;
    expect(closed.items.find((item) => item.key.startsWith(key))?.data).toMatchObject({
      lifecycle: "registered",
    });

    await t.run(async (ctx) => {
      await ctx.db.patch(roomAndPlayer.playerId, { isValid: false, status: "Batal" });
    });
    const withdrawn = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {});
    expect(withdrawn.items.find((item) => item.key.startsWith(key))?.data).toMatchObject({
      lifecycle: "cancelled",
      participantStatus: "withdrawn",
    });
  });

  it("reports a canonical BYE without score or win fabrication", async () => {
    const t = createTest();
    const ids = await seedCanonicalHistory(t);
    await t.run(async (ctx) => {
      await ctx.db.patch(ids.matchId, {
        participantBId: undefined,
        status: "bye",
      });
    });
    const page = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {});
    const match = page.items.find((item) => item.type === "match")?.data;
    expect(match).toMatchObject({ result: "bye", matchStatus: "bye" });
    expect(match).not.toHaveProperty("scoreFor");
    expect(match).not.toHaveProperty("scoreAgainst");
  });

  it("fails closed when a team participant has no exact profile relation", async () => {
    const t = createTest();
    const ids = await seedCanonicalHistory(t);
    await t.run(async (ctx) => {
      const roomId = await ctx.db.insert("rooms", {
        roomCode: "current-team-room",
        title: "Current Team Cup",
        status: "Open",
        matchTime: "20.00",
        matchAt: "2026-08-21T13:00:00.000Z",
        registrationDeadline: "19.00",
        maxPlayers: 20,
        closedMessage: "Closed",
        createdAt: NOW,
        updatedAt: NOW,
      });
      await ctx.db.insert("players", {
        name: "Owner",
        nickname: "Owner",
        mainRole: "Midlaner",
        secondaryRole: "",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
        roomId,
        roomCode: "current-team-room",
        clerkUserId: "history-owner",
        profileId: ids.ownerProfileId,
        teamName: "Current Squad",
        createdAt: NOW,
        updatedAt: NOW,
      });
      const tournamentId = await ctx.db.insert("tournaments", {
        roomId,
        name: "Current Team Cup",
        participantMode: "team",
        teamSize: 5,
        formatPreset: "single_elimination",
        status: "ready",
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        createdBy: "fixture",
        updatedBy: "fixture",
      });
      await ctx.db.insert("tournamentParticipants", {
        tournamentId,
        sourceType: "team",
        sourceTeamName: "Current Squad",
        displayName: "Current Squad Display",
        status: "selected",
        seed: 1,
        createdAt: NOW,
        updatedAt: NOW,
      });
      await ctx.db.insert("tournamentParticipants", {
        tournamentId,
        sourceType: "team",
        sourceTeamName: "Season 2 Squad",
        displayName: "Season 2 Squad",
        status: "selected",
        seed: 2,
        createdAt: NOW,
        updatedAt: NOW,
      });
    });
    const page = await owner(t).query(api.playerHistory.getPlayerHistoryPage, {});
    const team = page.items.find(
      (item) => item.type === "tournament" && item.data.roomCode === "current-team-room",
    );
    expect(team?.data).toMatchObject({ participantMode: "room", lifecycle: "registered" });
    expect(page.items.some((item) => item.data.participantMode === "team")).toBe(false);
    expect(JSON.stringify(team)).not.toContain("Season 2 Squad");
  });

  it.each([
    ["pending_review", undefined],
    ["verified_member", "blocked"],
  ] as const)("rejects ineligible member state %s/%s", async (memberStatus, moderationStatus) => {
    const t = createTest();
    await t.run(async (ctx) => {
      await ctx.db.insert("profiles", {
        ...profile("ineligible-owner", "Ineligible"),
        memberStatus,
        moderationStatus,
      });
    });
    await expect(
      t
        .withIdentity({ subject: "ineligible-owner", issuer: "https://clerk.test" })
        .query(api.playerHistory.getPlayerHistoryPage, {}),
    ).rejects.toThrow("Akses member belum tersedia");
  });

  it("returns a safe empty page for an authenticated user without a profile", async () => {
    const t = createTest();
    await expect(
      t
        .withIdentity({ subject: "missing-profile", issuer: "https://clerk.test" })
        .query(api.playerHistory.getPlayerHistoryPage, {}),
    ).resolves.toEqual({ items: [], nextCursor: null, hasMore: false });
  });
});
