import { anyApi } from "convex/server";
import { expect, test } from "./fixtures";
import { createBackendE2EClient } from "./dev-convex-client";

function requiredEnvironment(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`BLOCKED: missing E2E variable ${name}`);
  return value;
}

test("reads back and removes one ledgered Tournament V2 dev fixture", async () => {
  const { client, close } = createBackendE2EClient();
  let adminToken = "";
  try {
    const session = await client.action(anyApi.auth.loginAdmin, {
      username: requiredEnvironment("PLP_E2E_SUPERADMIN_USERNAME"),
      password: requiredEnvironment("PLP_E2E_SUPERADMIN_PASSWORD"),
    });
    adminToken = session.token;

    const roomCode = requiredEnvironment("PLP_E2E_RECOVERY_ROOM_CODE");
    const tournamentId = requiredEnvironment("PLP_E2E_RECOVERY_TOURNAMENT_ID");
    const publicEvent = await client.query(anyApi.tournaments.getPublic, { tournamentId });
    const roomBeforeCleanup = await client.query(anyApi.rooms.getRoomByCode, { roomCode });

    if (publicEvent === null && roomBeforeCleanup === null) {
      console.log("BACKEND_E2E_RECOVERY_STEP fixture_already_absent");
    } else {
      if (publicEvent === null || roomBeforeCleanup === null) {
        throw new Error("Recovery found only part of the ledgered tournament/room fixture.");
      }
      const details = await client.query(anyApi.tournaments.getAdmin, { adminToken, tournamentId });
      expect(details.tournament.name).toMatch(/^PLP V2 E2E /);
      expect(details.room.roomCode.toLowerCase()).toBe(roomCode.toLowerCase());
      console.log("BACKEND_E2E_RECOVERY_STEP admin_readback");

      expect(roomBeforeCleanup?._id).toBe(details.room._id);
      const summary = await client.query(anyApi.roomTournamentSummary.getForRoom, {
        roomId: details.room._id,
      });
      expect(summary?.tournamentName).toBe(details.tournament.name);
      console.log("BACKEND_E2E_RECOVERY_STEP room_relationship_readback");

      const playerIds = [...details.playerCandidates, ...details.waitlistCandidates].map(
        (player: { _id: string }) => player._id,
      );
      const cleanup = await client.mutation(anyApi.devE2EFixtures.cleanupDevE2EFixtures, {
        adminToken,
        tournamentId,
        roomId: details.room._id,
        playerIds,
        clerkUserIds: [
          requiredEnvironment("PLP_E2E_MEMBER_A_CLERK_USER_ID"),
          requiredEnvironment("PLP_E2E_MEMBER_B_CLERK_USER_ID"),
        ],
      });
      expect(cleanup.deletedRoom).toBe(true);
      await expect(
        client.query(anyApi.tournaments.getPublic, { tournamentId }),
      ).resolves.toBeNull();
      await expect(
        client.query(anyApi.rooms.getRoomByCode, { roomCode: roomCode.toLowerCase() }),
      ).resolves.toBeNull();
    }

    const operatorUsername = requiredEnvironment("PLP_E2E_BRACKET_OPERATOR_USERNAME");
    const access = await client.query(anyApi.auth.listAdminAccess, { adminToken });
    const operator = access.find((row: { username: string }) => row.username === operatorUsername);
    if (operator) {
      await client.mutation(anyApi.auth.deleteAdmin, { adminToken, id: operator.adminId });
    }
    const accessAfterCleanup = await client.query(anyApi.auth.listAdminAccess, { adminToken });
    expect(
      accessAfterCleanup.some((row: { username: string }) => row.username === operatorUsername),
    ).toBe(false);

    await client.mutation(anyApi.auth.revokeAdminSession, { token: adminToken });
    adminToken = "";
    await expect(
      client.query(anyApi.auth.getCurrentAdminAccess, { adminToken: session.token }),
    ).resolves.toBeNull();
    console.log("BACKEND_E2E_RECOVERY_STEP cleanup_readback_and_session_revocation");
  } finally {
    if (adminToken) {
      await client.mutation(anyApi.auth.revokeAdminSession, { token: adminToken }).catch(() => {});
    }
    await close();
  }
});
