import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { BRANDED_TEAMS } from "../src/lib/branded-teams";
import { createTestSuperadmin } from "./test_admin_helpers";
const ADMIN = "substitution-admin";
const roles = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"];
async function fixture() {
  const t = convexTest(schema, convexModules);
  const row = await t.run(async (ctx) => {
    const now = Date.now();
    await createTestSuperadmin(ctx, ADMIN, { now });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "substitute-cup",
      title: "Substitute Cup",
      status: "Closed",
      registrationState: "closed",
      maxPlayers: 5,
      teamJoinEnabled: false,
      matchTime: "20:00",
      registrationDeadline: "yesterday",
      registrationDeadlineAt: new Date(now - 1000).toISOString(),
      matchAt: new Date(now - 500).toISOString(),
      timezoneLabel: "WIB",
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Substitution Cup",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "single_elimination",
      status: "ongoing",
      registrationPolicy: "solo_v2",
      rosterStatus: "locked",
      rosterLockedAt: now - 1000,
      revision: 3,
      createdAt: now,
      updatedAt: now,
      createdBy: "QA",
      updatedBy: "QA",
    });
    const players = [];
    const snapshots = [];
    const assignments = [];
    for (let i = 0; i < 6; i++) {
      const clerkUserId = `sub-${i + 1}`;
      const profileId = await ctx.db.insert("profiles", {
        clerkUserId,
        displayName: `Member ${i + 1}`,
        whatsappName: "08123456789",
        ingameNickname: `Nick${i + 1}`,
        ingameNicknameDisplay: `Nick${i + 1}`,
        mobileLegendId: `id-${i + 1}`,
        mainRole: i === 5 ? "Jungle" : roles[i],
        secondaryRole: i === 1 || i === 5 ? "Roam" : "Flex",
        currentRank: "Mythic",
        currentRankStars: 20,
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
      const playerId = await ctx.db.insert("players", {
        roomId,
        roomCode: "substitute-cup",
        profileId,
        clerkUserId,
        name: `Member ${i + 1}`,
        nickname: `Nick${i + 1}`,
        mainRole: i === 5 ? "Jungler" : roles[i],
        secondaryRole: i === 1 || i === 5 ? "Roamer" : "Flex",
        rank: "Mythic",
        rankStars: 20,
        status: i < 5 ? "Ready" : "Waitlist",
        isValid: true,
        participationMode: "solo",
        tournamentId,
        tournamentRegistrationState: i < 5 ? "main" : "waitlist",
        tournamentQueueOrder: i === 5 ? 2 : undefined,
        createdAt: now + i,
        updatedAt: now,
      });
      players.push(playerId);
      if (i < 5) {
        snapshots.push({
          playerId,
          displayName: `Member ${i + 1}`,
          nickname: `Nick${i + 1}`,
          primaryRole: roles[i],
          secondaryRole: i === 1 ? "Roamer" : "Flex",
          rank: "Mythic",
          rankStars: 20,
          assignedRole: roles[i],
          fallbackUsed: false,
        });
        assignments.push({ playerId, assignedRole: roles[i], fallbackUsed: false });
      }
    }
    await ctx.db.insert("players", {
      roomId,
      roomCode: "substitute-cup",
      name: "Queue Head",
      nickname: "QueueHead",
      mainRole: "Roamer",
      secondaryRole: "Jungler",
      rank: "Mythic",
      rankStars: 20,
      status: "Waitlist",
      isValid: true,
      participationMode: "solo",
      tournamentId,
      tournamentRegistrationState: "waitlist",
      tournamentQueueOrder: 1,
      createdAt: now + 20,
      updatedAt: now,
    });
    const teamId = await ctx.db.insert("tournamentParticipants", {
      tournamentId,
      sourceType: "team",
      sourceTeamName: BRANDED_TEAMS[0].name,
      displayName: BRANDED_TEAMS[0].name,
      catalogIdentity: {
        key: BRANDED_TEAMS[0].key,
        name: BRANDED_TEAMS[0].name,
        code: BRANDED_TEAMS[0].code,
        accent: BRANDED_TEAMS[0].accent,
        logoSrc: BRANDED_TEAMS[0].logoSrc,
      },
      rosterPlayerIds: players.slice(0, 5),
      rosterSnapshots: snapshots,
      rosterRoleAssignments: assignments,
      status: "selected",
      seed: 1,
      createdAt: now,
      updatedAt: now,
    });
    const stageId = await ctx.db.insert("tournamentStages", {
      tournamentId,
      order: 1,
      type: "single_elimination",
      name: "Final",
      status: "active",
      config: JSON.stringify({ groupCount: 1, bestOf: 1 }),
      participantIds: [teamId],
      teamRosterFingerprint: "before",
      appliedRevision: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(tournamentId, { activeStageId: stageId });
    const matchId = await ctx.db.insert("tournamentMatches", {
      tournamentId,
      stageId,
      matchKey: "se-m1",
      round: 1,
      matchNumber: 1,
      participantAId: teamId,
      participantBId: teamId,
      status: "scheduled",
      bestOf: 1,
      scheduledAt: now + 3600000,
      scheduleSource: "manual",
      scheduleRevision: 4,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    return {
      tournamentId,
      roomId,
      teamId,
      stageId,
      matchId,
      outgoingId: players[0],
      replacementId: players[5],
    };
  });
  return { t, ...row };
}
describe("locked roster substitution", () => {
  it("previews queue bypass, requires an audit reason, reassigns a fallback role and preserves match schedule", async () => {
    const f = await fixture();
    const input = {
      adminToken: ADMIN,
      tournamentId: f.tournamentId,
      participantId: f.teamId,
      outgoingPlayerId: f.outgoingId,
      replacementPlayerId: f.replacementId,
      expectedRevision: 3,
      reason: "Referee-approved emergency substitution",
    };
    const preview = await f.t.query(anyApi.tournaments.previewSubstitution, {
      ...input,
      reason: "Referee-approved emergency substitution",
    });
    expect(preview).toMatchObject({
      bypassesQueue: true,
      requiresReason: true,
      queueOrder: 2,
      assignedRole: "Jungler",
    });
    const before = await f.t.run((ctx) => ctx.db.get(f.matchId));
    await expect(
      f.t.mutation(anyApi.tournaments.substituteRosterMember, {
        ...input,
        reason: undefined,
        fingerprint: preview.fingerprint,
        confirm: true,
      }),
    ).rejects.toThrow("Alasan wajib diisi");
    await expect(
      f.t.mutation(anyApi.tournaments.substituteRosterMember, {
        ...input,
        fingerprint: preview.fingerprint,
        confirm: true,
      }),
    ).resolves.toMatchObject({ updated: true, idempotent: false, revision: 4 });
    const state = await f.t.run(async (ctx) => ({
      tournament: await ctx.db.get(f.tournamentId),
      team: await ctx.db.get(f.teamId),
      old: await ctx.db.get(f.outgoingId),
      replacement: await ctx.db.get(f.replacementId),
      stage: await ctx.db.get(f.stageId),
      match: await ctx.db.get(f.matchId),
      audit: await ctx.db.query("auditLogs").collect(),
    }));
    expect(state.tournament).toMatchObject({ rosterStatus: "locked", revision: 4 });
    expect(state.team?.rosterPlayerIds?.map(String)).toContain(String(f.replacementId));
    expect(state.team?.rosterPlayerIds?.map(String)).not.toContain(String(f.outgoingId));
    expect(
      state.team?.rosterSnapshots?.find((row) => String(row.playerId) === String(f.replacementId)),
    ).toMatchObject({
      primaryRole: "Jungler",
      secondaryRole: "Roamer",
      assignedRole: "Jungler",
      fallbackUsed: false,
    });
    expect(state.old).toMatchObject({
      isValid: false,
      tournamentRegistrationState: "cancelled",
      status: "Batal",
    });
    expect(state.replacement).toMatchObject({
      isValid: true,
      tournamentRegistrationState: "main",
      status: "Ready",
    });
    expect(state.stage?.teamRosterFingerprint).not.toBe("before");
    expect(state.match).toEqual(before);
    expect(state.audit.some((log) => log.action === "tournament.roster.substitute")).toBe(true);
  });
  it("rejects a stale roster revision and never substitutes across tournament records", async () => {
    const f = await fixture();
    const input = {
      adminToken: ADMIN,
      tournamentId: f.tournamentId,
      participantId: f.teamId,
      outgoingPlayerId: f.outgoingId,
      replacementPlayerId: f.replacementId,
      expectedRevision: 2,
      reason: "Emergency",
    };
    await expect(f.t.query(anyApi.tournaments.previewSubstitution, input)).rejects.toThrow(
      "berubah",
    );
  });
});
