import { defineTable } from "convex/server";
import { v } from "convex/values";

// Canonical tournament tables. All additions remain optional for existing rows.
export const tournamentTables = {
  tournaments: defineTable({
    roomId: v.id("rooms"),
    name: v.string(),
    participantMode: v.string(), // "individual" | "team"
    teamSize: v.number(),
    formatPreset: v.string(),
    status: v.string(),
    activeStageId: v.optional(v.id("tournamentStages")),
    revision: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
    createdBy: v.string(),
    updatedBy: v.string(),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    championParticipantId: v.optional(v.id("tournamentParticipants")),
    archivedAt: v.optional(v.number()),
    archivedFromStatus: v.optional(v.string()),
    deletedAt: v.optional(v.number()),
    // Unpublished Team Splitter draft (admin only; cleared on publish).
    teamDraft: v.optional(
      v.object({
        teams: v.array(
          v.object({
            teamIndex: v.number(),
            name: v.optional(v.string()),
            captainPlayerId: v.optional(v.id("players")),
            logoStorageId: v.optional(v.id("_storage")),
            playerIds: v.array(v.id("players")),
          }),
        ),
        updatedAt: v.number(),
      }),
    ),
    registrationPolicy: v.optional(v.union(v.literal("solo_v2"), v.literal("squad_v1"))),
    // squad_v1 only: approved-squad cap and roster shape.
    squadCapacity: v.optional(v.number()),
    squadRules: v.optional(v.object({ activePlayers: v.number(), maxSubstitutes: v.number() })),
    creationKey: v.optional(v.string()),
    creationFingerprint: v.optional(v.string()),
    registrationWaitlistSequence: v.optional(v.number()),
    rosterStatus: v.optional(
      v.union(v.literal("pending"), v.literal("review"), v.literal("locked")),
    ),
    rosterLockedAt: v.optional(v.number()),
    rosterLockedBy: v.optional(v.string()),
    lastTeamGenerationFingerprint: v.optional(v.string()),
    lastCapacityChangeFingerprint: v.optional(v.string()),
    lastRosterSubstitutionFingerprint: v.optional(v.string()),
    teamGenerationAlgorithmVersion: v.optional(v.string()),
  })
    .index("by_roomId", ["roomId"])
    .index("by_creationKey", ["creationKey"])
    .index("by_status", ["status"])
    .index("by_updatedAt", ["updatedAt"]),

  // Captain-registered squads for squad_v1 tournaments. An approved squad owns one
  // tournamentParticipants row (participantId), which the stage engine uses as usual.
  tournamentSquads: defineTable({
    tournamentId: v.id("tournaments"),
    name: v.string(),
    nameKey: v.string(),
    logoStorageId: v.id("_storage"),
    captainProfileId: v.id("profiles"),
    playerProfileIds: v.array(v.id("profiles")),
    substituteProfileIds: v.array(v.id("profiles")),
    status: v.string(), // see tournament_squad_rules.ts
    rejectionReason: v.optional(v.string()),
    holdReason: v.optional(v.string()),
    disputedByProfileIds: v.optional(v.array(v.id("profiles"))),
    participantId: v.optional(v.id("tournamentParticipants")),
    // Legacy captain-confirmed consent; invitation-era squads leave it unset.
    consentConfirmedAt: v.optional(v.number()),
    // Absent on legacy squads. One row per invited member (see tournament_squad_rules.ts).
    invitations: v.optional(
      v.array(
        v.object({
          profileId: v.id("profiles"),
          role: v.string(),
          status: v.string(),
          invitedAt: v.number(),
          expiresAt: v.number(),
          respondedAt: v.optional(v.number()),
          notifiedAt: v.optional(v.number()),
          confirmationSource: v.optional(v.union(v.literal("member"), v.literal("admin"))),
          adminConfirmedAt: v.optional(v.number()),
          adminConfirmedBy: v.optional(v.string()),
          adminConfirmationReason: v.optional(v.string()),
        }),
      ),
    ),
    finalizedAt: v.optional(v.number()),
    submittedAt: v.number(),
    reviewedAt: v.optional(v.number()),
    reviewedBy: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_tournamentId", ["tournamentId"])
    .index("by_captainProfileId", ["captainProfileId"]),

  tournamentStages: defineTable({
    tournamentId: v.id("tournaments"),
    order: v.number(),
    type: v.string(),
    name: v.string(),
    status: v.string(),
    config: v.string(),
    sourceStageId: v.optional(v.id("tournamentStages")),
    participantIds: v.optional(v.array(v.id("tournamentParticipants"))),
    groupAssignmentSource: v.optional(v.string()), // "auto" | "admin"
    // Additive roster fingerprint. Team-mode bracket publication/start must
    // detect a room roster change after the bracket was generated.
    teamRosterFingerprint: v.optional(v.string()),
    appliedRevision: v.optional(v.number()),
    previewToken: v.optional(v.string()),
    lastSchedulePlanFingerprint: v.optional(v.string()),
    schedulePlanningConfig: v.optional(v.string()),
    // Official per-group Kill Diff recap (Squad Clash tie-break), verified against the results fingerprint.
    killRecap: v.optional(
      v.array(
        v.object({
          group: v.string(),
          rows: v.array(
            v.object({
              participantId: v.id("tournamentParticipants"),
              killsFor: v.number(),
              killsAgainst: v.number(),
            }),
          ),
          revision: v.number(),
          resultFingerprint: v.string(),
          savedAt: v.number(),
        }),
      ),
    ),
    revision: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_tournamentId", ["tournamentId"])
    .index("by_tournamentId_order", ["tournamentId", "order"]),

  tournamentParticipants: defineTable({
    tournamentId: v.id("tournaments"),
    sourceType: v.string(), // "player" | "team"
    sourcePlayerId: v.optional(v.id("players")),
    sourceProfileId: v.optional(v.id("profiles")),
    sourceTeamName: v.optional(v.string()),
    displayName: v.string(),
    profileUsername: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
    identityStatus: v.optional(v.string()),
    nameSource: v.optional(v.string()), // "registered" | "admin" | "generated"
    // Atomic team identity snapshot for new canonical team participants.
    // Legacy rows may omit it and remain readable through a safe fallback.
    catalogIdentity: v.optional(
      v.object({
        key: v.string(),
        name: v.string(),
        code: v.string(),
        accent: v.string(),
        logoSrc: v.string(),
      }),
    ),
    // Tournament-scoped roster snapshot. Legacy room player assignments stay
    // readable, but new tournament generation does not depend on them.
    // Team captain picked by the admin before publication (one of rosterPlayerIds).
    captainPlayerId: v.optional(v.id("players")),
    // Admin-uploaded team logo (Team Splitter); its URL is mirrored into catalogIdentity.logoSrc.
    logoStorageId: v.optional(v.id("_storage")),
    rosterPlayerIds: v.optional(v.array(v.id("players"))),
    // Optional, tournament-scoped role output from the canonical team generator.
    // Older production team rows remain valid and project a null role.
    rosterRoleAssignments: v.optional(
      v.array(
        v.object({
          playerId: v.id("players"),
          assignedRole: v.string(),
          fallbackUsed: v.boolean(),
        }),
      ),
    ),
    rosterSnapshots: v.optional(
      v.array(
        v.object({
          playerId: v.id("players"),
          displayName: v.string(),
          nickname: v.string(),
          primaryRole: v.string(),
          secondaryRole: v.string(),
          rank: v.string(),
          rankStars: v.number(),
          assignedRole: v.string(),
          fallbackUsed: v.boolean(),
        }),
      ),
    ),
    status: v.string(), // "selected" | "reserve" | "invalid"
    seed: v.optional(v.number()),
    group: v.optional(v.string()),
    qualifyingRank: v.optional(v.number()),
    eliminatedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_tournamentId", ["tournamentId"])
    .index("by_sourceProfileId", ["sourceProfileId"])
    .index("by_tournamentId_sourcePlayerId", ["tournamentId", "sourcePlayerId"]),

  tournamentMatches: defineTable({
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
    matchKey: v.string(),
    group: v.optional(v.string()),
    bracketSection: v.optional(v.string()),
    round: v.number(),
    matchNumber: v.number(),
    participantAId: v.optional(v.id("tournamentParticipants")),
    participantBId: v.optional(v.id("tournamentParticipants")),
    scoreA: v.optional(v.number()),
    scoreB: v.optional(v.number()),
    winnerParticipantId: v.optional(v.id("tournamentParticipants")),
    loserParticipantId: v.optional(v.id("tournamentParticipants")),
    status: v.string(), // "scheduled" | "finished" | "bye"
    scheduledAt: v.optional(v.number()), // ms epoch; owned by tournamentMatches, edited by admins
    scheduleSource: v.optional(v.union(v.literal("manual"), v.literal("auto"))),
    scheduleRevision: v.optional(v.number()),
    // Livestream designation only; at most one per session (same scheduledAt). Never affects play.
    isBroadcast: v.optional(v.boolean()),
    resultRevision: v.optional(v.number()),
    // Round-robin ranking statistic, entered per finished match (A = -B). Absent = not entered yet.
    killDiffA: v.optional(v.number()),
    killDiffB: v.optional(v.number()),
    nextMatchKey: v.optional(v.string()),
    nextSlot: v.optional(v.string()),
    loserNextMatchKey: v.optional(v.string()),
    loserNextSlot: v.optional(v.string()),
    bestOf: v.number(),
    revision: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_tournamentId", ["tournamentId"])
    .index("by_stageId", ["stageId"])
    .index("by_stageId_matchKey", ["stageId", "matchKey"]),
};
