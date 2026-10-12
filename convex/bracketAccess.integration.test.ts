import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

function createTest() {
  return convexTest(schema, convexModules);
}
type Test = ReturnType<typeof createTest>;
async function fixture(t: Test, permissions: string[], superadmin = false) {
  const adminToken = "bracket-target-administrator";
  const seedToken = "bracket-bootstrap-administrator";
  await t.run(async (ctx) => {
    await createTestSuperadmin(ctx, seedToken);
    if (superadmin) await createTestSuperadmin(ctx, adminToken, { label: "Bracket Actor" });
    else await createTestAdmin(ctx, adminToken, permissions, { label: "Bracket Actor" });
  });
  const ids = await t.run(async (ctx) => {
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "bracket-canonical",
      title: "Canonical",
      status: "Open",
      registrationState: "closed",
      matchTime: "",
      matchAt: "2026-10-08T12:00:00Z",
      registrationDeadline: "",
      maxPlayers: 4,
      closedMessage: "",
      timezoneLabel: "WIB",
      createdAt: 1,
      updatedAt: 1,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Canonical",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "single_elimination",
      status: "draft",
      revision: 1,
      createdAt: 1,
      updatedAt: 1,
      createdBy: "Fixture",
      updatedBy: "Fixture",
    });
    const participantIds = [];
    for (let index = 1; index <= 4; index++) {
      const playerId = await ctx.db.insert("players", {
        roomId,
        roomCode: "bracket-canonical",
        name: `Player ${index}`,
        nickname: `Player ${index}`,
        mainRole: "Midlaner",
        secondaryRole: "",
        rank: "Epic",
        status: "Ready",
        isValid: true,
        createdAt: index,
        updatedAt: 1,
      });
      participantIds.push(
        await ctx.db.insert("tournamentParticipants", {
          tournamentId,
          sourceType: "player",
          sourcePlayerId: playerId,
          displayName: `Player ${index}`,
          identityStatus: "complete",
          status: "selected",
          seed: index,
          createdAt: 1,
          updatedAt: 1,
        }),
      );
    }
    const stageId = await ctx.db.insert("tournamentStages", {
      tournamentId,
      order: 1,
      type: "single_elimination",
      name: "Opening",
      status: "configured",
      config: JSON.stringify({
        groupCount: 1,
        bestOf: 1,
        pointsWin: 3,
        pointsLoss: 0,
        seedingMethod: "manual",
      }),
      participantIds,
      revision: 1,
      createdAt: 1,
      updatedAt: 1,
    });
    const alphaPlayerId = await ctx.db.insert("players", {
      roomCode: "legacy-active",
      name: "Alpha member",
      nickname: "Alpha member",
      mainRole: "Midlaner",
      secondaryRole: "",
      rank: "Epic",
      status: "Ready",
      isValid: true,
      teamName: "Alpha",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("matchAttendance", {
      roomId,
      clerkUserId: "fixture-member",
      status: "present",
      notes: "private attendance marker",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("tournamentResponses", {
      roomId,
      clerkUserId: "fixture-member",
      response: "yes",
      note: "private RSVP marker",
      createdAt: 1,
      updatedAt: 1,
    });
    return { roomId, tournamentId, stageId, alphaPlayerId };
  });
  await t.mutation(api.brackets.createBracketFromGeneratedTeams, {
    adminToken: seedToken,
    roomCode: "legacy-active",
    title: "Legacy",
    teamNames: ["Alpha", "Beta", "Gamma", "Delta"],
    tournamentFormat: "single_elimination",
    creationMode: "manual",
  });
  const activeMatchId = (
    await t.query(api.brackets.listBracketMatchesByRoom, { roomCode: "legacy-active" })
  ).find((row) => row.round === 1 && (row.teamAName === "Alpha" || row.teamBName === "Alpha"))!._id;
  await t.mutation(api.brackets.createTournamentStructure, {
    adminToken: seedToken,
    roomCode: "legacy-builder",
    title: "Builder",
    teamCount: 4,
    tournamentFormat: "single_elimination",
    creationMode: "manual",
  });
  await t.mutation(api.brackets.autoAssignTeams, {
    adminToken: seedToken,
    roomCode: "legacy-builder",
    teamNames: ["Alpha", "Beta", "Gamma", "Delta"],
    mode: "seeded",
  });
  const draftMatchId = (
    await t.query(api.brackets.listBracketMatchesByRoom, { roomCode: "legacy-builder" })
  ).find((row) => row.round === 1)!._id;
  return { ...ids, activeMatchId, draftMatchId, adminToken };
}

async function seedActiveCanonicalMatch(t: Test, f: Fixture) {
  return await t.run(async (ctx) => {
    const participants = await ctx.db
      .query("tournamentParticipants")
      .withIndex("by_tournamentId", (q) => q.eq("tournamentId", f.tournamentId))
      .take(4);
    const now = Date.now();
    await ctx.db.patch(f.tournamentId, { status: "ongoing", activeStageId: f.stageId });
    await ctx.db.patch(f.stageId, { status: "active", appliedRevision: 1 });
    return await ctx.db.insert("tournamentMatches", {
      tournamentId: f.tournamentId,
      stageId: f.stageId,
      matchKey: "se-bracket-operator-final",
      round: 1,
      matchNumber: 1,
      participantAId: participants[0]._id,
      participantBId: participants[1]._id,
      status: "scheduled",
      bestOf: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
  });
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
type Operation = {
  name: string;
  shared?: boolean;
  invoke: (t: Test, f: Fixture) => Promise<unknown>;
};
const sharedArgs = (f: Fixture) => ({
  adminToken: f.adminToken,
  tournamentId: f.tournamentId,
  stageId: f.stageId,
  expectedRevision: 1,
});
const operations: Operation[] = [
  {
    name: "tournaments.list",
    shared: true,
    invoke: (t, f) => t.query(api.tournaments.list, { adminToken: f.adminToken }),
  },
  {
    name: "tournaments.getAdmin",
    shared: true,
    invoke: (t, f) =>
      t.query(api.tournaments.getAdmin, { adminToken: f.adminToken, tournamentId: f.tournamentId }),
  },
  {
    name: "tournaments.previewStage",
    shared: true,
    invoke: (t, f) => t.query(api.tournaments.previewStage, sharedArgs(f)),
  },
  {
    name: "tournaments.applyStage",
    shared: true,
    invoke: (t, f) =>
      t.mutation(api.tournaments.applyStage, {
        ...sharedArgs(f),
        previewToken: "denied-fixture-token",
      }),
  },
  {
    name: "tournaments.publishStage",
    shared: true,
    invoke: (t, f) => t.mutation(api.tournaments.publishStage, sharedArgs(f)),
  },
  {
    name: "tournaments.startStage",
    shared: true,
    invoke: (t, f) =>
      t.mutation(api.tournaments.startStage, {
        adminToken: f.adminToken,
        tournamentId: f.tournamentId,
        stageId: f.stageId,
      }),
  },
  {
    name: "brackets.resetBracket",
    shared: true,
    invoke: (t, f) =>
      t.mutation(api.brackets.resetBracket, {
        adminToken: f.adminToken,
        roomCode: "legacy-active",
      }),
  },
  {
    name: "brackets.createBracketFromGeneratedTeams",
    invoke: (t, f) =>
      t.mutation(api.brackets.createBracketFromGeneratedTeams, {
        adminToken: f.adminToken,
        roomCode: "legacy-new",
        title: "New",
        teamNames: ["Alpha", "Beta", "Gamma", "Delta"],
        tournamentFormat: "single_elimination",
        creationMode: "manual",
      }),
  },
  {
    name: "brackets.updateMatchResult",
    invoke: (t, f) =>
      t.mutation(api.brackets.updateMatchResult, {
        adminToken: f.adminToken,
        matchId: f.activeMatchId,
        teamAScore: 2,
        teamBScore: 0,
        winnerTeamName: "Alpha",
      }),
  },
  {
    name: "brackets.resetMatchResult",
    invoke: (t, f) =>
      t.mutation(api.brackets.resetMatchResult, {
        adminToken: f.adminToken,
        matchId: f.activeMatchId,
      }),
  },
  {
    name: "brackets.setMatchTimesBulk",
    invoke: (t, f) =>
      t.mutation(api.brackets.setMatchTimesBulk, {
        adminToken: f.adminToken,
        items: [{ matchId: f.activeMatchId, matchTime: "21:00" }],
      }),
  },
  {
    name: "brackets.setMatchTime",
    invoke: (t, f) =>
      t.mutation(api.brackets.setMatchTime, {
        adminToken: f.adminToken,
        matchId: f.activeMatchId,
        matchTime: "21:00",
      }),
  },
  {
    name: "brackets.setMatchMvp",
    invoke: (t, f) =>
      t.mutation(api.brackets.setMatchMvp, {
        adminToken: f.adminToken,
        matchId: f.activeMatchId,
        mvpPlayerId: f.alphaPlayerId,
      }),
  },
  {
    name: "brackets.createTournamentStructure",
    invoke: (t, f) =>
      t.mutation(api.brackets.createTournamentStructure, {
        adminToken: f.adminToken,
        roomCode: "legacy-new-builder",
        title: "New",
        teamCount: 4,
        tournamentFormat: "single_elimination",
        creationMode: "manual",
      }),
  },
  {
    name: "brackets.assignTeamToSlot",
    invoke: (t, f) =>
      t.mutation(api.brackets.assignTeamToSlot, {
        adminToken: f.adminToken,
        matchId: f.draftMatchId,
        slot: "A",
        teamName: "Alpha",
      }),
  },
  {
    name: "brackets.autoAssignTeams",
    invoke: (t, f) =>
      t.mutation(api.brackets.autoAssignTeams, {
        adminToken: f.adminToken,
        roomCode: "legacy-builder",
        teamNames: ["Alpha", "Beta", "Gamma", "Delta"],
        mode: "seeded",
      }),
  },
  {
    name: "brackets.startTournament",
    invoke: (t, f) =>
      t.mutation(api.brackets.startTournament, {
        adminToken: f.adminToken,
        roomCode: "legacy-builder",
      }),
  },
  {
    name: "attendance.getRoomAttendance",
    invoke: (t, f) =>
      t.query(api.attendance.getRoomAttendance, { adminToken: f.adminToken, roomId: f.roomId }),
  },
  {
    name: "attendance.adminMarkAttendance",
    invoke: (t, f) =>
      t.mutation(api.attendance.adminMarkAttendance, {
        adminToken: f.adminToken,
        roomId: f.roomId,
        clerkUserId: "fixture-member",
        status: "late",
        notes: "New private note",
        notedBy: "Actor",
      }),
  },
  {
    name: "attendance.clearAttendance",
    invoke: (t, f) =>
      t.mutation(api.attendance.clearAttendance, {
        adminToken: f.adminToken,
        roomId: f.roomId,
        clerkUserId: "fixture-member",
      }),
  },
  {
    name: "tournamentResponses.listResponsesForRoom",
    invoke: (t, f) =>
      t.query(api.tournamentResponses.listResponsesForRoom, {
        adminToken: f.adminToken,
        roomId: f.roomId,
      }),
  },
];
async function snapshot(t: Test) {
  return t.run(async (ctx) => ({
    tables: await Promise.all(
      (
        [
          "rooms",
          "players",
          "tournaments",
          "tournamentStages",
          "tournamentParticipants",
          "tournamentMatches",
          "brackets",
          "bracketMatches",
          "matchAttendance",
          "tournamentResponses",
          "auditLogs",
        ] as const
      ).map((table) => ctx.db.query(table).collect()),
    ),
    scheduled: await ctx.db.system.query("_scheduled_functions").collect(),
  }));
}

// Access transition: unrelated active grant denies; each relevant grant and
// superadmin admits. Domain lifecycle remains configured → ready → published → active.
describe("Bracket capability parity", () => {
  it.each(operations)(
    "rejects unrelated active admin at $name without data changes",
    async ({ invoke }) => {
      const t = createTest();
      const f = await fixture(t, ["hermes_ops"]);
      const before = await snapshot(t);
      await expect(invoke(t, f)).rejects.toThrow(/Tidak memiliki izin/);
      expect(await snapshot(t)).toEqual(before);
    },
  );
  it.each(operations.filter((operation) => !operation.shared))(
    "rejects tournament-only admin at $name",
    async ({ invoke }) => {
      const t = createTest();
      const f = await fixture(t, ["tournament_management"]);
      const before = await snapshot(t);
      await expect(invoke(t, f)).rejects.toThrow("Tidak memiliki izin 'bracket_match'.");
      expect(await snapshot(t)).toEqual(before);
    },
  );
  it.each(["missing", "expired", "pending", "disabled"] as const)(
    "keeps %s sessions denied at shared and bracket-only boundaries",
    async (state) => {
      const t = createTest();
      const f = await fixture(t, ["bracket_match"]);
      await t.run(async (ctx) => {
        const session = await ctx.db
          .query("adminSessions")
          .withIndex("by_token", (q) => q.eq("token", f.adminToken))
          .unique();
        const access = await ctx.db
          .query("adminAccess")
          .withIndex("by_adminId", (q) => q.eq("adminId", session!.adminId!))
          .unique();
        if (state === "missing") await ctx.db.delete(session!._id);
        if (state === "expired") await ctx.db.patch(session!._id, { expiresAt: 0 });
        if (state === "pending" || state === "disabled")
          await ctx.db.patch(access!._id, { status: state });
      });
      const before = await snapshot(t);
      const error = {
        data: {
          code: state === "expired" ? "ADMIN_SESSION_EXPIRED" : "ADMIN_SESSION_INVALID",
          message: "Akses admin ditolak.",
        },
      };
      await expect(
        t.query(api.tournaments.getAdmin, {
          adminToken: f.adminToken,
          tournamentId: f.tournamentId,
        }),
      ).rejects.toMatchObject(error);
      await expect(
        t.mutation(api.brackets.setMatchTime, {
          adminToken: f.adminToken,
          matchId: f.activeMatchId,
          matchTime: "21:00",
        }),
      ).rejects.toMatchObject(error);
      expect(await snapshot(t)).toEqual(before);
    },
  );
  it.each(["bracket_match", "tournament_management", "superadmin"])(
    "preserves shared workflow for %s",
    async (capability) => {
      const t = createTest();
      const f = await fixture(t, [capability], capability === "superadmin");
      expect(
        (await t.query(api.tournaments.list, { adminToken: f.adminToken })).some(
          (row) => row._id === f.tournamentId,
        ),
      ).toBe(true);
      await expect(
        t.query(api.tournaments.getAdmin, {
          adminToken: f.adminToken,
          tournamentId: f.tournamentId,
        }),
      ).resolves.toMatchObject({ tournament: { _id: f.tournamentId } });
      const preview = await t.query(api.tournaments.previewStage, sharedArgs(f));
      await t.mutation(api.tournaments.applyStage, {
        ...sharedArgs(f),
        previewToken: preview.previewToken,
      });
      await t.mutation(api.tournaments.publishStage, sharedArgs(f));
      await t.run(async (ctx) => {
        expect(await ctx.db.get(f.stageId)).toMatchObject({ status: "published" });
        expect(await ctx.db.get(f.tournamentId)).toMatchObject({
          revision: 2,
          updatedBy: "Bracket Actor",
        });
        await ctx.db.patch(f.tournamentId, { status: "ongoing" });
      });
      await t.mutation(api.tournaments.startStage, {
        adminToken: f.adminToken,
        tournamentId: f.tournamentId,
        stageId: f.stageId,
      });
      const canonicalBefore = await t.run(async (ctx) =>
        Promise.all(
          (["players", "tournamentParticipants", "tournamentMatches"] as const).map((table) =>
            ctx.db.query(table).collect(),
          ),
        ),
      );
      await t.mutation(api.brackets.resetBracket, {
        adminToken: f.adminToken,
        roomCode: "legacy-active",
      });
      expect(
        await t.query(api.brackets.getBracketByRoom, { roomCode: "legacy-active" }),
      ).toBeNull();
      expect(
        await t.run(async (ctx) =>
          Promise.all(
            (["players", "tournamentParticipants", "tournamentMatches"] as const).map((table) =>
              ctx.db.query(table).collect(),
            ),
          ),
        ),
      ).toEqual(canonicalBefore);
      await t.run(async (ctx) => {
        expect(await ctx.db.get(f.stageId)).toMatchObject({ status: "active" });
        expect(
          (await ctx.db.query("auditLogs").collect())
            .filter((row) => row.action.startsWith("tournament."))
            .every((row) => row.actorLabel === "Bracket Actor"),
        ).toBe(true);
      });
    },
  );
  it("allows bracket_match to schedule and resolve canonical matches without granting format access", async () => {
    const t = createTest();
    const f = await fixture(t, ["bracket_match"]);
    const canonicalMatchId = await seedActiveCanonicalMatch(t, f);
    const scheduledAt = Date.now() + 60_000;

    await expect(
      t.mutation(api.tournaments.setTournamentMatchSchedule, {
        adminToken: f.adminToken,
        tournamentId: f.tournamentId,
        matchId: canonicalMatchId,
        scheduledAt,
      }),
    ).resolves.toMatchObject({ updated: true });
    await expect(
      t.mutation(api.tournaments.updateMatchResult, {
        adminToken: f.adminToken,
        matchId: canonicalMatchId,
        scoreA: 1,
        scoreB: 0,
        confirmEarlyStart: true,
      }),
    ).resolves.toMatchObject({ completed: true, tournamentCompleted: true });

    const result = await t.run(async (ctx) => ({
      match: await ctx.db.get(canonicalMatchId),
      tournament: await ctx.db.get(f.tournamentId),
    }));
    expect(result.match).toMatchObject({ status: "finished", scheduledAt, scoreA: 1, scoreB: 0 });
    expect(result.tournament?.status).toBe("completed");
    await expect(
      t.mutation(api.tournaments.correctMatchResult, {
        adminToken: f.adminToken,
        matchId: canonicalMatchId,
        scoreA: 0,
        scoreB: 1,
        reason: "Bracket operator correction",
      }),
    ).resolves.toMatchObject({ completed: true, idempotent: false });
    await expect(t.run((ctx) => ctx.db.get(f.tournamentId))).resolves.toMatchObject({
      status: "completed",
      championParticipantId: expect.anything(),
    });
    await expect(
      t.mutation(api.tournaments.saveFormat, {
        adminToken: f.adminToken,
        tournamentId: f.tournamentId,
        formatPreset: "double_elimination",
        groupCount: 1,
        topN: 2,
        bestOf: 1,
      }),
    ).rejects.toThrow("Tidak memiliki izin 'tournament_management'.");
  });
  it("denies canonical match writes to an unrelated capability without mutation", async () => {
    const t = createTest();
    const f = await fixture(t, ["hermes_ops"]);
    const canonicalMatchId = await seedActiveCanonicalMatch(t, f);
    const before = await snapshot(t);
    await expect(
      t.mutation(api.tournaments.setTournamentMatchSchedule, {
        adminToken: f.adminToken,
        tournamentId: f.tournamentId,
        matchId: canonicalMatchId,
        scheduledAt: Date.now() + 60_000,
      }),
    ).rejects.toThrow(/Tidak memiliki izin/);
    await expect(
      t.mutation(api.tournaments.updateMatchResult, {
        adminToken: f.adminToken,
        matchId: canonicalMatchId,
        scoreA: 1,
        scoreB: 0,
      }),
    ).rejects.toThrow(/Tidak memiliki izin/);
    expect(await snapshot(t)).toEqual(before);
  });
  it.each([false, true])(
    "preserves bracket detail and legacy writes (superadmin=%s)",
    async (superadmin) => {
      const t = createTest();
      const f = await fixture(t, ["bracket_match"], superadmin);
      await t.mutation(api.brackets.setMatchTime, {
        adminToken: f.adminToken,
        matchId: f.activeMatchId,
        matchTime: "21:00",
      });
      await t.mutation(api.brackets.setMatchMvp, {
        adminToken: f.adminToken,
        matchId: f.activeMatchId,
        mvpPlayerId: f.alphaPlayerId,
      });
      const active = await t.run((ctx) => ctx.db.get(f.activeMatchId));
      await t.mutation(api.brackets.updateMatchResult, {
        adminToken: f.adminToken,
        matchId: f.activeMatchId,
        teamAScore: 2,
        teamBScore: 0,
        winnerTeamName: active!.teamAName!,
      });
      await t.mutation(api.brackets.resetMatchResult, {
        adminToken: f.adminToken,
        matchId: f.activeMatchId,
      });
      await expect(t.run((ctx) => ctx.db.get(f.activeMatchId))).resolves.toMatchObject({
        status: "Upcoming",
        matchTime: "21:00",
        mvpPlayerId: f.alphaPlayerId,
      });
      await t.mutation(api.brackets.startTournament, {
        adminToken: f.adminToken,
        roomCode: "legacy-builder",
      });
      expect(
        JSON.stringify(
          await t.query(api.attendance.getRoomAttendance, {
            adminToken: f.adminToken,
            roomId: f.roomId,
          }),
        ),
      ).toContain("private attendance marker");
      expect(
        JSON.stringify(
          await t.query(api.tournamentResponses.listResponsesForRoom, {
            adminToken: f.adminToken,
            roomId: f.roomId,
          }),
        ),
      ).toContain("private RSVP marker");
      await expect(
        t.query(api.attendance.summarizeAttendance, { roomId: f.roomId }),
      ).resolves.toEqual({ present: 1, late: 0, absent: 0, no_show: 0, total: 1 });
      await expect(
        t.query(api.tournamentResponses.summarizeResponses, { roomId: f.roomId }),
      ).resolves.toEqual({ yes: 1, no: 0, maybe: 0, total: 1 });
      await t.mutation(api.attendance.adminMarkAttendance, {
        adminToken: f.adminToken,
        roomId: f.roomId,
        clerkUserId: "fixture-member",
        status: "late",
        notes: "New private note",
      });
      expect(
        JSON.stringify(
          await t.query(api.attendance.getRoomAttendance, {
            adminToken: f.adminToken,
            roomId: f.roomId,
          }),
        ),
      ).toContain("New private note");
      await t.mutation(api.attendance.clearAttendance, {
        adminToken: f.adminToken,
        roomId: f.roomId,
        clerkUserId: "fixture-member",
      });
      await expect(
        t.query(api.attendance.getRoomAttendance, { adminToken: f.adminToken, roomId: f.roomId }),
      ).resolves.toEqual([]);
    },
  );
});
