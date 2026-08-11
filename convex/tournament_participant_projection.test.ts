import { describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { projectTeamParticipantRows } from "./tournament_management_core";

describe("team participant projection", () => {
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
      await ctx.db.insert("adminSessions", {
        token: "projection-admin",
        label: "Projection QA",
        expiresAt: now + 86_400_000,
        createdAt: now,
      });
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
        status: "draft",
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
});
