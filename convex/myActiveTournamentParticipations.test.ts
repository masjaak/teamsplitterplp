import { describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import schema from "./schema";
import { convexModules } from "./test.setup";

function createTest() {
  return convexTest(schema, convexModules);
}

describe("my active tournament projection", () => {
  it("returns multiple active tournaments in stable order with private data removed", async () => {
    const t = createTest();
    const fixture = await t.run(async (ctx) => {
      const now = Date.now();
      const profileId = await ctx.db.insert("profiles", {
        clerkUserId: "private-member-clerk-id",
        displayName: "Private Display",
        whatsappName: "PRIVATE_WHATSAPP",
        ingameNickname: "Public Nick",
        ingameNicknameDisplay: "Public Nick",
        mobileLegendId: "PRIVATE_MLBB_ID",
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
      const specs = [
        ["ongoing", "team", true],
        ["ready", "individual", true],
        ["registration_closed", "team", false],
        ["registration_open", "team", false],
        ["draft", "individual", false],
        ["completed", "team", false],
        ["archived", "individual", false],
        ["player_cancelled", "team", false],
      ] as const;
      const rows = [];
      for (const [status, participantMode, assigned] of specs) {
        const roomCode = `profile-${status}`;
        const roomId = await ctx.db.insert("rooms", {
          roomCode,
          title: `Room ${status}`,
          status: "Open",
          registrationState:
            status === "registration_open" || status === "ongoing" ? "open" : "closed",
          registrationDeadline: "23.59",
          registrationDeadlineAt: new Date(now + 60_000).toISOString(),
          matchTime: "23.59",
          maxPlayers: 10,
          closedMessage: "Closed",
          createdAt: now,
          updatedAt: now,
        });
        const tournamentId = await ctx.db.insert("tournaments", {
          roomId,
          name: `Tournament ${status}`,
          participantMode,
          teamSize: 5,
          formatPreset: "single_elimination",
          status: status === "player_cancelled" ? "ready" : status,
          revision: 1,
          createdAt: now,
          updatedAt: now,
          createdBy: "Projection test",
          updatedBy: "Projection test",
        });
        const playerId = await ctx.db.insert("players", {
          roomId,
          roomCode,
          name: "Private legacy name",
          nickname: "Public Nick",
          mainRole: "Midlaner",
          secondaryRole: "Roamer",
          rank: "Mythic",
          status: "Ready",
          isValid: status !== "player_cancelled",
          clerkUserId: "private-member-clerk-id",
          profileId,
          participationMode: status === "ongoing" ? "party" : "solo",
          createdAt: now,
          updatedAt: now,
        });
        if (assigned) {
          const rosterPlayerIds = [playerId];
          for (let index = 1; index < 5; index++) {
            rosterPlayerIds.push(
              await ctx.db.insert("players", {
                roomId,
                roomCode,
                name: `Private teammate ${index}`,
                nickname: `Teammate ${index}`,
                mainRole: "Flex",
                secondaryRole: "",
                rank: "Mythic",
                status: "Ready",
                isValid: true,
                createdAt: now + index,
                updatedAt: now,
              }),
            );
          }
          await ctx.db.insert("tournamentParticipants", {
            tournamentId,
            sourceType: "team",
            sourceTeamName: "Team Northstar",
            displayName: "Team Northstar",
            catalogIdentity: {
              key: "northstar",
              name: "Team Northstar",
              code: "NS",
              accent: "#3366ff",
              logoSrc: "/team-logos/northstar.png",
            },
            status: "selected",
            rosterPlayerIds,
            createdAt: now,
            updatedAt: now,
          });
        }
        rows.push({ status, tournamentId, playerId });
      }
      return rows;
    });

    const result = await t
      .withIdentity({ subject: "private-member-clerk-id", issuer: "https://clerk.test" })
      .query(anyApi.tournamentParticipation.listMyActiveTournamentParticipations, {});
    const rows = result as Array<{ tournamentId: string; tournamentStatus: string }>;

    expect(rows.map((row) => row.tournamentStatus)).toEqual([
      "ongoing",
      "ready",
      "registration_closed",
      "registration_open",
      "draft",
    ]);
    expect(result[0]).toMatchObject({
      tournamentName: "Tournament ongoing",
      roomCode: "profile-ongoing",
      roomTitle: "Room ongoing",
      participantMode: "team",
      participationMode: "party",
      registrationStatus: "closed",
      status: "assigned",
      team: {
        teamName: "Team Northstar",
        logoSrc: "/team-logos/northstar.png",
        rosterCount: 5,
        rosterReady: true,
      },
    });
    expect(result[1]).toMatchObject({
      tournamentName: "Tournament ready",
      participantMode: "individual",
      status: "joined",
      team: null,
    });
    expect(new Set(rows.map((row) => row.tournamentId)).size).toBe(rows.length);
    expect(fixture).toHaveLength(8);
    const serialized = JSON.stringify(result);
    for (const secret of [
      "private-member-clerk-id",
      "profileId",
      "clerkUserId",
      "PRIVATE_WHATSAPP",
      "PRIVATE_MLBB_ID",
      "Private teammate",
      "rosterPlayerIds",
    ]) {
      expect(serialized).not.toContain(secret);
    }
  }, 30_000);
});
