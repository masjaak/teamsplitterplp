import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdmin, requireAdminCapability, requireSuperadmin } from "./admin_auth";
import { cleanProfileFixtures, takeBounded } from "./devE2EFixtureCleanupHelpers";
import { hasCompleteVerificationSubmission } from "./lib/profileMembershipPolicy";
import { isPrivilegedClerkUser } from "./lib/profileMemberWorkflow";

const FIXTURE_TARGET = "formal-peccary-255";
const EVENT_PREFIX = "PLP V2 E2E";
const ROOM_PREFIX = "T2E2E";
const PLAYER_FIXTURE_TAG = "tournament-v2-e2e-fixture-v1";
const PROFILE_FIXTURE_REASON = "E2E_TEST_FIXTURE_ONLY: external group membership not exercised";
const HERMES_AGENT_ID = "plp-hermes";
const ROLES = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"] as const;
const RANKS = [
  "Mythical Immortal",
  "Mythical Glory",
  "Mythical Honor",
  "Mythic",
  "Legend",
  "Epic",
] as const;

function assertDevelopmentTarget() {
  if (process.env.PLP_V2_E2E_FIXTURE_TARGET !== FIXTURE_TARGET) {
    throw new ConvexError("Development E2E fixtures are disabled.");
  }
}

function isE2ERoomCode(roomCode: string) {
  return roomCode.toLowerCase().startsWith(ROOM_PREFIX.toLowerCase());
}

async function getTestEvent(ctx: MutationCtx, tournamentId: Id<"tournaments">) {
  const tournament = await ctx.db.get(tournamentId);
  if (!tournament || !tournament.name.startsWith(EVENT_PREFIX)) {
    throw new ConvexError("Tournament is outside the E2E fixture namespace.");
  }
  const room = await ctx.db.get(tournament.roomId);
  if (!room || !room.title.startsWith(EVENT_PREFIX) || !isE2ERoomCode(room.roomCode)) {
    throw new ConvexError("Room is outside the E2E fixture namespace.");
  }
  if (
    tournament.registrationPolicy !== "solo_v2" ||
    tournament.participantMode !== "team" ||
    tournament.teamSize !== 5 ||
    room.maxPlayers < 10 ||
    room.maxPlayers > 160 ||
    room.maxPlayers % 5 !== 0
  ) {
    throw new ConvexError("Tournament configuration is outside the supported E2E fixture bounds.");
  }
  return { tournament, room };
}

export const findTestEventByRoomCode = query({
  args: { adminToken: v.string(), roomCode: v.string() },
  returns: v.union(
    v.null(),
    v.object({ tournamentId: v.id("tournaments"), roomId: v.id("rooms") }),
  ),
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    assertDevelopmentTarget();
    const roomCode = args.roomCode.trim().toLowerCase();
    if (!isE2ERoomCode(roomCode)) {
      throw new ConvexError("Room code is outside the E2E fixture namespace.");
    }
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .unique();
    if (!room) return null;
    if (!room.title.startsWith(EVENT_PREFIX) || !isE2ERoomCode(room.roomCode)) {
      throw new ConvexError("Room is outside the E2E fixture namespace.");
    }
    const tournaments = await ctx.db
      .query("tournaments")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .take(2);
    if (tournaments.length > 1) {
      throw new ConvexError("E2E fixture room has multiple tournaments.");
    }
    const tournament = tournaments[0];
    if (!tournament) return null;
    if (!tournament.name.startsWith(EVENT_PREFIX)) {
      throw new ConvexError("Tournament is outside the E2E fixture namespace.");
    }
    return { tournamentId: tournament._id, roomId: room._id };
  },
});

async function listTournamentPlayers(ctx: MutationCtx, tournamentId: Id<"tournaments">) {
  const states = await Promise.all(
    (["main", "waitlist", "cancelled"] as const).map((state) =>
      ctx.db
        .query("players")
        .withIndex("by_tournamentId_registrationState", (q) =>
          q.eq("tournamentId", tournamentId).eq("tournamentRegistrationState", state),
        )
        .take(162),
    ),
  );
  return states.flat();
}

export const seedRosterParticipants = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
  },
  returns: v.object({ count: v.number(), playerIds: v.array(v.id("players")) }),
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    assertDevelopmentTarget();
    const { tournament, room } = await getTestEvent(ctx, args.tournamentId);
    if (tournament.status !== "registration_open" || tournament.rosterStatus === "locked") {
      throw new ConvexError(
        "E2E roster fixtures require open registration and an unlocked roster.",
      );
    }

    const rows = await listTournamentPlayers(ctx, tournament._id);
    if (rows.length > 161)
      throw new ConvexError("E2E tournament already exceeds its fixture bound.");
    const fixtureRows = rows.filter((row) => row.manualNote === PLAYER_FIXTURE_TAG);
    const registeredRows = rows.filter((row) => row.manualNote !== PLAYER_FIXTURE_TAG);
    const fixtureCount = Math.max(
      0,
      room.maxPlayers -
        registeredRows.filter((row) => row.tournamentRegistrationState === "main").length,
    );

    if (fixtureRows.length > 0) {
      if (
        fixtureRows.length !== fixtureCount ||
        fixtureRows.some(
          (row) =>
            row.tournamentRegistrationState !== "main" ||
            row.isValid !== true ||
            !row.tournamentNicknameKey?.startsWith("t2e2e-"),
        )
      ) {
        throw new ConvexError("Existing E2E roster fixtures are incomplete or inconsistent.");
      }
      return {
        count: fixtureRows.length,
        playerIds: fixtureRows
          .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))
          .map((row) => row._id),
      };
    }

    if (
      registeredRows.some((row) => row.tournamentRegistrationState === "waitlist") ||
      registeredRows.some((row) => row.tournamentRegistrationState !== "main") ||
      registeredRows.length > room.maxPlayers
    ) {
      throw new ConvexError("E2E roster fixture setup requires only bounded main registrations.");
    }

    const fixtureKey = String(tournament._id)
      .replace(/[^a-z0-9]/gi, "")
      .slice(-12)
      .toLowerCase();
    const now = Date.now();
    const playerIds: Id<"players">[] = [];
    for (let index = 0; index < fixtureCount; index++) {
      const roleIndex = Math.floor(index / 3) % ROLES.length;
      const rank =
        RANKS[
          Math.floor(index / Math.max(1, Math.ceil(fixtureCount / RANKS.length))) % RANKS.length
        ];
      const stars = rank.startsWith("Mythical") ? (index * 7) % 101 : 0;
      playerIds.push(
        await ctx.db.insert("players", {
          roomId: room._id,
          roomCode: room.roomCode,
          tournamentId: tournament._id,
          tournamentRegistrationState: "main",
          tournamentNicknameKey: `t2e2e-${fixtureKey}-${String(index + 1).padStart(3, "0")}`,
          manualNote: PLAYER_FIXTURE_TAG,
          clerkUserId: `fixture-tournament-v2-${fixtureKey}-${index + 1}`,
          participationMode: "solo",
          name: `PLP V2 E2E Fixture ${String(index + 1).padStart(3, "0")}`,
          nickname: `T2E2E${fixtureKey}${String(index + 1).padStart(3, "0")}`,
          mainRole: ROLES[roleIndex],
          secondaryRole: ROLES[(roleIndex + 1) % ROLES.length],
          rank,
          rankStars: stars,
          status: "Ready",
          isValid: true,
          createdAt: now + index,
          updatedAt: now + index,
        }),
      );
    }
    return { count: playerIds.length, playerIds };
  },
});

export const grantTestMembershipFixture = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
    expectedClerkUserId: v.string(),
  },
  returns: v.object({
    fixtureApplied: v.boolean(),
    memberStatus: v.literal("verified_member"),
    profileId: v.id("profiles"),
    externalMembershipVerified: v.literal(false),
  }),
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_review");
    assertDevelopmentTarget();
    const profile = await ctx.db.get(args.profileId);
    if (
      !profile ||
      profile.clerkUserId !== args.expectedClerkUserId ||
      !profile.displayName?.startsWith(`${EVENT_PREFIX} Member `) ||
      !profile.ingameNicknameDisplay?.startsWith("T2E2E")
    ) {
      throw new ConvexError("Test profile identity does not match.");
    }
    if (await isPrivilegedClerkUser(ctx, profile.clerkUserId)) {
      throw new ConvexError("Admin identities cannot receive a member test fixture.");
    }
    if (
      profile.memberStatus === "verified_member" &&
      profile.whatsappReconciliationReason === PROFILE_FIXTURE_REASON
    ) {
      return {
        fixtureApplied: false,
        memberStatus: "verified_member" as const,
        profileId: profile._id,
        externalMembershipVerified: false as const,
      };
    }
    if (profile.memberStatus !== "pending_review" || !hasCompleteVerificationSubmission(profile)) {
      throw new ConvexError("Only a complete pending E2E test profile can receive the fixture.");
    }

    const now = Date.now();
    await ctx.db.patch(profile._id, {
      memberStatus: "verified_member",
      approvedAt: now,
      approvedBy: "Tournament V2 E2E fixture",
      whatsappReconciliationState: "VERIFIED",
      whatsappMembershipProofAt: now,
      whatsappMembershipProofSource: "hermes_group_presence",
      whatsappReconciliationLastCheckedAt: now,
      whatsappReconciliationReason: PROFILE_FIXTURE_REASON,
      updatedAt: now,
    });
    await ctx.db.insert("profileVerificationAuditLogs", {
      profileId: profile._id,
      action: "dev_e2e_membership_fixture_applied",
      actorLabel: "Tournament V2 E2E fixture",
      beforeStatus: "pending_review",
      afterStatus: "verified_member",
      reason: PROFILE_FIXTURE_REASON,
      createdAt: now,
    });
    return {
      fixtureApplied: true,
      memberStatus: "verified_member" as const,
      profileId: profile._id,
      externalMembershipVerified: false as const,
    };
  },
});

export const expireTestAdminSessions = mutation({
  args: {
    adminToken: v.string(),
    targetAdminId: v.id("admins"),
  },
  returns: v.object({ expiredSessions: v.number() }),
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const superadmin = await requireSuperadmin(ctx, args.adminToken);
    assertDevelopmentTarget();
    if (superadmin.adminId === args.targetAdminId) {
      throw new ConvexError("The E2E fixture cannot expire its own superadmin session.");
    }
    const admin = await ctx.db.get(args.targetAdminId);
    const accessRows = await ctx.db
      .query("adminAccess")
      .withIndex("by_adminId", (q) => q.eq("adminId", args.targetAdminId))
      .take(2);
    if (
      !admin?.username.startsWith("plp_v2_e2e_") ||
      accessRows.length !== 1 ||
      accessRows[0].role !== "admin" ||
      accessRows[0].status !== "active" ||
      accessRows[0].clerkUserId !== "" ||
      accessRows[0].permissions.length !== 1 ||
      accessRows[0].permissions[0] !== "bracket_match"
    ) {
      throw new ConvexError("Refusing to expire a non-fixture bracket operator.");
    }
    const sessions = await takeBounded(ctx.db.query("adminSessions"), 500, "admin sessions");
    const targetSessions = sessions.filter((session) => session.adminId === args.targetAdminId);
    if (targetSessions.length === 0)
      throw new ConvexError("E2E bracket operator has no session to expire.");
    const expiredAt = Date.now() - 1;
    for (const session of targetSessions) await ctx.db.patch(session._id, { expiresAt: expiredAt });
    return { expiredSessions: targetSessions.length };
  },
});

export const cleanupDevE2EFixtures = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    roomId: v.id("rooms"),
    playerIds: v.array(v.id("players")),
    clerkUserIds: v.array(v.string()),
  },
  returns: v.object({
    deletedPlayers: v.number(),
    deletedProfiles: v.number(),
    deletedRoom: v.boolean(),
    deletedMatches: v.number(),
    deletedStages: v.number(),
    deletedParticipants: v.number(),
    deletedAuditLogs: v.number(),
  }),
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    assertDevelopmentTarget();
    if (
      args.playerIds.length > 512 ||
      new Set(args.playerIds.map(String)).size !== args.playerIds.length ||
      args.clerkUserIds.length > 8 ||
      new Set(args.clerkUserIds).size !== args.clerkUserIds.length
    ) {
      throw new ConvexError("E2E cleanup identifiers are duplicated or exceed their bounds.");
    }
    const tournament = await ctx.db.get(args.tournamentId);
    if (
      tournament &&
      (!tournament.name.startsWith(EVENT_PREFIX) || tournament.roomId !== args.roomId)
    ) {
      throw new ConvexError("Refusing to clean a tournament outside the E2E fixture namespace.");
    }
    const room = await ctx.db.get(args.roomId);
    if (room && (!room.title.startsWith(EVENT_PREFIX) || !isE2ERoomCode(room.roomCode))) {
      throw new ConvexError("Refusing to clean a room outside the E2E fixture namespace.");
    }
    if (!tournament && !room) {
      const deletedProfiles = await cleanProfileFixtures(ctx, args.clerkUserIds);
      return {
        deletedPlayers: 0,
        deletedProfiles,
        deletedRoom: false,
        deletedMatches: 0,
        deletedStages: 0,
        deletedParticipants: 0,
        deletedAuditLogs: 0,
      };
    }
    if (!room) throw new ConvexError("E2E tournament room is missing; refusing partial cleanup.");

    const [
      matches,
      stages,
      participants,
      auditLogs,
      selections,
      generations,
      responses,
      attendance,
      calendar,
      legacyBrackets,
      legacyMatches,
    ] = await Promise.all([
      takeBounded(
        ctx.db
          .query("tournamentMatches")
          .withIndex("by_tournamentId", (q) => q.eq("tournamentId", args.tournamentId)),
        1_000,
        "tournament matches",
      ),
      takeBounded(
        ctx.db
          .query("tournamentStages")
          .withIndex("by_tournamentId", (q) => q.eq("tournamentId", args.tournamentId)),
        100,
        "tournament stages",
      ),
      takeBounded(
        ctx.db
          .query("tournamentParticipants")
          .withIndex("by_tournamentId", (q) => q.eq("tournamentId", args.tournamentId)),
        1_000,
        "tournament participants",
      ),
      takeBounded(
        ctx.db
          .query("auditLogs")
          .withIndex("by_roomId_createdAt", (q) => q.eq("roomId", args.roomId)),
        1_000,
        "room audit logs",
      ),
      takeBounded(
        ctx.db
          .query("roomCompetitiveSelections")
          .withIndex("by_roomId", (q) => q.eq("roomId", args.roomId)),
        500,
        "room competitive selections",
      ),
      takeBounded(
        ctx.db
          .query("roomCompetitiveTeamGenerations")
          .withIndex("by_roomId", (q) => q.eq("roomId", args.roomId)),
        100,
        "room team generations",
      ),
      takeBounded(
        ctx.db
          .query("tournamentResponses")
          .withIndex("by_roomId", (q) => q.eq("roomId", args.roomId)),
        500,
        "tournament responses",
      ),
      takeBounded(
        ctx.db.query("matchAttendance").withIndex("by_roomId", (q) => q.eq("roomId", args.roomId)),
        500,
        "match attendance",
      ),
      takeBounded(
        ctx.db
          .query("calendarEngagement")
          .withIndex("by_roomId", (q) => q.eq("roomId", args.roomId)),
        500,
        "calendar engagement",
      ),
      takeBounded(
        ctx.db.query("brackets").withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode)),
        100,
        "legacy brackets",
      ),
      takeBounded(
        ctx.db
          .query("bracketMatches")
          .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode)),
        500,
        "legacy bracket matches",
      ),
    ]);

    let deletedPlayers = 0;
    for (const playerId of args.playerIds) {
      const player = await ctx.db.get(playerId);
      if (!player) continue;
      if (
        player.roomId !== args.roomId ||
        player.tournamentId !== args.tournamentId ||
        (player.manualNote !== PLAYER_FIXTURE_TAG &&
          !args.clerkUserIds.includes(player.clerkUserId ?? ""))
      ) {
        throw new ConvexError("Refusing to delete a player outside the recorded E2E fixture IDs.");
      }
      await ctx.db.delete(playerId);
      deletedPlayers += 1;
    }
    for (const row of matches) await ctx.db.delete(row._id);
    for (const row of stages) await ctx.db.delete(row._id);
    for (const row of participants) await ctx.db.delete(row._id);
    for (const row of auditLogs) await ctx.db.delete(row._id);
    for (const row of selections) await ctx.db.delete(row._id);
    for (const row of generations) await ctx.db.delete(row._id);
    for (const row of responses) await ctx.db.delete(row._id);
    for (const row of attendance) await ctx.db.delete(row._id);
    for (const row of calendar) await ctx.db.delete(row._id);
    for (const row of legacyMatches) await ctx.db.delete(row._id);
    for (const row of legacyBrackets) await ctx.db.delete(row._id);
    if (tournament) await ctx.db.delete(args.tournamentId);
    const deletedProfiles = await cleanProfileFixtures(ctx, args.clerkUserIds);
    await ctx.db.delete(args.roomId);

    return {
      deletedPlayers,
      deletedProfiles,
      deletedRoom: true,
      deletedMatches: matches.length,
      deletedStages: stages.length,
      deletedParticipants: participants.length,
      deletedAuditLogs: auditLogs.length,
    };
  },
});
