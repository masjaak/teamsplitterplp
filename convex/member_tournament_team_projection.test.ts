import { describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import schema from "./schema";
import { createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "member-team-projection-admin";
const IDENTITY = {
  key: "ronda-midlane",
  name: "Ronda Midlane",
  code: "RM",
  accent: "#3B82F6",
  logoSrc: "/team-logos/ronda-midlane.png",
};

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedFixture(
  t: ReturnType<typeof createTest>,
  options: { partyIntent?: boolean } = {},
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { label: "Member Team Projection QA", now });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "member-team-projection",
      title: "Member Team Projection",
      status: "Closed",
      registrationState: "closed",
      registrationClosedReason: "manual",
      teamJoinEnabled: false,
      matchTime: "20.00",
      registrationDeadline: "19.00",
      maxPlayers: options.partyIntent ? 12 : 10,
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Member Team Projection Tournament",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "single_elimination",
      status: "registration_closed",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "Member Team Projection QA",
      updatedBy: "Member Team Projection QA",
    });
    const roles = options.partyIntent
      ? [
          "Roamer",
          "Roamer",
          "Roamer",
          "Jungler",
          "Jungler",
          "Midlaner",
          "Midlaner",
          "Goldlaner",
          "Goldlaner",
          "Explaner",
          "Explaner",
        ]
      : ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"];
    const playerCount = options.partyIntent ? 11 : 10;
    const playerIds = [];
    const profileIds = [];
    for (let index = 0; index < playerCount; index++) {
      const clerkUserId =
        index === (options.partyIntent ? 2 : 0) ? "member-a" : index === 1 ? "member-b" : undefined;
      let profileId;
      if (clerkUserId) {
        profileId = await ctx.db.insert("profiles", {
          clerkUserId,
          displayName: `Member ${clerkUserId}`,
          whatsappName: `WhatsApp ${clerkUserId}`,
          ingameNickname: `nick-${clerkUserId}`,
          ingameNicknameDisplay: `Nick ${clerkUserId}`,
          mobileLegendId: `mlbb-${clerkUserId}`,
          mainRole: "Mid",
          currentRank: "Mythic",
          province: "DKI Jakarta",
          cityOrRegency: "Jakarta",
          reasonToJoin: "Community",
          cultureConsent: true,
          memberStatus: "verified_member",
          submittedAt: now,
          participationStatus: "active",
          allowNotifications: true,
          calendarConnected: false,
          registrationMode: "solo",
          createdAt: now,
          updatedAt: now,
        });
      }
      profileIds[index] = profileId;
      playerIds.push(
        await ctx.db.insert("players", {
          roomId,
          roomCode: "member-team-projection",
          profileId: options.partyIntent && index === 1 ? undefined : profileId,
          clerkUserId,
          name: `Player ${index + 1}`,
          nickname: `P${index + 1}`,
          mainRole: roles[index % roles.length],
          secondaryRole: "Flex",
          rank: "Mythic",
          status: "Ready",
          isValid: true,
          preferredTeammateProfileIds:
            options.partyIntent && index === 2 && profileIds[1] ? [profileIds[1]] : undefined,
          createdAt: now + index,
          updatedAt: now,
        }),
      );
    }
    return {
      roomId,
      tournamentId,
      playerIds,
      ...(profileIds[0] ? { memberProfileId: profileIds[0] } : {}),
      partyTargetProfileId: profileIds[1],
    };
  });
}

describe("member tournament team projection", () => {
  it("withholds V2 unapproved teams from both member projections and identifies waitlist membership", async () => {
    const t = createTest();
    const fixture = await seedFixture(t);
    await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(fixture.tournamentId, {
        registrationPolicy: "solo_v2",
        rosterStatus: "review",
      });
      await ctx.db.patch(fixture.playerIds[0], {
        tournamentId: fixture.tournamentId,
        tournamentRegistrationState: "waitlist",
        tournamentQueueOrder: 2,
      });
    });
    const member = t.withIdentity({ subject: "member-a", issuer: "https://clerk.test" });
    await expect(
      member.query(anyApi.tournamentParticipation.getMyTournamentParticipation, {
        roomId: fixture.roomId,
      }),
    ).resolves.toMatchObject({ status: "waitlisted", team: null });
    await expect(
      member.query(anyApi.tournamentParticipation.listMyActiveTournamentParticipations, {}),
    ).resolves.toEqual([
      expect.objectContaining({ status: "waitlisted", queueOrder: 2, team: null }),
    ]);
  });

  it("moves from pending to the canonical generated team without a sync write", async () => {
    const t = createTest();
    const fixture = await seedFixture(t);
    const member = t.withIdentity({ subject: "member-a", issuer: "https://clerk.test" });

    await expect(
      member.query(anyApi.tournamentParticipation.getMyTournamentParticipation, {
        clerkUserId: "member-b",
        roomId: fixture.roomId,
      }),
    ).resolves.toMatchObject({
      status: "joined",
      tournamentMode: "team",
      team: null,
    });

    await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });
    const stored = await t.run(async (ctx) =>
      ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", fixture.tournamentId))
        .filter((q) => q.eq(q.field("status"), "selected"))
        .first(),
    );
    expect(stored?.catalogIdentity).toEqual(IDENTITY);
    const selectedTeams = await t.run(async (ctx) =>
      ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", fixture.tournamentId))
        .collect()
        .then((rows) =>
          rows.filter((row) => row.sourceType === "team" && row.status === "selected"),
        ),
    );
    const persistedRosterIds = selectedTeams.flatMap((team) =>
      (team.rosterPlayerIds ?? []).map(String),
    );
    const persistedRolePlayerIds = selectedTeams.flatMap(
      (team) =>
        (
          team as unknown as {
            rosterRoleAssignments?: Array<{ playerId: string }>;
          }
        ).rosterRoleAssignments?.map((assignment) => assignment.playerId) ?? [],
    );
    expect([...persistedRolePlayerIds].sort()).toEqual([...persistedRosterIds].sort());
    expect(new Set(persistedRolePlayerIds).size).toBe(persistedRolePlayerIds.length);
    const rosterRoleAssignments = (
      stored as unknown as {
        rosterRoleAssignments?: Array<{
          playerId: string;
          assignedRole: string;
          fallbackUsed: boolean;
        }>;
      } | null
    )?.rosterRoleAssignments;
    expect(rosterRoleAssignments).toHaveLength(5);
    expect(rosterRoleAssignments?.map((assignment) => assignment.playerId).sort()).toEqual(
      stored?.rosterPlayerIds?.map(String).sort(),
    );
    expect(rosterRoleAssignments?.every((assignment) => assignment.assignedRole.length > 0)).toBe(
      true,
    );
    expect(
      rosterRoleAssignments?.every((assignment) => typeof assignment.fallbackUsed === "boolean"),
    ).toBe(true);

    const adminDetail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });
    const adminTeam = adminDetail.teamCandidates.find(
      (candidate: { participantId: string }) => candidate.participantId === String(stored?._id),
    );
    const assignmentByPlayerId = new Map(
      rosterRoleAssignments?.map((assignment) => [assignment.playerId, assignment]),
    );
    const memberNames = await t.run(async (ctx) =>
      Promise.all(
        (stored?.rosterPlayerIds ?? []).map(async (playerId) => {
          const player = await ctx.db.get(playerId);
          return { playerId: String(playerId), name: player?.name };
        }),
      ),
    );
    for (const member of memberNames) {
      expect(
        adminTeam?.roster.find((row: { displayName: string }) => row.displayName === member.name)
          ?.assignedRole,
      ).toBe(assignmentByPlayerId.get(member.playerId)?.assignedRole);
      expect(
        adminTeam?.roster.find((row: { displayName: string }) => row.displayName === member.name)
          ?.fallbackUsed,
      ).toBe(assignmentByPlayerId.get(member.playerId)?.fallbackUsed);
    }

    const after = await member.query(anyApi.tournamentParticipation.getMyTournamentParticipation, {
      clerkUserId: "member-b",
      roomId: fixture.roomId,
    });
    expect(after).toMatchObject({
      status: "assigned",
      tournamentMode: "team",
      team: {
        teamName: "Ronda Midlane",
        catalogIdentity: IDENTITY,
        rosterCount: 5,
        teamSize: 5,
      },
      teamJoinEnabled: false,
    });
    expect(after.team.roster).toHaveLength(5);
    expect(
      after.team.roster.filter((row: { isCurrentMember: boolean }) => row.isCurrentMember),
    ).toHaveLength(1);
    expect(
      after.team.roster.find((row: { isCurrentMember: boolean }) => row.isCurrentMember),
    ).toMatchObject({
      displayName: "P1",
      isCurrentMember: true,
      assignedRole: assignmentByPlayerId.get(String(fixture.playerIds[0]))?.assignedRole,
    });

    const profileTournament = await member.query(
      anyApi.tournamentParticipation.listMyActiveTournamentParticipations,
      {},
    );
    const assignedRole = assignmentByPlayerId.get(String(fixture.playerIds[0]))?.assignedRole;
    expect(profileTournament[0]?.team?.assignedRole).toBe(assignedRole);
    await t.run(async (ctx) => {
      await ctx.db.patch(fixture.memberProfileId!, {
        mainRole: "Goldlaner",
        updatedAt: Date.now(),
      });
    });
    const profileAfterPreferenceEdit = await member.query(
      anyApi.tournamentParticipation.listMyActiveTournamentParticipations,
      {},
    );
    expect(profileAfterPreferenceEdit[0]?.team?.assignedRole).toBe(assignedRole);
    expect(JSON.stringify(after)).not.toMatch(/clerkUserId|profileId|mobileLegendId|email|phone/i);
  }, 30_000);

  it("locks generated roster members against solo, party, and leave mutations", async () => {
    const t = createTest();
    const fixture = await seedFixture(t);
    const member = t.withIdentity({ subject: "member-a", issuer: "https://clerk.test" });

    await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(fixture.roomId, {
        status: "Open",
        registrationState: "open",
        registrationDeadlineAt: new Date(Date.now() + 60_000).toISOString(),
        teamJoinEnabled: true,
      });
    });

    await expect(
      member.mutation(anyApi.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "ignored",
        roomId: fixture.roomId,
      }),
    ).rejects.toThrow("Team lu sudah dibentuk");
    await expect(
      member.mutation(anyApi.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "ignored",
        roomId: fixture.roomId,
        selectedMemberIds: [fixture.partyTargetProfileId],
      }),
    ).rejects.toThrow("Team lu sudah dibentuk");
    await expect(
      member.mutation(anyApi.tournamentParticipation.leaveTournament, {
        clerkUserId: "ignored",
        roomId: fixture.roomId,
      }),
    ).rejects.toThrow("Team lu sudah dibentuk");
    await expect(t.run(async (ctx) => ctx.db.get(fixture.playerIds[0]))).resolves.toMatchObject({
      isValid: true,
      status: "Ready",
    });
  }, 30_000);

  it("publishes stable team roster snapshots without private profile fields", async () => {
    const t = createTest();
    const fixture = await seedFixture(t);
    await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });

    const projection = await t.query(anyApi.tournaments.getPublic, {
      tournamentId: fixture.tournamentId,
    });
    const team = projection?.participants.find((participant) => participant.teamIdentity);

    expect(team?.roster).toHaveLength(5);
    expect(team?.roster[0]).toMatchObject({
      playerId: expect.any(String),
      displayName: expect.any(String),
      nickname: expect.any(String),
      primaryRole: expect.any(String),
      secondaryRole: "Flex",
      rank: "Mythic",
      rankStars: 0,
      assignedRole: expect.any(String),
      fallbackUsed: false,
    });
    expect(JSON.stringify(team?.roster)).not.toMatch(
      /clerkUserId|profileId|whatsapp|mobileLegendId|email|phone/i,
    );
  }, 30_000);

  it("does not project an assigned team for a canceled roster member", async () => {
    const t = createTest();
    const fixture = await seedFixture(t);
    await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(fixture.playerIds[0], { isValid: false, status: "Batal" });
    });

    const projection = await t
      .withIdentity({ subject: "member-a", issuer: "https://clerk.test" })
      .query(anyApi.tournamentParticipation.getMyTournamentParticipation, {
        roomId: fixture.roomId,
      });

    expect(projection).toMatchObject({ status: "cancelled", assignedTeam: null, team: null });
  }, 30_000);

  it("keeps the same team identity in the published member bracket", async () => {
    const t = createTest();
    const fixture = await seedFixture(t);
    const member = t.withIdentity({ subject: "member-a", issuer: "https://clerk.test" });
    await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });

    const before = await member.query(anyApi.tournamentParticipation.getMyTournamentParticipation, {
      roomId: fixture.roomId,
    });
    const bracketFixture = await t.run(async (ctx) => {
      const now = Date.now();
      const participants = await ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", fixture.tournamentId))
        .filter((q) => q.eq(q.field("status"), "selected"))
        .collect();
      const stageId = await ctx.db.insert("tournamentStages", {
        tournamentId: fixture.tournamentId,
        order: 1,
        type: "single_elimination",
        name: "Bracket",
        status: "published",
        config: JSON.stringify({ bracketSize: 2, bestOf: 1 }),
        participantIds: participants.map((participant) => participant._id),
        appliedRevision: 1,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("tournamentMatches", {
        tournamentId: fixture.tournamentId,
        stageId,
        matchKey: "se-m1",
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
      await ctx.db.patch(fixture.tournamentId, {
        status: "ready",
        activeStageId: stageId,
        revision: 2,
        updatedAt: now,
      });
      return { firstParticipantId: participants[0]._id };
    });

    const after = await member.query(anyApi.tournamentParticipation.getMyTournamentParticipation, {
      roomId: fixture.roomId,
    });
    const bracket = await member.query(anyApi.tournaments.getPublishedBracketForRoom, {
      roomCode: "member-team-projection",
    });

    expect(after.team).toEqual(before.team);
    expect(bracket).toMatchObject({ state: "published" });
    const participant = bracket.participants.find(
      (row: { _id: string }) => row._id === String(bracketFixture.firstParticipantId),
    );
    expect(participant).toMatchObject({
      displayName: "Ronda Midlane",
      teamIdentity: IDENTITY,
    });
  }, 30_000);

  it("does not project a tournament team for individual mode", async () => {
    const t = createTest();
    const fixture = await seedFixture(t);
    await t.run(async (ctx) => {
      await ctx.db.patch(fixture.tournamentId, { participantMode: "individual" });
      await ctx.db.patch(fixture.playerIds[0], { teamName: "Legacy Team" });
    });
    const member = t.withIdentity({ subject: "member-a", issuer: "https://clerk.test" });

    await expect(
      member.query(anyApi.tournamentParticipation.getMyTournamentParticipation, {
        roomId: fixture.roomId,
      }),
    ).resolves.toMatchObject({
      tournamentMode: "individual",
      team: null,
      assignedTeam: null,
    });
  }, 30_000);

  it("follows a changed canonical roster without a second member sync write", async () => {
    const t = createTest();
    const fixture = await seedFixture(t);
    await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });
    const teams = await t.run(async (ctx) =>
      ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", fixture.tournamentId))
        .filter((q) => q.eq(q.field("status"), "selected"))
        .collect(),
    );
    const current = teams.find((team) => team.rosterPlayerIds?.includes(fixture.playerIds[0]));
    const replacement = teams.find((team) => team._id !== current?._id);
    expect(current).toBeDefined();
    expect(replacement).toBeDefined();
    const currentRoster = current!.rosterPlayerIds ?? [];
    const replacementRoster = replacement!.rosterPlayerIds ?? [];
    await t.run(async (ctx) => {
      await ctx.db.patch(current!._id, {
        rosterPlayerIds: currentRoster.map((id) =>
          id === fixture.playerIds[0] ? replacementRoster[0] : id,
        ),
      });
      await ctx.db.patch(replacement!._id, {
        rosterPlayerIds: replacementRoster.map((id) =>
          id === replacementRoster[0] ? fixture.playerIds[0] : id,
        ),
      });
    });

    const member = t.withIdentity({ subject: "member-a", issuer: "https://clerk.test" });
    await expect(
      member.query(anyApi.tournamentParticipation.getMyTournamentParticipation, {
        roomId: fixture.roomId,
      }),
    ).resolves.toMatchObject({
      team: {
        teamId: String(replacement!._id),
        catalogIdentity: replacement!.catalogIdentity,
      },
    });
  }, 30_000);

  it("keeps unknown legacy team identity readable without inventing a logo", async () => {
    const t = createTest();
    const fixture = await seedFixture(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("tournamentParticipants", {
        tournamentId: fixture.tournamentId,
        sourceType: "team",
        sourceTeamName: "Historical Team",
        displayName: "Historical Team",
        status: "selected",
        rosterPlayerIds: [fixture.playerIds[0]],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    const member = t.withIdentity({ subject: "member-a", issuer: "https://clerk.test" });
    const projection = await member.query(
      anyApi.tournamentParticipation.getMyTournamentParticipation,
      { roomId: fixture.roomId },
    );
    expect(projection.team).toMatchObject({ teamName: "Historical Team" });
    expect(projection.team.catalogIdentity).toBeUndefined();
    const before = await t.run((ctx) => ctx.db.query("tournamentParticipants").collect());
    const active = await member.query(
      anyApi.tournamentParticipation.listMyActiveTournamentParticipations,
      {},
    );
    expect(active[0]?.team?.assignedRole).toBeNull();
    const after = await t.run((ctx) => ctx.db.query("tournamentParticipants").collect());
    expect(after).toEqual(before);
    await t.run((ctx) => ctx.db.patch(fixture.tournamentId, { status: "completed" }));
    expect(
      await member.query(anyApi.tournamentParticipation.listMyActiveTournamentParticipations, {}),
    ).toEqual([]);
  }, 30_000);

  it("passes stored party intent through the fallback pool when role and rank constraints permit", async () => {
    const t = createTest();
    const fixture = await seedFixture(t, { partyIntent: true });
    await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });

    const teams = await t.run(async (ctx) =>
      (
        await ctx.db
          .query("tournamentParticipants")
          .withIndex("by_tournamentId", (q) => q.eq("tournamentId", fixture.tournamentId))
          .collect()
      ).filter(
        (participant) => participant.sourceType === "team" && participant.status === "selected",
      ),
    );
    const memberTeam = teams.find((team) =>
      team.rosterPlayerIds?.some((id) => String(id) === String(fixture.playerIds[2])),
    );

    expect(memberTeam?.rosterPlayerIds?.map(String)).toContain(String(fixture.playerIds[1]));
    expect(teams.reduce((count, team) => count + (team.rosterPlayerIds?.length ?? 0), 0)).toBe(10);
  });
});

/*
 * Team details (rename + captain), state machine on tournament.rosterStatus:
 *   review --updateTeamDetails--> review (name/captain saved, nameSource "admin")
 *   locked --updateTeamDetails--> rejected (published teams are frozen)
 * Guards: participant is a team of this tournament; captain is on that roster; name 2-40 chars, unique.
 */
describe("team details before publication", () => {
  async function reviewTeams() {
    const t = createTest();
    const fixture = await seedFixture(t);
    await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });
    await t.run((ctx) =>
      ctx.db.patch(fixture.tournamentId, { registrationPolicy: "solo_v2", rosterStatus: "review" }),
    );
    const teams = await t.run((ctx) =>
      ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", fixture.tournamentId))
        .collect(),
    );
    return { t, fixture, teams: teams.filter((row) => row.sourceType === "team") };
  }

  it("renames a team and sets a captain from its roster", async () => {
    const { t, fixture, teams } = await reviewTeams();
    const team = teams[0];
    const captain = team.rosterPlayerIds![2];
    await t.mutation(anyApi.tournaments.updateTeamDetails, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      participantId: team._id,
      displayName: "  Bapak Gacor  ",
      captainPlayerId: captain,
    });
    expect(await t.run((ctx) => ctx.db.get(team._id))).toMatchObject({
      displayName: "Bapak Gacor",
      nameSource: "admin",
      captainPlayerId: captain,
    });
  });

  it("stores an uploaded team logo on the team identity and rejects invalid files", async () => {
    const { t, fixture, teams } = await reviewTeams();
    const upload = (type: string, bytes: number) =>
      t.run(async (ctx) => {
        const id = await ctx.storage.store(new Blob([new Uint8Array(bytes)], { type }));
        await ctx.db.patch(id, { contentType: type } as never);
        return id;
      });
    const base = { adminToken: ADMIN_TOKEN, tournamentId: fixture.tournamentId, participantId: teams[0]._id };
    const good = await upload("image/webp", 64);
    await t.mutation(anyApi.tournaments.updateTeamDetails, { ...base, logoStorageId: good });
    const team = await t.run((ctx) => ctx.db.get(teams[0]._id));
    const url = await t.run((ctx) => ctx.storage.getUrl(good));
    expect(team?.logoStorageId).toBe(good);
    expect(team?.catalogIdentity?.logoSrc).toBe(url);
    await expect(
      t.mutation(anyApi.tournaments.updateTeamDetails, { ...base, logoStorageId: await upload("image/gif", 64) }),
    ).rejects.toThrow(/2 MB/);
  });

  it("rejects a captain outside the roster, a too-short name, and edits after lock", async () => {
    const { t, fixture, teams } = await reviewTeams();
    const base = { adminToken: ADMIN_TOKEN, tournamentId: fixture.tournamentId, participantId: teams[0]._id };
    const outsider = fixture.playerIds.find((id: string) => !teams[0].rosterPlayerIds!.includes(id as never));
    if (outsider) {
      await expect(
        t.mutation(anyApi.tournaments.updateTeamDetails, { ...base, captainPlayerId: outsider }),
      ).rejects.toThrow(/Kapten/);
    }
    await expect(
      t.mutation(anyApi.tournaments.updateTeamDetails, { ...base, displayName: "X" }),
    ).rejects.toThrow(/Nama team/);
    await t.run((ctx) => ctx.db.patch(fixture.tournamentId, { rosterStatus: "locked" }));
    await expect(
      t.mutation(anyApi.tournaments.updateTeamDetails, { ...base, displayName: "Valid Name" }),
    ).rejects.toThrow(/dipublikasikan/);
  });
});

describe("team draft save and publish", () => {
  async function closedV2() {
    const t = createTest();
    const fixture = await seedFixture(t);
    await t.run(async (ctx) => {
      await ctx.db.patch(fixture.tournamentId, { registrationPolicy: "solo_v2", rosterStatus: "pending" });
      for (const [i, id] of fixture.playerIds.entries()) {
        await ctx.db.patch(id, {
          tournamentId: fixture.tournamentId,
          tournamentRegistrationState: "main",
          tournamentQueueOrder: i + 1,
        });
      }
    });
    const preview = await t.query(anyApi.tournaments.previewTeamGeneration, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });
    const balanced = preview.teams.map((team: any) => ({
      teamIndex: team.teamIndex,
      playerIds: team.players.map((p: any) => p.playerId),
    }));
    return { t, fixture, balanced };
  }

  it("saves an incomplete draft without publishing anything", async () => {
    const { t, fixture, balanced } = await closedV2();
    await t.mutation(anyApi.tournaments.saveTeamDraft, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      teams: [{ ...balanced[0], playerIds: balanced[0].playerIds.slice(0, 2) }, { teamIndex: 2, playerIds: [] }],
    });
    const state = await t.run(async (ctx) => ({
      tournament: await ctx.db.get(fixture.tournamentId),
      teams: (await ctx.db.query("tournamentParticipants").collect()).filter((p) => p.sourceType === "team"),
    }));
    expect(state.tournament?.teamDraft?.teams[0].playerIds).toHaveLength(2);
    expect(state.tournament?.rosterStatus).toBe("pending");
    expect(state.teams).toHaveLength(0);
  });

  it("refuses to publish a draft with blockers", async () => {
    const { t, fixture, balanced } = await closedV2();
    await t.mutation(anyApi.tournaments.saveTeamDraft, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      teams: balanced,
    });
    await expect(
      t.mutation(anyApi.tournaments.publishTeamDraft, { adminToken: ADMIN_TOKEN, tournamentId: fixture.tournamentId }),
    ).rejects.toThrow(/kapten/);
  });

  it("publishes a complete draft as the official locked teams with names and captains", async () => {
    const { t, fixture, balanced } = await closedV2();
    const logo = await t.run(async (ctx) => {
      const id = await ctx.storage.store(new Blob([new Uint8Array(32)], { type: "image/png" }));
      await ctx.db.patch(id, { contentType: "image/png" } as never);
      return id;
    });
    const teams = balanced.map((team: any, i: number) => ({
      ...team,
      name: `Team Draft ${i + 1}`,
      captainPlayerId: team.playerIds[0],
      ...(i === 0 ? { logoStorageId: logo } : {}),
    }));
    await t.mutation(anyApi.tournaments.saveTeamDraft, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      teams,
    });
    await t.mutation(anyApi.tournaments.publishTeamDraft, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });
    const state = await t.run(async (ctx) => ({
      tournament: await ctx.db.get(fixture.tournamentId),
      teams: (await ctx.db.query("tournamentParticipants").collect()).filter(
        (p) => p.sourceType === "team" && p.status === "selected",
      ),
    }));
    expect(state.tournament).toMatchObject({ rosterStatus: "locked" });
    expect(state.tournament?.teamDraft).toBeUndefined();
    expect(state.teams.map((p) => p.displayName).sort()).toEqual(["Team Draft 1", "Team Draft 2"]);
    for (const p of state.teams) expect(p.rosterPlayerIds).toContain(p.captainPlayerId);
    const withLogo = state.teams.find((p) => p.displayName === "Team Draft 1");
    expect(withLogo?.logoStorageId).toBe(logo);
    expect(withLogo?.catalogIdentity?.logoSrc).toBe(await t.run((ctx) => ctx.storage.getUrl(logo)));
  });
});
