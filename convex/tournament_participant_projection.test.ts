import { describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";
import { BRANDED_TEAMS } from "../src/lib/branded-teams";
import {
  projectTeamParticipantRows,
  resolveRoomTournamentEntrants,
} from "./tournament_management_core";

describe("team participant projection", () => {
  it("resolves room entrants deterministically without hiding closed registrations", () => {
    const rows = resolveRoomTournamentEntrants({
      participantMode: "individual",
      roomPlayers: [
        {
          id: "p2",
          name: "Reserve",
          nickname: "reserve",
          status: "Ready",
          isValid: true,
          createdAt: 2,
        },
        {
          id: "p1",
          name: "Selected",
          nickname: "selected",
          status: "Ready",
          isValid: true,
          createdAt: 1,
        },
        {
          id: "p3",
          name: "Invalid",
          nickname: "invalid",
          status: "Batal",
          isValid: false,
          createdAt: 3,
        },
      ],
      participants: [{ sourcePlayerId: "p1", status: "selected" }],
    });

    expect(rows.map((row) => row.id)).toEqual(["p1", "p2", "p3"]);
    expect(rows).toMatchObject([
      { id: "p1", registered: true, eligible: true, selected: true },
      { id: "p2", registered: true, eligible: true, reserve: true },
      { id: "p3", registered: true, eligible: false, exclusionReason: "not_eligible" },
    ]);
  });

  it("does not treat an invalid historical registration as an active identity duplicate", () => {
    const rows = resolveRoomTournamentEntrants({
      participantMode: "team",
      roomPlayers: [
        {
          id: "old-row",
          name: "Member",
          nickname: "member",
          status: "Batal",
          isValid: false,
          canonicalId: "profile:member",
        },
        {
          id: "current-row",
          name: "Member",
          nickname: "member",
          status: "Ready",
          isValid: true,
          canonicalId: "profile:member",
        },
      ],
      participants: [],
    });

    expect(rows).toMatchObject([
      { id: "current-row", eligible: true, duplicate: false },
      { id: "old-row", eligible: false, duplicate: false },
    ]);
  });

  it("renders canonical selected team participants even when room players have no teamName", () => {
    const rows = projectTeamParticipantRows({
      requiredTeamSize: 5,
      participants: [
        {
          id: "tp-a",
          sourceTeamName: "Team A",
          displayName: "Ronda Midlane",
          status: "selected",
          seed: 1,
        },
        {
          id: "tp-b",
          sourceTeamName: "Team B",
          displayName: "Cicilan Savage",
          status: "selected",
          seed: 2,
        },
      ],
      roomPlayers: [
        { id: "p1", isValid: true, status: "Ready" },
        { id: "p2", isValid: true, status: "Ready" },
      ],
      snapshots: [
        {
          teams: [
            { teamName: "Team A", players: [{ playerId: "p1" }, { playerId: "p2" }] },
            { teamName: "Team B", players: [{ playerId: "p3" }] },
          ],
        },
      ],
    });

    expect(rows).toMatchObject([
      { id: "tp-a", displayName: "Ronda Midlane", rosterCount: 2, readiness: "incomplete" },
      { id: "tp-b", displayName: "Cicilan Savage", rosterCount: 1, readiness: "incomplete" },
    ]);
  });

  it("keeps generated team rows visible through Tournament Management", async () => {
    const t = convexTest(schema, convexModules);
    const fixture = await t.run(async (ctx) => {
      const now = Date.now();
      await createTestSuperadmin(ctx, "projection-admin", { label: "Projection QA", now });
      const roomId = await ctx.db.insert("rooms", {
        roomCode: "projection-room",
        title: "Projection Room",
        status: "Closed",
        registrationState: "closed",
        registrationClosedReason: "manual",
        matchTime: "14.00",
        registrationDeadline: "13.00",
        maxPlayers: 10,
        closedMessage: "Closed",
        createdAt: now,
        updatedAt: now,
      });
      const tournamentId = await ctx.db.insert("tournaments", {
        roomId,
        name: "Projection Fixture",
        participantMode: "team",
        teamSize: 5,
        formatPreset: "single_elimination",
        status: "registration_closed",
        revision: 1,
        createdAt: now,
        updatedAt: now,
        createdBy: "Projection QA",
        updatedBy: "Projection QA",
      });
      const roles = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"];
      for (let index = 0; index < 10; index++) {
        await ctx.db.insert("players", {
          roomId,
          roomCode: "projection-room",
          name: `Player ${index + 1}`,
          nickname: `P${index + 1}`,
          mainRole: roles[index % roles.length],
          secondaryRole: "Flex",
          rank: "Mythic",
          status: "Ready",
          isValid: true,
          createdAt: now + index,
          updatedAt: now,
        });
      }
      return { tournamentId };
    });

    const generated = await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: "projection-admin",
      tournamentId: fixture.tournamentId,
    });
    expect(generated).toMatchObject({ teamCount: 2, assignedPlayerCount: 10 });

    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: "projection-admin",
      tournamentId: fixture.tournamentId,
    });
    expect(detail.teamCandidates).toHaveLength(2);
    expect(detail.teamCandidates.map((row: any) => row.memberCount)).toEqual([5, 5]);
    expect(detail.teamReadiness).toMatchObject({
      completeTeamCount: 2,
      incompleteTeamCount: 0,
      unassignedEligibleCount: 0,
    });
  }, 30_000);

  it.each(["draft", "registration_open"] as const)(
    "rejects team generation while tournament registration is %s",
    async (status) => {
      const t = convexTest(schema, convexModules);
      const tournamentId = await t.run(async (ctx) => {
        const now = Date.now();
        const token = `early-generation-${status}`;
        await createTestSuperadmin(ctx, token);
        const roomId = await ctx.db.insert("rooms", {
          roomCode: `early-${status}`,
          title: "Early Generation",
          status: "Open",
          registrationState: status === "registration_open" ? "open" : "closed",
          matchTime: "14.00",
          registrationDeadline: "13.00",
          maxPlayers: 10,
          closedMessage: "Closed",
          createdAt: now,
          updatedAt: now,
        });
        return await ctx.db.insert("tournaments", {
          roomId,
          name: "Early Generation",
          participantMode: "team",
          teamSize: 5,
          formatPreset: "single_elimination",
          status,
          revision: 1,
          createdAt: now,
          updatedAt: now,
          createdBy: "Admin",
          updatedBy: "Admin",
        });
      });

      await expect(
        t.mutation(anyApi.tournaments.generateTeams, {
          adminToken: `early-generation-${status}`,
          tournamentId,
        }),
      ).rejects.toThrow("Tutup pendaftaran tournament sebelum membuat team.");
      await expect(
        t.run((ctx) => ctx.db.query("tournamentParticipants").collect()),
      ).resolves.toEqual([]);
    },
  );

  it("blocks generation when eligible room rows share a canonical member identity", async () => {
    const t = convexTest(schema, convexModules);
    const fixture = await t.run(async (ctx) => {
      const now = Date.now();
      await createTestSuperadmin(ctx, "duplicate-identity-admin", { label: "Duplicate QA", now });
      const roomId = await ctx.db.insert("rooms", {
        roomCode: "duplicate-identity-room",
        title: "Duplicate Identity Room",
        status: "Closed",
        registrationState: "closed",
        registrationClosedReason: "manual",
        matchTime: "14.00",
        registrationDeadline: "13.00",
        maxPlayers: 10,
        closedMessage: "Closed",
        createdAt: now,
        updatedAt: now,
      });
      const tournamentId = await ctx.db.insert("tournaments", {
        roomId,
        name: "Duplicate Identity Fixture",
        participantMode: "team",
        teamSize: 5,
        formatPreset: "single_elimination",
        status: "registration_closed",
        revision: 1,
        createdAt: now,
        updatedAt: now,
        createdBy: "Duplicate QA",
        updatedBy: "Duplicate QA",
      });
      const roles = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"];
      for (let index = 0; index < 10; index++) {
        await ctx.db.insert("players", {
          roomId,
          roomCode: "duplicate-identity-room",
          name: `Player ${index + 1}`,
          nickname: `P${index + 1}`,
          mainRole: roles[index % roles.length],
          secondaryRole: "Flex",
          rank: "Mythic",
          status: "Ready",
          isValid: true,
          clerkUserId: index < 2 ? "same-member" : `member-${index}`,
          createdAt: now + index,
          updatedAt: now,
        });
      }
      return { tournamentId };
    });

    await expect(
      t.mutation(anyApi.tournaments.generateTeams, {
        adminToken: "duplicate-identity-admin",
        tournamentId: fixture.tournamentId,
      }),
    ).rejects.toThrow("identitas member ganda");

    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: "duplicate-identity-admin",
      tournamentId: fixture.tournamentId,
    });
    expect(detail.teamCandidates).toHaveLength(0);
  }, 30_000);

  it("projects a production-shaped canonical Team Review without exposing roster ids", async () => {
    const t = convexTest(schema, convexModules);
    const fixture = await t.run(async (ctx) => {
      const now = Date.now();
      await createTestSuperadmin(ctx, "team-review-admin", { label: "Team Review QA", now });
      const roomId = await ctx.db.insert("rooms", {
        roomCode: "team-review-room",
        title: "Team Review Room",
        status: "Closed",
        registrationState: "closed",
        registrationClosedReason: "manual",
        matchTime: "14.00",
        registrationDeadline: "13.00",
        maxPlayers: 160,
        closedMessage: "Closed",
        createdAt: now,
        updatedAt: now,
      });
      const tournamentId = await ctx.db.insert("tournaments", {
        roomId,
        name: "Team Review Fixture",
        participantMode: "team",
        teamSize: 5,
        formatPreset: "single_elimination",
        status: "registration_closed",
        revision: 1,
        createdAt: now,
        updatedAt: now,
        createdBy: "Team Review QA",
        updatedBy: "Team Review QA",
      });
      const roles = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"];
      const playerIds = [];
      for (let index = 0; index < 160; index++) {
        playerIds.push(
          await ctx.db.insert("players", {
            roomId,
            roomCode: "team-review-room",
            name: `Player ${index + 1}`,
            nickname: `Nick ${index + 1}`,
            mainRole: roles[index % roles.length],
            secondaryRole: "Flex",
            assignedRole: index === 0 ? "Jungler" : undefined,
            rank: "Mythic",
            status: "Ready",
            isValid: true,
            createdAt: now + index,
            updatedAt: now,
          }),
        );
      }
      for (let teamIndex = 0; teamIndex < 32; teamIndex++) {
        const identity = BRANDED_TEAMS[teamIndex];
        await ctx.db.insert("tournamentParticipants", {
          tournamentId,
          sourceType: "team",
          sourceTeamName: identity.name,
          displayName: identity.name,
          catalogIdentity: {
            key: identity.key,
            name: identity.name,
            code: identity.code,
            accent: identity.accent,
            logoSrc: identity.logoSrc,
          },
          rosterPlayerIds: playerIds.slice(teamIndex * 5, teamIndex * 5 + 5),
          status: "selected",
          seed: teamIndex + 1,
          createdAt: now,
          updatedAt: now,
        });
      }
      return { tournamentId };
    });

    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: "team-review-admin",
      tournamentId: fixture.tournamentId,
    });
    const teams = detail.teamCandidates as Array<{
      name: string;
      logoSrc?: string;
      memberCount: number;
      roster: Array<{
        displayName: string;
        nickname: string;
        primaryRole: string;
        assignedRole: string | null;
        secondaryRole: string;
        rank: string;
      }>;
    }>;

    expect(teams).toHaveLength(32);
    expect(teams.reduce((total, team) => total + team.memberCount, 0)).toBe(160);
    expect(teams.every((team) => team.roster.length === 5)).toBe(true);
    expect(
      new Set(teams.flatMap((team) => team.roster.map((member) => member.displayName))).size,
    ).toBe(160);
    expect(teams[0]).toMatchObject({
      name: BRANDED_TEAMS[0].name,
      logoSrc: BRANDED_TEAMS[0].logoSrc,
    });
    expect(teams[0].roster[0]).toEqual({
      displayName: "Player 1",
      nickname: "Nick 1",
      primaryRole: "Roamer",
      assignedRole: null,
      secondaryRole: "Flex",
      rank: "Mythic",
    });
    expect(JSON.stringify(teams)).not.toContain("rosterPlayerIds");
    expect(detail.teamReadiness).toMatchObject({
      selectedTeamCount: 32,
      assignedUniqueParticipantCount: 160,
      completeTeamCount: 32,
      incompleteTeamCount: 0,
      unassignedEligibleCount: 0,
    });

    await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: "team-review-admin",
      tournamentId: fixture.tournamentId,
      regenerate: true,
    });
    const afterRegeneration = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: "team-review-admin",
      tournamentId: fixture.tournamentId,
    });
    expect(afterRegeneration.teamCandidates).toHaveLength(32);
    expect(afterRegeneration.teamCandidates.every((team: any) => team.roster.length === 5)).toBe(
      true,
    );
  }, 30_000);

  it("keeps mixed legacy and current room registrations visible after registration closes", async () => {
    const t = convexTest(schema, convexModules);
    const fixture = await t.run(async (ctx) => {
      const now = Date.now();
      await createTestSuperadmin(ctx, "mixed-room-admin", { label: "Mixed Room QA", now });
      const roomId = await ctx.db.insert("rooms", {
        roomCode: "mixed-room",
        title: "Mixed Room",
        status: "Closed",
        registrationState: "closed",
        registrationClosedReason: "manual",
        matchTime: "14.00",
        registrationDeadline: "13.00",
        maxPlayers: 10,
        closedMessage: "Closed",
        createdAt: now,
        updatedAt: now,
      });
      const tournamentId = await ctx.db.insert("tournaments", {
        roomId,
        name: "Mixed Room Tournament",
        participantMode: "individual",
        teamSize: 1,
        formatPreset: "single_elimination",
        status: "registration_closed",
        revision: 1,
        createdAt: now,
        updatedAt: now,
        createdBy: "Mixed Room QA",
        updatedBy: "Mixed Room QA",
      });
      const player = (name: string, extra: Record<string, unknown>) => ({
        name,
        nickname: name,
        mainRole: "Flex",
        secondaryRole: "Flex",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
        createdAt: now,
        updatedAt: now,
        ...extra,
      });
      await ctx.db.insert("players", {
        ...player("Current Row", { roomId, roomCode: "mixed-room" }),
      });
      await ctx.db.insert("players", {
        ...player("Legacy Row", { roomCode: "mixed-room" }),
      });
      return { tournamentId };
    });

    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: "mixed-room-admin",
      tournamentId: fixture.tournamentId,
    });

    expect(detail.registration).toMatchObject({ state: "closed" });
    expect(detail.playerCandidates.map((row: any) => row.nickname)).toEqual([
      "Current Row",
      "Legacy Row",
    ]);
  }, 30_000);

  it("saves a generated tournament team by canonical participant ownership", async () => {
    const t = convexTest(schema, convexModules);
    const fixture = await t.run(async (ctx) => {
      const now = Date.now();
      await createTestSuperadmin(ctx, "canonical-team-admin", { label: "Canonical Team QA", now });
      const roomId = await ctx.db.insert("rooms", {
        roomCode: "canonical-team-room",
        title: "Canonical Team Room",
        status: "Closed",
        registrationState: "closed",
        registrationClosedReason: "manual",
        matchTime: "14.00",
        registrationDeadline: "13.00",
        maxPlayers: 10,
        closedMessage: "Closed",
        createdAt: now,
        updatedAt: now,
      });
      const tournamentId = await ctx.db.insert("tournaments", {
        roomId,
        name: "Canonical Team Tournament",
        participantMode: "team",
        teamSize: 5,
        formatPreset: "single_elimination",
        status: "registration_closed",
        revision: 1,
        createdAt: now,
        updatedAt: now,
        createdBy: "Canonical Team QA",
        updatedBy: "Canonical Team QA",
      });
      const participantIds = [];
      for (const name of ["Catalog Team A", "Catalog Team B"]) {
        participantIds.push(
          await ctx.db.insert("tournamentParticipants", {
            tournamentId,
            sourceType: "team",
            sourceTeamName: name,
            displayName: name,
            rosterPlayerIds: [],
            status: "selected",
            seed: participantIds.length + 1,
            createdAt: now,
            updatedAt: now,
          }),
        );
      }
      return { tournamentId, participantIds };
    });

    await expect(
      t.mutation(anyApi.tournaments.syncParticipants, {
        adminToken: "canonical-team-admin",
        tournamentId: fixture.tournamentId,
        entries: [
          {
            tournamentParticipantId: fixture.participantIds[0],
            status: "selected",
          },
          {
            tournamentParticipantId: fixture.participantIds[1],
            status: "selected",
          },
        ],
      }),
    ).resolves.toMatchObject({ selectedCount: 2 });
  }, 30_000);
});
