import { describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import schema from "./schema";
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

async function seedFixture(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("adminSessions", {
      token: ADMIN_TOKEN,
      label: "Member Team Projection QA",
      expiresAt: now + 86_400_000,
      createdAt: now,
    });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "member-team-projection",
      title: "Member Team Projection",
      status: "Closed",
      registrationState: "closed",
      registrationClosedReason: "manual",
      teamJoinEnabled: false,
      matchTime: "20.00",
      registrationDeadline: "19.00",
      maxPlayers: 10,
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
    const roles = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"];
    const playerIds = [];
    for (let index = 0; index < 10; index++) {
      const clerkUserId = index === 0 ? "member-a" : index === 1 ? "member-b" : undefined;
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
      playerIds.push(
        await ctx.db.insert("players", {
          roomId,
          roomCode: "member-team-projection",
          profileId,
          clerkUserId,
          name: `Player ${index + 1}`,
          nickname: `P${index + 1}`,
          mainRole: roles[index % roles.length],
          secondaryRole: "Flex",
          rank: "Mythic",
          status: "Ready",
          isValid: true,
          createdAt: now + index,
          updatedAt: now,
        }),
      );
    }
    return { roomId, tournamentId, playerIds };
  });
}

describe("member tournament team projection", () => {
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
    });
    expect(JSON.stringify(after)).not.toMatch(/clerkUserId|profileId|mobileLegendId|email|phone/i);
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
      assignedTeam: "Legacy Team",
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
  }, 30_000);
});
