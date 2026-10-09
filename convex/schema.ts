import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { notificationAction, notificationAttachment } from "./notificationContract";

export default defineSchema({
  // ---------------------------------------------------------------------------
  // Rooms (mabar sessions). Each room is one mabar event with its own form
  // link, players, and settings. Adding rooms is non-destructive: existing
  // players without a roomId continue to validate (roomId is optional).
  // ---------------------------------------------------------------------------
  rooms: defineTable({
    roomCode: v.string(),
    title: v.string(),
    status: v.string(), // "Open" | "Closed" | "Finished" | "Archived"
    matchTime: v.string(),
    registrationDeadline: v.string(),
    maxPlayers: v.number(),
    closedMessage: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
    archivedAt: v.optional(v.number()),
    // New tz-aware datetime fields. Optional for backward compat with rooms
    // created before this change; new rooms always populate them.
    matchAt: v.optional(v.string()),
    registrationDeadlineAt: v.optional(v.string()),
    timezoneLabel: v.optional(v.string()), // "WIB" | "WITA" | "WIT"
    // Registration is independent from the room/tournament lifecycle.
    // Optional fields keep every existing room deploy-compatible.
    registrationState: v.optional(v.string()), // "open" | "closed"
    registrationOpenedAt: v.optional(v.number()),
    registrationClosedAt: v.optional(v.number()),
    registrationClosedReason: v.optional(v.string()), // "manual" | "deadline" | "capacity"
    registrationAutoCloseAt: v.optional(v.string()),
    // Per-room Open Graph image (admin uploads via Convex storage).
    // Optional + additive; rooms without one fall through to the
    // global /og-image.png. Resolved to a public URL by
    // `getRoomByCode` and consumed by `middleware.ts`.
    ogImageStorageId: v.optional(v.id("_storage")),
    // Per-room champion photo (admin uploads landscape + portrait via Convex
    // storage). Shown in the Juara section: portrait on mobile, landscape on
    // desktop. Additive/optional; resolved to public URLs by getRoomByCode.
    winnerPhotoLandscapeStorageId: v.optional(v.id("_storage")),
    winnerPhotoPortraitStorageId: v.optional(v.id("_storage")),
    // Phase 8 — match reminder push notification idempotency. Cron
    // sets this to ms-epoch the first time it fires the T-1hr
    // reminder so subsequent runs in the same window don't double-send.
    reminderSentAt: v.optional(v.number()),
    // Per-room team-join control. `true` (default for legacy rooms
    // without this field) lets members choose Ikut Solo or Bareng
    // Temen; `false` restricts the room to Ikut Solo. Additive +
    // optional so every existing room stays valid with zero migration.
    teamJoinEnabled: v.optional(v.boolean()),
  })
    .index("by_roomCode", ["roomCode"])
    .index("by_status", ["status"])
    .index("by_registrationState", ["registrationState"])
    .index("by_createdAt", ["createdAt"]),

  players: defineTable({
    name: v.string(),
    nickname: v.string(),
    mainRole: v.string(),
    secondaryRole: v.string(),
    rank: v.string(),
    rankStars: v.optional(v.number()),
    status: v.string(),
    isValid: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
    // Room linkage. Optional so legacy rows (pre-rooms) still validate.
    roomId: v.optional(v.id("rooms")),
    roomCode: v.optional(v.string()),
    // Branded team this player was assigned to via Split Team. Optional
    // so existing rows (and rooms that haven't been split yet) validate.
    teamName: v.optional(v.string()),
    // Final role assigned by Split Team. After a split, this is the
    // role we display in the roster (instead of "main / secondary"
    // which mixes form input). Optional so legacy rows validate.
    assignedRole: v.optional(v.string()),
    // Optional "Mood malam ini" — display-only flavor for the
    // Player Card. Never read by split / balance / room health.
    // Empty / undefined for players who skip the field. Validated
    // client-side AND server-side against `src/lib/mood.ts` MOODS.
    mood: v.optional(v.string()),
    // ----- Team registration (Phase 7.2) -------------------------------
    // Squad a player self-registered with via "Register as Team". Distinct
    // from `teamName` (assigned later by the splitter). Optional so every
    // existing solo row stays valid with zero migration.
    registeredTeamName: v.optional(v.string()),
    // Captain flag within a registered squad. Optional; only the captain
    // row is true. Solo players leave it undefined.
    isCaptain: v.optional(v.boolean()),
    // Clerk/profile identity for logged-in member tournament participation.
    // Optional so legacy anonymous room registrations remain valid.
    clerkUserId: v.optional(v.string()),
    participationMode: v.optional(v.string()), // "solo" | "party"
    preferredTeammateProfileIds: v.optional(v.array(v.id("profiles"))),
    // Admin manual-add identity. Optional + additive so public
    // registration rows and legacy rows remain unchanged.
    profileId: v.optional(v.id("profiles")),
    memberRowId: v.optional(v.id("memberDatabaseRows")),
    mlbbId: v.optional(v.string()),
    manualEntrySource: v.optional(v.string()), // "profile" | "member_database" | "admin_manual"
    manualNote: v.optional(v.string()),
  })
    .index("by_nickname", ["nickname"])
    .index("by_status", ["status"])
    .index("by_isValid", ["isValid"])
    .index("by_roomId", ["roomId"])
    .index("by_roomCode", ["roomCode"])
    .index("by_clerkUserId", ["clerkUserId"])
    .index("by_profileId", ["profileId"])
    .index("by_roomId_clerkUserId", ["roomId", "clerkUserId"])
    .index("by_registeredTeam", ["roomCode", "registeredTeamName"]),

  roomCompetitiveSelections: defineTable({
    roomId: v.id("rooms"),
    roomCode: v.string(),
    playerId: v.id("players"),
    roleUsed: v.optional(v.string()),
    fallbackUsed: v.optional(v.boolean()),
    mainRoleSnapshot: v.optional(v.string()),
    secondaryRoleSnapshot: v.optional(v.string()),
    rankUsed: v.optional(v.string()),
    rankStars: v.number(),
    rankScore: v.optional(v.number()),
    selectionStatus: v.string(),
    selectionReason: v.string(),
    rankPositionInRole: v.optional(v.number()),
    topNPerRole: v.number(),
    generatedAt: v.number(),
    generatedByAdmin: v.string(),
    manualOverride: v.boolean(),
    overrideReason: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_roomId", ["roomId"])
    .index("by_roomCode", ["roomCode"])
    .index("by_roomId_playerId", ["roomId", "playerId"]),

  roomCompetitiveTeamGenerations: defineTable({
    roomId: v.id("rooms"),
    roomCode: v.string(),
    generationId: v.string(),
    teamCount: v.number(),
    teamSize: v.number(),
    includeFlex: v.boolean(),
    includeWaitlist: v.boolean(),
    generatedAt: v.number(),
    generatedByAdmin: v.string(),
    sourceSelectionGeneratedAt: v.optional(v.number()),
    teams: v.array(
      v.object({
        teamName: v.string(),
        teamIndex: v.number(),
        totalScore: v.number(),
        averageScore: v.number(),
        scoreGapFromAverage: v.number(),
        roleCoverage: v.array(v.string()),
        players: v.array(
          v.object({
            playerId: v.id("players"),
            name: v.string(),
            nickname: v.string(),
            mainRole: v.string(),
            rank: v.string(),
            rankStars: v.number(),
            rankScore: v.number(),
            assignedCompetitiveRole: v.string(),
            competitiveRole: v.optional(v.string()),
            fallbackUsed: v.optional(v.boolean()),
            mainRoleSnapshot: v.optional(v.string()),
            secondaryRoleSnapshot: v.optional(v.string()),
          }),
        ),
      }),
    ),
    warnings: v.array(v.string()),
    averageScore: v.number(),
    scoreGap: v.number(),
    isActive: v.boolean(),
    resetAt: v.optional(v.number()),
    resetByAdmin: v.optional(v.string()),
  })
    .index("by_roomId", ["roomId"])
    .index("by_roomCode", ["roomCode"])
    .index("by_roomId_active", ["roomId", "isActive"]),

  // Tournament Management Phase 1. These tables are additive and do not
  // replace the legacy room-scoped brackets/bracketMatches tables. Existing
  // room, player, team assignment, bracket, and match rows remain untouched
  // until an admin explicitly creates and applies a new tournament draft.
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
  })
    .index("by_roomId", ["roomId"])
    .index("by_status", ["status"])
    .index("by_updatedAt", ["updatedAt"]),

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

  // Legacy global settings table. Kept in the schema for backward compat with
  // any rows already in the DB; new code paths read settings from rooms.
  mabarSettings: defineTable({
    registrationStatus: v.string(),
    maxPlayers: v.number(),
    registrationDeadline: v.string(),
    matchTime: v.string(),
    closedMessage: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
    // Portal maintenance toggle. When admin flips this to "maintenance",
    // the public gates (`/`, `/room/:code` registration) render the
    // PortalGate maintenance screen. Bracket public view, distribution
    // map, and admin routes remain accessible. All optional + additive
    // so existing rows in prod keep validating.
    portalStatus: v.optional(v.string()), // "open" | "maintenance"
    portalMessage: v.optional(v.string()), // custom title shown to members
    portalSubtext: v.optional(v.string()), // custom subtitle / detail
    portalUpdatedAt: v.optional(v.number()),
  }),

  // ---------------------------------------------------------------------------
  // Brackets (round-1 + advancing rounds, single-elimination only for now).
  // Room-scoped. One active bracket per room.
  // ---------------------------------------------------------------------------
  brackets: defineTable({
    roomCode: v.string(),
    title: v.string(),
    mode: v.string(), // "Single Elimination" | "Friendly Match List"
    status: v.string(), // "Draft" | "Active" | "Finished"
    championTeamName: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    // Tournament engine. Optional so existing rows without a format
    // resolve through getTournamentFormat() as double-elimination.
    bracketMode: v.optional(v.string()), // "single_elimination" | "double_elimination"
    tournamentFormat: v.optional(v.string()), // "double_elimination" | "single_elimination" | "round_robin"
    creationMode: v.optional(v.string()), // "random" | "manual" | "seeded"
    // Phase 8.1 — Tournament Builder. Optional; legacy brackets omit these.
    teamCount: v.optional(v.number()), // intended team count (e.g. 10)
    slotCount: v.optional(v.number()), // nearest power of two (e.g. 16)
  })
    .index("by_roomCode", ["roomCode"])
    .index("by_status", ["status"]),

  bracketMatches: defineTable({
    bracketId: v.id("brackets"),
    roomCode: v.string(),
    round: v.number(),
    matchNumber: v.number(),
    teamAName: v.optional(v.string()),
    teamBName: v.optional(v.string()),
    teamAScore: v.optional(v.number()),
    teamBScore: v.optional(v.number()),
    winnerTeamName: v.optional(v.string()),
    loserTeamName: v.optional(v.string()),
    byeTeamName: v.optional(v.string()),
    /** Optional MVP for this match. Not enforced server-side beyond
     *  membership-in-this-match; clearable; never required. */
    mvpPlayerId: v.optional(v.id("players")),
    status: v.string(), // "Upcoming" | "Finished" | "Bye"
    nextMatchId: v.optional(v.id("bracketMatches")),
    nextSlot: v.optional(v.string()), // "A" | "B"
    createdAt: v.number(),
    updatedAt: v.number(),
    // Phase 8 — double elimination. Optional: single-elim matches leave
    // these undefined and behave exactly as before.
    bracketSection: v.optional(v.string()), // "winner" | "loser" | "grand_final"
    loserNextMatchId: v.optional(v.id("bracketMatches")),
    loserNextSlot: v.optional(v.string()), // "A" | "B"
    // Phase 8.1 — Tournament Builder. R1 seats marked BYE (auto-advance the
    // opposing team at start). Optional; legacy/non-builder matches omit them.
    slotABye: v.optional(v.boolean()),
    slotBBye: v.optional(v.boolean()),
    // Optional per-match scheduled time label (admin-set, free text e.g.
    // "21:00" / "21.30 WIB"). Shown on the bracket board so players can
    // estimate when they play. Additive; legacy matches omit it.
    matchTime: v.optional(v.string()),
  })
    .index("by_bracketId", ["bracketId"])
    .index("by_roomCode", ["roomCode"]),

  // ---------------------------------------------------------------------------
  // Audit logs (lightweight admin accountability, NOT auth).
  //
  // Each record describes one meaningful admin action, scoped to a room.
  // Payload is intentionally small — short string fields only, no nested
  // objects — so the table stays cheap to query for the per-room "Riwayat
  // Admin" panel. Additive table; old rooms work without it.
  // ---------------------------------------------------------------------------
  auditLogs: defineTable({
    roomId: v.id("rooms"),
    action: v.string(),
    actorLabel: v.string(),
    targetType: v.optional(v.string()),
    targetId: v.optional(v.string()),
    targetLabel: v.optional(v.string()),
    before: v.optional(v.string()),
    after: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_roomId_createdAt", ["roomId", "createdAt"]),

  // ---------------------------------------------------------------------------
  // Distribution snapshots — the single source of truth for the public
  // Member Distribution map. Admins publish a snapshot; exactly one is
  // "active" at a time and that's what the public dashboard renders.
  // `data` holds the pre-aggregated + geocoded payload as a JSON string
  // ({ cities, provinces }) so the public page never re-parses or geocodes.
  // Additive table — does not affect any existing feature.
  // ---------------------------------------------------------------------------
  distributionSnapshots: defineTable({
    name: v.string(),
    status: v.string(), // "draft" | "active" | "archived"
    uploadedBy: v.string(),
    uploadedAt: v.number(),
    totalMembers: v.number(),
    totalCities: v.number(),
    totalProvinces: v.number(),
    coverage: v.number(), // province-resolution coverage %
    data: v.string(), // JSON: { cities: CityData[], provinces: ProvinceData[] }
    // Raw members array as JSON. Optional + additive: snapshots
    // published before the long-term refactor stored only the
    // pre-aggregated `data` blob — those continue to render via the
    // legacy fallback path. New uploads write both, so when the
    // alias / parser logic improves, the dashboard re-aggregates
    // live from raw members on every load (no re-upload needed).
    members: v.optional(v.string()),
    // Additive lifecycle metadata. Legacy snapshots remain valid and are
    // sanitized by the public projection without an in-place migration.
    generatedAt: v.optional(v.number()),
    publishedAt: v.optional(v.number()),
    sourceMemberCount: v.optional(v.number()),
    sourceUpdatedAt: v.optional(v.number()),
    unknownLocationCount: v.optional(v.number()),
    sourceDiagnostics: v.optional(v.string()),
    // Canonical census metrics. All optional + additive so legacy snapshots
    // (and snapshots generated before the census resolver shipped) keep
    // validating and remain readable. New snapshots always populate them.
    sourceVersion: v.optional(v.string()),
    sourceFingerprint: v.optional(v.string()),
    generatedBy: v.optional(v.string()),
    signedUserCount: v.optional(v.number()),
    profileCount: v.optional(v.number()),
    verifiedMemberCount: v.optional(v.number()),
    mappableMemberCount: v.optional(v.number()),
    missingLocationCount: v.optional(v.number()),
    unresolvedLocationCount: v.optional(v.number()),
    coordinateFailureCount: v.optional(v.number()),
    rawOnlyLocationCount: v.optional(v.number()),
    profileLocationCount: v.optional(v.number()),
    importedFallbackCount: v.optional(v.number()),
    conflictCount: v.optional(v.number()),
    excludedPendingCount: v.optional(v.number()),
    excludedNeedsReviewCount: v.optional(v.number()),
    excludedRejectedCount: v.optional(v.number()),
    excludedBannedCount: v.optional(v.number()),
    excludedBlockedCount: v.optional(v.number()),
    excludedUnclassifiedCount: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_status", ["status"]),

  // Player "Hall of Fame" badges. Keyed by normalized nickname (trim +
  // lowercase) so a badge follows a player across rooms/seasons. Admin-managed
  // via /admin/badges; merged with the code-curated seed at render time.
  playerBadges: defineTable({
    nicknameNorm: v.string(),
    displayName: v.optional(v.string()),
    label: v.string(),
    tier: v.string(), // "legendary" | "champion" | "mvp"
    season: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_nickname", ["nicknameNorm"]),

  // Global team-catalog settings (singleton). Additive: records which
  // branded team CODES are disabled (hidden from the registration picker).
  teamCatalogSettings: defineTable({
    disabledCodes: v.array(v.string()),
    updatedAt: v.number(),
  }),

  // Persistent runtime catalog. Source identity fields are synced from the
  // code manifest; `active` is operational state and is never reset by sync.
  teamCatalog: defineTable({
    key: v.string(),
    sourceIndex: v.number(),
    name: v.string(),
    code: v.string(),
    accent: v.string(),
    logoFile: v.string(),
    logoSrc: v.string(),
    active: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_code", ["code"])
    .index("by_active", ["active"]),

  // Admin sessions — opaque session tokens issued after username/password
  // verification. Every admin mutation ends with
  // `requireAdmin(ctx, args.adminToken)` which validates the row + expiry.
  // The one-time bootstrap PIN is never stored in this table.
  adminSessions: defineTable({
    token: v.string(),
    expiresAt: v.number(),
    createdAt: v.number(),
    lastUsedAt: v.optional(v.number()),
    label: v.optional(v.string()),
    adminId: v.optional(v.id("admins")),
  }).index("by_token", ["token"]),

  // Admin accounts — username + self-chosen password (PBKDF2-SHA256 hash).
  admins: defineTable({
    username: v.string(),
    passwordHash: v.string(),
    salt: v.string(),
    iterations: v.number(),
    label: v.string(),
    createdAt: v.number(),
    lastLoginAt: v.optional(v.number()),
  }).index("by_username", ["username"]),

  // RBAC — per-admin access control. Each enrolled admin gets one row
  // tying the Admin account to a role, status, and capability set.
  // The superadmin role bypasses all capability checks.
  adminAccess: defineTable({
    clerkUserId: v.string(),
    adminId: v.id("admins"),
    role: v.string(), // "superadmin" | "admin"
    status: v.string(), // "pending" | "active" | "disabled"
    permissions: v.array(v.string()), // capability IDs e.g. ["tournament_management"]
    createdAt: v.number(),
    updatedAt: v.number(),
    createdBy: v.optional(v.string()),
    approvedBy: v.optional(v.string()),
    approvedAt: v.optional(v.number()),
    disabledAt: v.optional(v.number()),
  })
    .index("by_clerkUserId", ["clerkUserId"])
    .index("by_adminId", ["adminId"])
    .index("by_status", ["status"]),

  // Superadmin-issued, one-time Admin registration codes. Raw codes never
  // enter this table; only the normalized SHA-256 hash is persisted.
  adminInvites: defineTable({
    codeHash: v.string(),
    status: v.string(), // "active" | "used" | "revoked" | "expired"
    permissions: v.array(v.string()),
    createdByAdminId: v.id("admins"),
    createdAt: v.number(),
    expiresAt: v.number(),
    usedAt: v.optional(v.number()),
    usedByAdminId: v.optional(v.id("admins")),
    revokedAt: v.optional(v.number()),
    revokedByAdminId: v.optional(v.id("admins")),
  })
    .index("by_codeHash", ["codeHash"])
    .index("by_status", ["status"])
    .index("by_createdByAdminId", ["createdByAdminId"]),

  // Account-management audit events. Metadata is deliberately optional and
  // must never contain passwords, hashes, raw invite codes, or secrets.
  adminAuditLogs: defineTable({
    action: v.string(),
    actorAdminId: v.id("admins"),
    targetAdminId: v.optional(v.id("admins")),
    inviteId: v.optional(v.id("adminInvites")),
    metadata: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_actorAdminId", ["actorAdminId"]),

  // ---------------------------------------------------------------------------
  // Login attempt log — backs the username/password rate limiter.
  // Convex actions don't expose request IPs, so this is a global rolling
  // bucket. Constants live in `convex/pin_rate_limit.ts`. Old rows can be
  // pruned by hand or by a future cron; the helper only looks at attempts
  // within the configured window so unbounded growth is bounded by usage.
  // ---------------------------------------------------------------------------
  pinAttempts: defineTable({
    success: v.boolean(),
    attemptedAt: v.number(),
    // Optional scope key (normalized username) so the limiter is
    // per-account, not global — one attacker can't lock out everyone.
    key: v.optional(v.string()),
  }).index("by_attemptedAt", ["attemptedAt"]),

  // Hermes Ops control plane. Runtime rows are updated in place by the
  // server-owned heartbeat contract; no row is created per heartbeat.
  hermesAgents: defineTable({
    agentId: v.string(),
    name: v.string(),
    environment: v.optional(v.string()),
    version: v.optional(v.string()),
    capabilities: v.optional(v.array(v.string())),
    lastHeartbeatAt: v.optional(v.number()),
    whatsappConnected: v.optional(v.boolean()),
    queueDepth: v.optional(v.number()),
    lastActivityAt: v.optional(v.number()),
    lastActivityType: v.optional(v.string()),
    runtimeStartedAt: v.optional(v.number()),
    opsHealth: v.optional(
      v.object({
        mainGroupReachable: v.optional(v.boolean()),
        mainGroupAdmin: v.optional(v.boolean()),
        guardianGroupReachable: v.optional(v.boolean()),
        convexReachable: v.optional(v.boolean()),
        connectedWhatsAppAccount: v.optional(v.string()),
        whatsappIdentityMatch: v.optional(v.boolean()),
        welcomeGuard: v.optional(v.object({
          status: v.union(v.literal("Active"), v.literal("Disabled"), v.literal("Error")),
          listenerRegistered: v.boolean(),
          groupId: v.optional(v.string()),
          pendingParticipants: v.optional(v.number()),
          lastEventAt: v.optional(v.number()),
          lastWelcomeSentAt: v.optional(v.number()),
          lastError: v.optional(v.string()),
        })),
        communitySummary: v.optional(v.object({
          registered: v.boolean(),
          enabled: v.boolean(),
          status: v.union(v.literal("Active"), v.literal("Disabled"), v.literal("Error")),
          schedule: v.optional(v.string()),
          timezone: v.optional(v.string()),
          sourceGroupId: v.optional(v.string()),
          deliveryTarget: v.optional(v.string()),
          lastScheduledRunAt: v.optional(v.number()),
          lastGeneratedAt: v.optional(v.number()),
          lastDeliveredAt: v.optional(v.number()),
          lastDeliveryError: v.optional(v.string()),
          nextRunAt: v.optional(v.number()),
          error: v.optional(v.string()),
        })),
        cleanup: v.optional(v.any()),
        healthObservedAt: v.optional(v.number()),
        lastCommunitySummaryAt: v.optional(v.number()),
        lastOnboardingCronAt: v.optional(v.number()),
        lastOpsDigestAt: v.optional(v.number()),
        lastDailyOpsAt: v.optional(v.number()),
        lastJoinRequestAt: v.optional(v.number()),
        lastWebsiteSyncAt: v.optional(v.number()),
        lastWebsiteCheckAt: v.optional(v.number()),
        lastMemberReminderAt: v.optional(v.number()),
        lastMemberReminderPeriod: v.optional(v.string()),
        pendingHumanHandoff: v.optional(v.number()),
        lastInboundDmAt: v.optional(v.number()),
        lastRoutedDmAt: v.optional(v.number()),
        lastClassifiedDmAt: v.optional(v.number()),
        lastTelemetryWriteAt: v.optional(v.number()),
        lastBotResponseAt: v.optional(v.number()),
        lastHumanHandledDmAt: v.optional(v.number()),
        lastHumanHandoffAt: v.optional(v.number()),
        replyEnabled: v.optional(v.boolean()),
        aiFallbackEnabled: v.optional(v.boolean()),
        invitationAutomationEnabled: v.optional(v.boolean()),
        autoJoinApprovalEnabled: v.optional(v.boolean()),
        reconciliationWriteEnabled: v.optional(v.boolean()),
        batchLimit: v.optional(v.number()),
        classificationCacheHits: v.optional(v.number()),
        learnedPatternMatches: v.optional(v.number()),
        memberReminderSentCount: v.optional(v.number()),
        memberReminderSequence: v.optional(v.any()),
        membershipHygiene: v.optional(v.any()),
        runtimeVersion: v.optional(v.string()),
        reconciliation: v.optional(v.object({
          lastScanAt: v.optional(v.number()),
          dryRun: v.optional(v.boolean()),
          websitePending: v.optional(v.number()),
          whatsappPendingRequests: v.optional(v.number()),
          readyForOnboarding: v.optional(v.number()),
          waitingForMember: v.optional(v.number()),
          waitingEligibility: v.optional(v.number()),
          safeJoinMatch: v.optional(v.number()),
          alreadyJoinedWebStale: v.optional(v.number()),
          alreadyJoinedWebSyncRequired: v.optional(v.number()),
          unknownJoinRequest: v.optional(v.number()),
          phoneMismatch: v.optional(v.number()),
          duplicateBlock: v.optional(v.number()),
          invalidAccount: v.optional(v.number()),
          manualReview: v.optional(v.number()),
          evaluated: v.optional(v.number()),
          wouldUpdate: v.optional(v.number()),
          updated: v.optional(v.number()),
          held: v.optional(v.number()),
          errors: v.optional(v.number()),
          eligibleBacklog: v.optional(v.number()),
          processedThisRun: v.optional(v.number()),
          remaining: v.optional(v.number()),
          ordinaryParticipantsChecked: v.optional(v.number()),
          websiteMatched: v.optional(v.number()),
          unauthorizedOrdinaryParticipants: v.optional(v.number()),
          wouldRemove: v.optional(v.number()),
          removed: v.optional(v.number()),
          privilegedExcluded: v.optional(v.number()),
          ambiguousHeld: v.optional(v.number()),
          ambiguousTag: v.optional(v.number()),
          cleanupManualReview: v.optional(v.number()),
          noWebIdentity: v.optional(v.number()),
          phoneMismatchTagMatch: v.optional(v.number()),
          tagUpdateRequired: v.optional(v.number()),
        })),
        dmPipelineStatus: v.optional(v.union(
          v.literal("Healthy"),
          v.literal("Idle"),
          v.literal("Degraded"),
          v.literal("Error"),
        )),
        whatsappBridge: v.optional(v.any()),
      }),
    ),
    tournamentOps: v.optional(
      v.object({
        enabled: v.boolean(),
        todayScheduled: v.number(),
        todayCompleted: v.number(),
        upcoming: v.number(),
        needsAttention: v.number(),
        nextReminderAt: v.optional(v.union(v.number(), v.null())),
        nextReminderLabel: v.optional(v.union(v.string(), v.null())),
        updatedAt: v.number(),
      }),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_agentId", ["agentId"])
    .index("by_agentId_updatedAt", ["agentId", "updatedAt"]),

  hermesFeatureFlags: defineTable({
    agentId: v.string(),
    featureKey: v.string(),
    enabled: v.boolean(),
    updatedAt: v.number(),
    updatedByAdminId: v.optional(v.id("admins")),
  })
    .index("by_agentId", ["agentId"])
    .index("by_agentId_featureKey", ["agentId", "featureKey"]),

  hermesEventLog: defineTable({
    agentId: v.string(),
    eventType: v.string(),
    category: v.string(),
    status: v.string(),
    // Optional idempotency key for automation events. Existing Hermes
    // activity rows remain valid; onboarding uses this to survive retries.
    dedupeKey: v.optional(v.string()),
    targetType: v.optional(v.string()),
    targetReference: v.optional(v.string()),
    message: v.optional(v.string()),
    metadata: v.optional(v.string()),
    createdAt: v.number(),
    processedAt: v.optional(v.number()),
    errorCode: v.optional(v.string()),
    errorSummary: v.optional(v.string()),
  })
    .index("by_agentId_createdAt", ["agentId", "createdAt"])
    .index("by_agentId_dedupeKey", ["agentId", "dedupeKey"]),

  hermesOutboundEvents: defineTable({
    agentId: v.string(),
    eventType: v.string(),
    category: v.string(),
    dedupeKey: v.string(),
    target: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("delivered"),
      v.literal("retry"),
      v.literal("failed"),
      v.literal("suppressed"),
    ),
    payload: v.object({
      displayName: v.string(),
      deepLink: v.string(),
      message: v.optional(v.string()),
      matchId: v.optional(v.string()),
      scheduleFingerprint: v.optional(v.string()),
      matchIds: v.optional(v.array(v.string())),
      scheduleFingerprints: v.optional(v.array(v.string())),
    }),
    payloadVersion: v.number(),
    createdAt: v.number(),
    availableAt: v.number(),
    leasedAt: v.number(),
    leaseExpiresAt: v.number(),
    leaseToken: v.string(),
    deliveredAt: v.optional(v.number()),
    attemptCount: v.number(),
    lastAttemptAt: v.optional(v.number()),
    lastErrorCode: v.optional(v.string()),
    lastErrorSummary: v.optional(v.string()),
  })
    .index("by_agentId_dedupeKey", ["agentId", "dedupeKey"])
    .index("by_agentId_status_availableAt", ["agentId", "status", "availableAt"])
    .index("by_agentId_status_leaseExpiresAt", ["agentId", "status", "leaseExpiresAt"]),

  // One row per handled DM interaction. Store only a normalized question
  // pattern and a one-way contact key; raw WhatsApp history stays out.
  hermesChatInteractions: defineTable({
    agentId: v.string(),
    interactionId: v.string(),
    contactKey: v.string(),
    memberId: v.optional(v.string()),
    phoneMasked: v.optional(v.string()),
    intent: v.string(),
    confidence: v.number(),
    normalizedPattern: v.string(),
    responseStrategy: v.string(),
    resolved: v.optional(v.boolean()),
    repeatedQuestion: v.boolean(),
    humanHandoff: v.boolean(),
    confusedFollowup: v.boolean(),
    handledBy: v.optional(v.union(
      v.literal("BOT"),
      v.literal("HUMAN"),
      v.literal("HANDOFF"),
    )),
    botReplySuppressed: v.optional(v.boolean()),
    humanHandledAt: v.optional(v.number()),
    botResponseAt: v.optional(v.number()),
    aiFallbackUsed: v.optional(v.boolean()),
    learnedPatternMatch: v.optional(v.boolean()),
    createdAt: v.number(),
    resolvedAt: v.optional(v.number()),
    outcomeSource: v.optional(v.string()),
  })
    .index("by_agentId_interactionId", ["agentId", "interactionId"])
    .index("by_agentId_contactKey_createdAt", ["agentId", "contactKey", "createdAt"])
    .index("by_agentId_createdAt", ["agentId", "createdAt"]),

  // Admin-approved language patterns. State is data, never executable code.
  hermesLearningPatterns: defineTable({
    agentId: v.string(),
    patternKey: v.string(),
    normalizedPattern: v.string(),
    suggestedIntent: v.string(),
    occurrenceCount: v.number(),
    representativeExamples: v.array(v.string()),
    confidence: v.number(),
    state: v.union(
      v.literal("OBSERVED"),
      v.literal("CANDIDATE"),
      v.literal("APPROVED"),
      v.literal("REJECTED"),
      v.literal("ACTIVE"),
    ),
    firstSeenAt: v.number(),
    lastSeenAt: v.number(),
    approvedAt: v.optional(v.number()),
    rejectedAt: v.optional(v.number()),
    updatedAt: v.number(),
    updatedByAdminId: v.optional(v.id("admins")),
  })
    .index("by_agentId_patternKey", ["agentId", "patternKey"])
    .index("by_agentId_state_updatedAt", ["agentId", "state", "updatedAt"]),

  // ---------------------------------------------------------------------------
  // Phase 2 — Player Profile System (staging branch only — staging Convex
  // doesn't share data with prod). Each Clerk user owns exactly one
  // profile. Identity is the Clerk userId (string). Schema is additive +
  // backward-compatible: prod tournament-S2 flow doesn't query profiles
  // so existing data is untouched.
  // ---------------------------------------------------------------------------
  profiles: defineTable({
    // Foreign key to Clerk's user.id (e.g. "user_2abc...")
    clerkUserId: v.string(),
    // Community identity fields collected during member verification.
    displayName: v.optional(v.string()),
    plpUsername: v.optional(v.string()),
    discordUsername: v.optional(v.string()),
    // WhatsApp number used for joining the PLP group
    whatsappName: v.string(),
    // Mobile Legends in-game nickname — stored LOWERCASED; used as the
    // unique match/dedup key (by_ingameNickname index).
    ingameNickname: v.string(),
    // Original-casing version of the nickname for DISPLAY (e.g.
    // "DaddyMissWar"). Additive/optional: rows created before this field
    // fall back to `ingameNickname` (lowercased) until re-saved.
    ingameNicknameDisplay: v.optional(v.string()),
    // ML ID (numeric, e.g. "12345678") — string for leading zeros + length
    mobileLegendId: v.string(),
    mlbbServer: v.optional(v.string()),
    // Canonical MLBB identity fields. Keep the legacy aliases above for old
    // rows and clients while new onboarding writes these separately.
    mlbbId: v.optional(v.string()),
    mlbbServerId: v.optional(v.string()),
    // Role enum — "EXP" | "Mid" | "Jungle" | "Gold" | "Roam"
    mainRole: v.string(),
    // Optional secondary role; same enum
    secondaryRole: v.optional(v.string()),
    // Rank enum — Warrior / Elite / Master / Grandmaster / Epic /
    // Legend / Mythic / Honor / Glory / Immortal (subset of MLBB ladder)
    currentRank: v.string(),
    // Optional Mythic-level star count. Legacy/below-Mythic profiles omit this.
    currentRankStars: v.optional(v.number()),
    usualPlayTime: v.optional(v.string()),
    // Domisili for safe aggregate map exports. No exact address/coords.
    province: v.optional(v.string()),
    provinceNormalized: v.optional(v.string()),
    cityOrRegency: v.optional(v.string()),
    cityOrRegencyNormalized: v.optional(v.string()),
    district: v.optional(v.string()),
    districtNormalized: v.optional(v.string()),
    // Community guardrail answers.
    alreadyJoinedCommunityGroup: v.optional(v.string()), // "yes" | "no"
    referralName: v.optional(v.string()),
    reasonToJoin: v.optional(v.string()),
    cultureConsent: v.optional(v.boolean()),
    communityRulesAcceptedAt: v.optional(v.number()),
    notificationConsentAt: v.optional(v.number()),
    // New applications self-attest community eligibility. Optional for legacy
    // profiles so existing members remain readable and valid.
    maritalStatus: v.optional(
      v.union(
        v.literal("married"),
        v.literal("divorced"),
        v.literal("widowed"),
        v.literal("never_married"),
      ),
    ),
    eligibilityAttestedAt: v.optional(v.number()),
    hasChildren: v.optional(v.boolean()),
    discoverySource: v.optional(v.string()),
    // Canonical registration/member approval gate.
    memberStatus: v.optional(
      v.union(
        v.literal("pending_review"),
        v.literal("verified_member"),
        v.literal("needs_review"),
        v.literal("rejected"),
        v.literal("banned"),
      ),
    ),
    // Internal queue/proof state. It never replaces the public memberStatus:
    // profiles wait here until Hermes can provide current group evidence.
    whatsappReconciliationState: v.optional(
      v.union(
        v.literal("WAITING_WHATSAPP_RECONCILIATION"),
        v.literal("VERIFIED"),
        v.literal("ABSENT"),
      ),
    ),
    whatsappReconciliationRequestedAt: v.optional(v.number()),
    whatsappReconciliationLastCheckedAt: v.optional(v.number()),
    whatsappReconciliationReason: v.optional(v.string()),
    whatsappMembershipProofAt: v.optional(v.number()),
    whatsappMembershipProofSource: v.optional(v.literal("hermes_group_presence")),
    needsReviewReason: v.optional(v.string()),
    rejectedReason: v.optional(v.string()),
    bannedReason: v.optional(v.string()),
    submittedAt: v.optional(v.number()),
    approvedAt: v.optional(v.number()),
    approvedBy: v.optional(v.string()),
    // Historical approval marker retained in existing production profiles.
    approvalSourceType: v.optional(v.literal("MANUAL_ADMIN_APPROVAL")),
    rejectedAt: v.optional(v.number()),
    bannedAt: v.optional(v.number()),
    // "active" | "paused" — paused = opt out of tournament invites
    participationStatus: v.string(),
    // Phase 5 — opt in to push notification triggers
    allowNotifications: v.boolean(),
    moderationStatus: v.optional(
      v.union(v.literal("normal"), v.literal("security_review"), v.literal("blocked")),
    ),
    securityFlagCount: v.optional(v.number()),
    lastSecurityFlagAt: v.optional(v.number()),
    // Phase 4 — Google Calendar OAuth granted
    calendarConnected: v.boolean(),
    // "solo" | "team" — solo = admin assigns team; team = user creates/joins
    registrationMode: v.string(),
    // Optional avatar URL (Clerk gives us the OAuth provider's avatar by
    // default; user can override via Convex storage upload)
    avatar: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_clerkUserId", ["clerkUserId"])
    .index("by_ingameNickname", ["ingameNickname"])
    .index("by_memberStatus", ["memberStatus"])
    .index("by_memberStatus_updatedAt", ["memberStatus", "updatedAt"])
    .index("by_updatedAt", ["updatedAt"])
    .index("by_moderationStatus", ["moderationStatus"]),

  profileVerificationAuditLogs: defineTable({
    profileId: v.id("profiles"),
    action: v.string(),
    actorLabel: v.optional(v.string()),
    beforeStatus: v.optional(v.string()),
    afterStatus: v.optional(v.string()),
    reason: v.optional(v.string()),
    approvalSourceType: v.optional(
      v.union(
        v.literal("community_invite_join_claim"),
        v.literal("MANUAL_ADMIN_APPROVAL"),
      ),
    ),
    approvalSourceId: v.optional(v.string()),
    campaignRecipientId: v.optional(v.id("notificationCampaignRecipients")),
    idempotencyKey: v.optional(v.string()),
    onboardingNotificationId: v.optional(v.id("userNotifications")),
    onboardingNotificationCreated: v.optional(v.boolean()),
    createdAt: v.number(),
  })
    .index("by_profileId_createdAt", ["profileId", "createdAt"])
    .index("by_approvalSource", ["approvalSourceType", "approvalSourceId"])
    .index("by_createdAt", ["createdAt"]),

  profileUpdateRequests: defineTable({
    profileId: v.id("profiles"),
    requestedByProfileId: v.optional(v.id("profiles")),
    currentSnapshot: v.any(),
    proposedChanges: v.any(),
    changedFields: v.array(v.string()),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected")),
    submittedAt: v.number(),
    reviewedAt: v.optional(v.number()),
    reviewedBy: v.optional(v.string()),
    rejectionReason: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_profileId_status", ["profileId", "status"]),

  // Public-safe community reviews for the landing page.
  // Stores only user-approved display fields and Clerk user id. No email,
  // phone, MLBB id, or profile-private data is copied into this table.
  publicReviews: defineTable({
    clerkUserId: v.string(),
    displayName: v.string(),
    publicTag: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
    roleLabel: v.string(),
    reviewText: v.string(),
    consentPublic: v.boolean(),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected"),
      v.literal("security_flagged"),
      v.literal("blocked"),
    ),
    isVisible: v.optional(v.boolean()),
    active: v.optional(v.boolean()),
    securityFlagged: v.optional(v.boolean()),
    securityReason: v.optional(v.string()),
    moderatedAt: v.optional(v.number()),
    moderatedBy: v.optional(v.string()),
    rejectedReason: v.optional(v.string()),
    blockedReason: v.optional(v.string()),
    approvedAt: v.optional(v.number()),
    rejectedAt: v.optional(v.number()),
    blockedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_status_updatedAt", ["status", "updatedAt"])
    .index("by_clerkUserId", ["clerkUserId"]),

  // Admin-managed image slots for the public landing page. Public queries
  // expose only active slot metadata + resolved image URLs.
  landingImageAssets: defineTable({
    slotKey: v.string(),
    // Dynamic Upcoming Event slides reuse this table. Optional fields keep
    // legacy fixed-slot rows deploy-safe until the one-time migration runs.
    sectionKey: v.optional(v.string()),
    slideKey: v.optional(v.string()),
    sortOrder: v.optional(v.number()),
    label: v.string(),
    section: v.optional(v.string()),
    description: v.optional(v.string()),
    recommendedRatio: v.optional(v.string()),
    helperText: v.optional(v.string()),
    isRequired: v.optional(v.boolean()),
    altText: v.string(),
    caption: v.optional(v.string()),
    storageId: v.optional(v.id("_storage")),
    originalStorageId: v.optional(v.id("_storage")),
    webStorageId: v.optional(v.id("_storage")),
    thumbnailStorageId: v.optional(v.id("_storage")),
    images: v.optional(
      v.array(
        v.object({
          storageId: v.id("_storage"),
          originalStorageId: v.optional(v.id("_storage")),
          webStorageId: v.optional(v.id("_storage")),
          thumbnailStorageId: v.optional(v.id("_storage")),
          alt: v.optional(v.string()),
          caption: v.optional(v.string()),
          sortOrder: v.number(),
          isActive: v.boolean(),
          createdAt: v.number(),
          updatedAt: v.number(),
        }),
      ),
    ),
    isActive: v.boolean(),
    updatedBy: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_slotKey", ["slotKey"])
    .index("by_sectionKey", ["sectionKey"])
    .index("by_isActive", ["isActive"]),

  // Completion markers prevent a deliberately deleted legacy Upcoming Event
  // slide from being recreated by the one-time initializer.
  landingAssetMigrations: defineTable({
    migrationKey: v.string(),
    completedAt: v.number(),
    completedBy: v.optional(v.string()),
  }).index("by_migrationKey", ["migrationKey"]),

  storageAuditHistory: defineTable({
    previousStorageId: v.optional(v.id("_storage")),
    newStorageId: v.id("_storage"),
    replacedBy: v.string(),
    replacedAt: v.number(),
    originalSize: v.optional(v.number()),
    optimizedSize: v.optional(v.number()),
    contentType: v.optional(v.string()),
    documentId: v.string(),
    table: v.string(),
    field: v.string(),
    slotKey: v.optional(v.string()),
  }),

  analyticsEvents: defineTable({
    eventType: v.union(v.literal("landing_view"), v.literal("app_open"), v.literal("sign_in_seen")),
    path: v.string(),
    referrer: v.optional(v.string()),
    anonymousSessionId: v.optional(v.string()),
    clerkUserId: v.optional(v.string()),
    eventId: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_eventType", ["eventType"])
    .index("by_eventType_createdAt", ["eventType", "createdAt"])
    .index("by_createdAt", ["createdAt"])
    .index("by_eventId", ["eventId"]),

  // Singleton counter maintained atomically by analytics.recordEvent.
  // `backfilledAt` is absent until historical analyticsEvents were counted,
  // preventing incomplete totals from being presented as authoritative.
  analyticsCounters: defineTable({
    key: v.string(),
    landingViews: v.number(),
    appOpens: v.number(),
    signIns: v.number(),
    backfilledAt: v.optional(v.number()),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  // One row per signed-in Clerk user seen by the app. This is intentionally
  // separate from `profiles`: profiles are only created after onboarding,
  // while signedUsers captures first login/open idempotently.
  signedUsers: defineTable({
    clerkUserId: v.string(),
    displayName: v.optional(v.string()),
    username: v.optional(v.string()),
    email: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    profileId: v.optional(v.id("profiles")),
    profileStatus: v.optional(v.string()),
    reviewConsent: v.optional(v.boolean()),
    reviewStatus: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    lastSeenAt: v.number(),
    appLastOpenedAt: v.number(),
  })
    .index("by_clerkUserId", ["clerkUserId"])
    .index("by_createdAt", ["createdAt"])
    .index("by_lastSeenAt", ["lastSeenAt"]),

  // ---------------------------------------------------------------------------
  // Phase 2 supporting — Community Settings (singleton row).
  // Hero banner, intro copy, sosmed links, admin contact number, and
  // Season 1 champion photo. Admin edits via /admin → Community
  // Settings panel.
  // ---------------------------------------------------------------------------
  communitySettings: defineTable({
    // Hero banner shown on the Home tab — admin uploads via Convex
    // storage, frontend resolves storageId → public URL.
    heroImageStorageId: v.optional(v.id("_storage")),
    heroImageOriginalStorageId: v.optional(v.id("_storage")),
    heroImageWebStorageId: v.optional(v.id("_storage")),
    heroImageThumbnailStorageId: v.optional(v.id("_storage")),
    // Short intro paragraph about Pak Login Pak.
    introText: v.optional(v.string()),
    // List of sosmed accounts. Frontend renders one card per entry.
    sosmedLinks: v.optional(
      v.array(
        v.object({
          platform: v.string(), // "discord" | "instagram" | "threads" | "youtube" | "tiktok"
          username: v.string(), // e.g. "pakloginpak"
          url: v.string(), // full URL
        }),
      ),
    ),
    // WhatsApp number (with +62 prefix) for the "Lapor Admin" button
    // on the Home tab. Stored as string to keep leading digits.
    adminWhatsappNumber: v.optional(v.string()),
    // Season 1 champion showcase — photo + caption. Set by admin
    // after each tournament finalizes.
    championPhotoStorageId: v.optional(v.id("_storage")),
    championPhotoOriginalStorageId: v.optional(v.id("_storage")),
    championPhotoWebStorageId: v.optional(v.id("_storage")),
    championPhotoThumbnailStorageId: v.optional(v.id("_storage")),
    championTeamName: v.optional(v.string()),
    championCaption: v.optional(v.string()),
    // Homepage slider directly below the Home hero banner.
    upcomingEvents: v.optional(
      v.array(
        v.object({
          id: v.string(),
          title: v.string(),
          subtitle: v.optional(v.string()),
          imageStorageId: v.optional(v.id("_storage")),
          imageOriginalStorageId: v.optional(v.id("_storage")),
          imageWebStorageId: v.optional(v.id("_storage")),
          imageThumbnailStorageId: v.optional(v.id("_storage")),
          mobileImageStorageId: v.optional(v.id("_storage")),
          mobileImageOriginalStorageId: v.optional(v.id("_storage")),
          mobileImageWebStorageId: v.optional(v.id("_storage")),
          mobileImageThumbnailStorageId: v.optional(v.id("_storage")),
          badge: v.optional(v.string()),
          ctaLabel: v.optional(v.string()),
          ctaHref: v.optional(v.string()),
          isActive: v.boolean(),
          sortOrder: v.number(),
          startsAt: v.optional(v.number()),
          endsAt: v.optional(v.number()),
          createdAt: v.number(),
          updatedAt: v.number(),
        }),
      ),
    ),
    // Homepage champion carousel. Legacy single champion fields above
    // remain as a fallback when this collection is empty.
    championShowcases: v.optional(
      v.array(
        v.object({
          id: v.string(),
          seasonLabel: v.string(),
          title: v.string(),
          subtitle: v.optional(v.string()),
          championTeamName: v.string(),
          imageStorageId: v.optional(v.id("_storage")),
          imageOriginalStorageId: v.optional(v.id("_storage")),
          imageWebStorageId: v.optional(v.id("_storage")),
          imageThumbnailStorageId: v.optional(v.id("_storage")),
          mobileImageStorageId: v.optional(v.id("_storage")),
          mobileImageOriginalStorageId: v.optional(v.id("_storage")),
          mobileImageWebStorageId: v.optional(v.id("_storage")),
          mobileImageThumbnailStorageId: v.optional(v.id("_storage")),
          ctaLabel: v.optional(v.string()),
          ctaHref: v.optional(v.string()),
          isActive: v.boolean(),
          sortOrder: v.number(),
          createdAt: v.number(),
          updatedAt: v.number(),
        }),
      ),
    ),
    updatedAt: v.optional(v.number()),
  }),

  // ---------------------------------------------------------------------------
  // Phase 3 — Tournament RSVP / Availability.
  // Members signal availability per room ("yes" / "no" / "maybe") so
  // admin can plan team counts before opening registration. One row
  // per (clerkUserId, roomId); upsert-on-set.
  // ---------------------------------------------------------------------------
  tournamentResponses: defineTable({
    clerkUserId: v.string(),
    roomId: v.id("rooms"),
    response: v.union(v.literal("yes"), v.literal("no"), v.literal("maybe")),
    note: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_clerkUserId_roomId", ["clerkUserId", "roomId"])
    .index("by_roomId", ["roomId"])
    .index("by_updatedAt", ["updatedAt"]),

  // ---------------------------------------------------------------------------
  // Phase 5 — Native Web Push subscriptions.
  // One row per (clerkUserId, endpoint). Endpoint is the browser push
  // service URL which uniquely identifies a device's subscription.
  // Upserted on opt-in and deactivated on opt-out or a 410 response
  // (subscription expired/revoked). Historical rows are not deleted.
  // ---------------------------------------------------------------------------
  pushSubscriptions: defineTable({
    clerkUserId: v.string(),
    endpoint: v.string(),
    p256dh: v.string(), // base64url-encoded ECDH public key
    auth: v.string(), // base64url-encoded auth secret
    deviceLabel: v.optional(v.string()), // e.g. "iPhone 15 Safari"
    userAgent: v.optional(v.string()),
    platform: v.optional(v.string()),
    environment: v.optional(v.string()),
    expirationTime: v.optional(v.number()),
    previousClerkUserId: v.optional(v.string()),
    isActive: v.optional(v.boolean()),
    subscribedAt: v.number(),
    lastSeenAt: v.number(),
    createdAt: v.optional(v.number()),
    updatedAt: v.optional(v.number()),
    lastSuccessAt: v.optional(v.number()),
    lastSuccessfulPushAt: v.optional(v.number()),
    lastFailureAt: v.optional(v.number()),
    failureReason: v.optional(v.string()),
    lastFailureCode: v.optional(v.string()),
    consecutiveFailureCount: v.optional(v.number()),
    inactiveReason: v.optional(v.string()),
    invalidatedAt: v.optional(v.number()),
    vapidKeyVersion: v.optional(v.string()),
  })
    .index("by_clerkUserId", ["clerkUserId"])
    .index("by_endpoint", ["endpoint"])
    .index("by_isActive", ["isActive"]),

  // Persistent member Inbox. Push is only a delivery channel for these rows.
  userNotifications: defineTable({
    recipientClerkUserId: v.string(),
    // Admin Inbox rows reuse this canonical table without becoming member
    // Inbox rows. The Clerk field stays required for backward compatibility.
    recipientAdminId: v.optional(v.id("admins")),
    type: v.union(
      v.literal("system"),
      v.literal("announcement"),
      v.literal("verification"),
      v.literal("event"),
      v.literal("room"),
      v.literal("community_invite"),
    ),
    title: v.string(),
    body: v.string(),
    priority: v.union(v.literal("normal"), v.literal("high")),
    actionType: v.union(
      v.literal("none"),
      v.literal("open_inbox"),
      v.literal("open_room"),
      v.literal("open_event"),
      v.literal("open_profile"),
      v.literal("community_invite"),
    ),
    actionReference: v.optional(v.string()),
    action: v.optional(notificationAction),
    attachments: v.optional(v.array(notificationAttachment)),
    imageUrl: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    sourceType: v.optional(v.string()),
    sourceReference: v.optional(v.string()),
    dedupeKey: v.optional(v.string()),
    createdAt: v.number(),
    readAt: v.optional(v.number()),
    resolvedAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    pushDeliveryStatus: v.optional(
      v.union(
        v.literal("queued"),
        v.literal("no_subscription"),
        v.literal("sent"),
        v.literal("partial_failure"),
        v.literal("failed"),
      ),
    ),
    pushSubscriptionsFound: v.optional(v.number()),
    pushSentCount: v.optional(v.number()),
    pushFailedCount: v.optional(v.number()),
    pushLastAttemptAt: v.optional(v.number()),
  })
    .index("by_recipient_createdAt", ["recipientClerkUserId", "createdAt"])
    .index("by_recipient_readAt_createdAt", ["recipientClerkUserId", "readAt", "createdAt"])
    .index("by_recipient_dedupeKey", ["recipientClerkUserId", "dedupeKey"])
    .index("by_recipientAdminId_createdAt", ["recipientAdminId", "createdAt"])
    .index("by_recipientAdminId_readAt_createdAt", ["recipientAdminId", "readAt", "createdAt"])
    .index("by_recipientAdminId_dedupeKey", ["recipientAdminId", "dedupeKey"])
    .index("by_sourceType_sourceReference", ["sourceType", "sourceReference"])
    .index("by_expiresAt", ["expiresAt"])
    .index("by_createdAt", ["createdAt"]),

  // One row per Inbox notification and push subscription/device.
  notificationDeliveries: defineTable({
    notificationId: v.id("userNotifications"),
    subscriptionId: v.id("pushSubscriptions"),
    announcementId: v.optional(v.id("pushAnnouncements")),
    channel: v.literal("push"),
    status: v.union(
      v.literal("queued"),
      v.literal("sent"),
      v.literal("failed"),
      v.literal("subscription_expired"),
      v.literal("skipped"),
    ),
    attemptCount: v.number(),
    createdAt: v.number(),
    lastAttemptAt: v.optional(v.number()),
    sentAt: v.optional(v.number()),
    failedAt: v.optional(v.number()),
    failureCategory: v.optional(
      v.union(
        v.literal("subscription_expired"),
        v.literal("permission_revoked"),
        v.literal("network_provider"),
        v.literal("vapid_auth"),
        v.literal("invalid_subscription"),
        v.literal("unknown_retryable"),
        v.literal("temporarily_failed"),
        v.literal("rate_limited"),
        v.literal("server_error"),
      ),
    ),
    failureCode: v.optional(v.string()),
    nextRetryAt: v.optional(v.number()),
  })
    .index("by_notification", ["notificationId"])
    .index("by_subscription", ["subscriptionId"])
    .index("by_notification_subscription", ["notificationId", "subscriptionId"])
    .index("by_announcement", ["announcementId"])
    .index("by_status_createdAt", ["status", "createdAt"]),

  // Community Invite campaigns. Inbox remains the source of truth; this
  // stores campaign-level state and the one protected WhatsApp group URL.
  notificationCampaigns: defineTable({
    type: v.literal("community_invite"),
    title: v.string(),
    notificationTitle: v.string(),
    body: v.string(),
    status: v.union(
      v.literal("draft"),
      v.literal("ready"),
      v.literal("queued"),
      v.literal("sending"),
      v.literal("completed"),
      v.literal("partial_failed"),
      v.literal("cancelled"),
      v.literal("expired"),
    ),
    recipientMode: v.union(v.literal("selected"), v.literal("all_eligible")),
    selectedProfileIds: v.optional(v.array(v.id("profiles"))),
    selectionFilter: v.optional(
      v.object({
        search: v.optional(v.string()),
        inviteStatus: v.optional(
          v.union(
            v.literal("all"),
            v.literal("Belum Diundang"),
            v.literal("Inbox Terkirim"),
            v.literal("Undangan Dibuka"),
            v.literal("Link Dibuka"),
            v.literal("Undangan Kedaluwarsa"),
            v.literal("Gagal Diproses"),
          ),
        ),
        claimStatus: v.optional(
          v.union(
            v.literal("all"),
            v.literal("none"),
            v.literal("pending"),
            v.literal("confirmed"),
            v.literal("rejected"),
          ),
        ),
      }),
    ),
    includePreviouslyInvited: v.optional(v.boolean()),
    // Admin-only raw value. Never project this to a member notification.
    inviteUrl: v.string(),
    expiresAt: v.optional(v.number()),
    createdBy: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
    queuedAt: v.optional(v.number()),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    scheduledFor: v.optional(v.number()),
    cancelledAt: v.optional(v.number()),
    idempotencyKey: v.string(),
    snapshotRecipientCount: v.optional(v.number()),
    processedCount: v.optional(v.number()),
    completedCount: v.optional(v.number()),
    failedCount: v.optional(v.number()),
    duplicatePreventedCount: v.optional(v.number()),
    finalRecipients: v.optional(v.number()),
    initialEligible: v.optional(v.number()),
    executionSource: v.optional(v.string()),
    inboxCreatedCount: v.optional(v.number()),
    inboxIdempotentCount: v.optional(v.number()),
    skippedCount: v.optional(v.number()),
    broadNeedsReview: v.optional(v.number()),
    batchSize: v.optional(v.number()),
    scheduledBatchToken: v.optional(v.number()),
    lastErrorCategory: v.optional(v.string()),
  })
    .index("by_idempotencyKey", ["idempotencyKey"])
    .index("by_status_createdAt", ["status", "createdAt"])
    .index("by_createdAt", ["createdAt"]),

  // One immutable recipient snapshot per campaign and canonical Clerk identity.
  notificationCampaignRecipients: defineTable({
    campaignId: v.id("notificationCampaigns"),
    profileId: v.optional(v.id("profiles")),
    recipientClerkUserId: v.optional(v.string()),
    eligibilitySnapshot: v.union(
      v.literal("eligible"),
      v.literal("missing_identity"),
      v.literal("ineligible"),
      v.literal("already_invited"),
      v.literal("already_joined"),
    ),
    processingState: v.union(
      v.literal("pending"),
      v.literal("inbox_created"),
      v.literal("skipped"),
    ),
    createdAt: v.number(),
    notificationId: v.optional(v.id("userNotifications")),
    inboxCreatedAt: v.optional(v.number()),
    inboxIdempotent: v.optional(v.boolean()),
    pushStatus: v.optional(
      v.union(
        v.literal("queued"),
        v.literal("no_subscription"),
        v.literal("sent"),
        v.literal("partial_failure"),
        v.literal("failed"),
      ),
    ),
    openedAt: v.optional(v.number()),
    ctaClickedAt: v.optional(v.number()),
    skippedAt: v.optional(v.number()),
    skipReason: v.optional(
      v.union(
        v.literal("missing_identity"),
        v.literal("already_approved"),
        v.literal("rejected"),
        v.literal("banned"),
        v.literal("suspended"),
        v.literal("not_needs_review"),
        v.literal("incomplete_profile"),
        v.literal("already_invited"),
        v.literal("already_joined"),
      ),
    ),
  })
    .index("by_campaign", ["campaignId"])
    .index("by_campaign_recipient", ["campaignId", "recipientClerkUserId"])
    .index("by_recipient_createdAt", ["recipientClerkUserId", "createdAt"])
    .index("by_profile_createdAt", ["profileId", "createdAt"])
    .index("by_campaign_processing", ["campaignId", "processingState"])
    .index("by_notificationId", ["notificationId"]),

  // One durable, server-owned join claim for each invite recipient. It is
  // intentionally independent of the 48-hour Inbox notification lifetime.
  communityInviteJoinClaims: defineTable({
    campaignId: v.id("notificationCampaigns"),
    campaignRecipientId: v.id("notificationCampaignRecipients"),
    recipientClerkUserId: v.string(),
    profileId: v.optional(v.id("profiles")),
    status: v.union(v.literal("pending"), v.literal("confirmed"), v.literal("rejected")),
    attemptCount: v.number(),
    claimedAt: v.number(),
    lastClaimedAt: v.number(),
    reviewedAt: v.optional(v.number()),
    reviewedBy: v.optional(v.string()),
    reviewNote: v.optional(v.string()),
    rejectedAt: v.optional(v.number()),
    confirmedAt: v.optional(v.number()),
    memberApprovedAt: v.optional(v.number()),
    memberApprovedBy: v.optional(v.string()),
    onboardingNotificationCreated: v.optional(v.boolean()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_campaignRecipient", ["campaignRecipientId"])
    .index("by_recipient_updatedAt", ["recipientClerkUserId", "updatedAt"])
    .index("by_profile_updatedAt", ["profileId", "updatedAt"])
    .index("by_campaign_status_claimedAt", ["campaignId", "status", "claimedAt"])
    .index("by_status_claimedAt", ["status", "claimedAt"])
    .index("by_claimedAt", ["claimedAt"]),

  // Domain audit only: a claim's attempt and decision history survives Inbox
  // notification purge without creating a generic workflow/event framework.
  communityInviteJoinClaimAuditLogs: defineTable({
    claimId: v.id("communityInviteJoinClaims"),
    campaignId: v.id("notificationCampaigns"),
    campaignRecipientId: v.id("notificationCampaignRecipients"),
    action: v.union(
      v.literal("submitted"),
      v.literal("resubmitted"),
      v.literal("confirmed"),
      v.literal("rejected"),
    ),
    actorType: v.union(v.literal("member"), v.literal("admin")),
    actorLabel: v.optional(v.string()),
    attemptCount: v.number(),
    reviewNote: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_claim_createdAt", ["claimId", "createdAt"])
    .index("by_campaign_createdAt", ["campaignId", "createdAt"]),

  // One explicit server-owned delivery gate. An absent document defaults to
  // controlled_test, so deployment cannot activate a production campaign.
  communityInviteSettings: defineTable({
    key: v.literal("community_invite"),
    mode: v.union(
      v.literal("disabled"),
      v.literal("controlled_test"),
      v.literal("production_enabled"),
    ),
    controlledProfileIds: v.optional(v.array(v.id("profiles"))),
    recipientPolicy: v.optional(
      v.union(v.literal("controlled_allowlist"), v.literal("admin_selected")),
    ),
    maxRecipients: v.optional(v.number()),
    lastWebAutomationRunAt: v.optional(v.number()),
    lastWebAutomationCampaignId: v.optional(v.id("notificationCampaigns")),
    lastWebAutomationResult: v.optional(v.string()),
    // Compatibility field for telemetry already present in production. The
    // current PLP runtime does not read or write this historical payload.
    lastWebAutomationTelemetry: v.optional(v.any()),
    updatedBy: v.string(),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  communityInviteAuditLogs: defineTable({
    campaignId: v.id("notificationCampaigns"),
    action: v.union(
      v.literal("created"),
      v.literal("ready"),
      v.literal("queued"),
      v.literal("sending"),
      v.literal("completed"),
      v.literal("partial_failed"),
      v.literal("cancelled"),
      v.literal("expired"),
    ),
    actorLabel: v.optional(v.string()),
    recipientCount: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_campaign_createdAt", ["campaignId", "createdAt"]),

  // ---------------------------------------------------------------------------
  // Phase 5 — Admin announcement history.
  // Light log of broadcast pushes sent so admin can see send history +
  // delivery counts. NOT used for re-sending; just for audit.
  // ---------------------------------------------------------------------------
  pushAnnouncements: defineTable({
    title: v.string(),
    body: v.string(),
    link: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    sentBy: v.optional(v.string()), // admin clerkUserId or session label
    recipientCount: v.number(),
    successCount: v.number(),
    failureCount: v.number(),
    idempotencyKey: v.optional(v.string()),
    inboxRecipientCount: v.optional(v.number()),
    pushReadyMemberCount: v.optional(v.number()),
    deviceAttemptCount: v.optional(v.number()),
    noSubscriptionCount: v.optional(v.number()),
    invalidEndpointCount: v.optional(v.number()),
    temporaryFailureCount: v.optional(v.number()),
    configIncidentCount: v.optional(v.number()),
    permanentFailureCount: v.optional(v.number()),
    retryCount: v.optional(v.number()),
    operationState: v.optional(v.string()),
    sentAt: v.number(),
  })
    .index("by_sentAt", ["sentAt"])
    .index("by_idempotencyKey", ["idempotencyKey"]),

  // ---------------------------------------------------------------------------
  // Phase: per-recipient delivery log.
  // One row per (announcementId, subscription) so admin can see exactly
  // who failed and why. Endpoint is fingerprinted (last 8 chars) so the
  // raw push URL — which can identify a device — is never surfaced.
  //
  // status state machine:
  //   - "delivered" → push service accepted (2xx)
  //   - "failed"    → push service rejected (errorCode tells why)
  //   - "skipped"   → audience filter matched but member opted out
  //                   (e.g. profile.allowNotifications = false)
  // ---------------------------------------------------------------------------
  announcementDeliveries: defineTable({
    announcementId: v.id("pushAnnouncements"),
    clerkUserId: v.optional(v.string()),
    memberName: v.optional(v.string()), // ingame nickname snapshot
    deviceLabel: v.optional(v.string()), // "iOS Safari" etc.
    endpointFingerprint: v.optional(v.string()), // last 8 chars of endpoint URL
    status: v.union(v.literal("delivered"), v.literal("failed"), v.literal("skipped")),
    errorCode: v.optional(v.string()), // see lib/push-error-reason
    errorMessage: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_announcement", ["announcementId"])
    .index("by_status", ["status"]),

  // ---------------------------------------------------------------------------
  // Phase 8 — Match attendance.
  // One row per (clerkUserId, roomId). Tracks who actually showed up
  // for a tournament. Self-check-in by member or admin-marked.
  // Status state machine:
  //   - present  → checked in (self or admin)
  //   - late     → checked in after match start time
  //   - no_show  → admin marked after match (RSVP yes but didn't come)
  //   - absent   → admin marked before match (excused)
  // ---------------------------------------------------------------------------
  matchAttendance: defineTable({
    clerkUserId: v.string(),
    roomId: v.id("rooms"),
    status: v.union(
      v.literal("present"),
      v.literal("late"),
      v.literal("no_show"),
      v.literal("absent"),
    ),
    checkInAt: v.optional(v.number()),
    checkInMethod: v.optional(v.union(v.literal("self"), v.literal("admin"), v.literal("auto"))),
    notedBy: v.optional(v.string()), // admin clerkUserId or label
    notes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_clerkUserId_roomId", ["clerkUserId", "roomId"])
    .index("by_roomId", ["roomId"]),

  // ---------------------------------------------------------------------------
  // Phase 10 — Calendar engagement tracking.
  // Logs each time a member taps "Tambah ke Kalender" on a room. Used
  // for analytics (which formats members prefer, adoption rate).
  // Lightweight; no PII beyond clerkUserId. Admin can aggregate via
  // queries to inform whether Phase 4b (full OAuth sync) is worth
  // building.
  // ---------------------------------------------------------------------------
  calendarEngagement: defineTable({
    clerkUserId: v.string(),
    roomId: v.id("rooms"),
    format: v.union(v.literal("google"), v.literal("ics")),
    addedAt: v.number(),
  })
    .index("by_clerkUserId", ["clerkUserId"])
    .index("by_roomId", ["roomId"]),

  // ---------------------------------------------------------------------------
  // Database Member (Phase 1) — admin imports the community's legacy
  // member spreadsheet (Excel/CSV) into Convex so it becomes the source
  // of truth. ADDITIVE + isolated: nothing here touches profiles /
  // players / rooms / tournaments. Email/phone/rawRow are admin-only and
  // must NEVER be exposed on public routes.
  //
  // `memberImports` = one row per upload (history + summary counts).
  // `memberDatabaseRows` = one normalized member row per spreadsheet row,
  // linked back to its import. Raw row preserved for traceability.
  // `memberClaims` = Phase 2 placeholder (schema only, no logic yet).
  // ---------------------------------------------------------------------------
  memberImports: defineTable({
    fileName: v.string(),
    fileStorageId: v.optional(v.id("_storage")),
    uploadedBy: v.optional(v.string()), // admin session label
    uploadedAt: v.number(),

    rowCount: v.number(),
    importedCount: v.optional(v.number()),
    skippedCount: v.optional(v.number()),
    duplicateCount: v.optional(v.number()),
    needsReviewCount: v.optional(v.number()),
    invalidCount: v.optional(v.number()),

    status: v.union(v.literal("preview"), v.literal("imported"), v.literal("failed")),
    source: v.union(v.literal("excel"), v.literal("csv"), v.literal("manual")),

    // JSON string of the ColumnMapping used for this import (sourceHeader → target).
    columnMapping: v.optional(v.string()),
    errorMessage: v.optional(v.string()),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_uploadedAt", ["uploadedAt"])
    .index("by_status", ["status"]),

  memberDatabaseRows: defineTable({
    importId: v.id("memberImports"),
    rowNumber: v.number(),

    displayName: v.optional(v.string()),
    plpUsername: v.optional(v.string()),
    mlbbNickname: v.optional(v.string()),
    mlbbId: v.optional(v.string()),
    role: v.optional(v.string()),
    // Additive (Excel-aligned): Hero Utama + Range Umur. Optional so
    // existing imported rows stay valid.
    mainHero: v.optional(v.string()),
    ageRange: v.optional(v.string()),
    rank: v.optional(v.string()),
    rankStars: v.optional(v.number()),
    city: v.optional(v.string()),
    province: v.optional(v.string()),

    // Private — admin-only. Never returned by public queries.
    email: v.optional(v.string()),
    phone: v.optional(v.string()),

    status: v.union(
      v.literal("unclaimed"),
      v.literal("claimed"),
      v.literal("needs_review"),
      v.literal("duplicate"),
      v.literal("inactive"),
    ),

    // Phase 2 prep (indexed but unused in Phase 1 logic).
    matchedClerkUserId: v.optional(v.string()),
    matchedProfileId: v.optional(v.id("profiles")),

    duplicateKey: v.optional(v.string()),

    // Raw spreadsheet row as JSON string (admin-only traceability).
    rawRow: v.string(),
    normalizedSearchText: v.string(),

    // Phase 3 — duplicate resolution + lightweight admin edit (additive).
    canonicalMemberDatabaseRowId: v.optional(v.id("memberDatabaseRows")),
    duplicateResolvedAt: v.optional(v.number()),
    duplicateResolvedBy: v.optional(v.string()),
    duplicateResolutionNote: v.optional(v.string()),
    note: v.optional(v.string()), // free-text admin note

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_importId", ["importId"])
    .index("by_importId_createdAt", ["importId", "createdAt"])
    .index("by_status", ["status"])
    .index("by_status_createdAt", ["status", "createdAt"])
    .index("by_email", ["email"])
    .index("by_mlbbId", ["mlbbId"])
    .index("by_plpUsername", ["plpUsername"])
    .index("by_duplicateKey", ["duplicateKey"])
    .index("by_matchedClerkUserId", ["matchedClerkUserId"])
    .index("by_createdAt", ["createdAt"])
    .searchIndex("search_normalized", {
      searchField: "normalizedSearchText",
      filterFields: ["status", "importId", "role", "rank", "province"],
    }),

  // Phase 2 — member claim flow (ambiguous matches → admin review).
  memberClaims: defineTable({
    memberDatabaseRowId: v.id("memberDatabaseRows"),
    clerkUserId: v.string(),
    profileId: v.optional(v.string()),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected"),
      v.literal("auto_approved"),
    ),
    matchReason: v.union(
      v.literal("email"),
      v.literal("mlbbId"),
      v.literal("username"),
      v.literal("nickname"),
      v.literal("manual"),
    ),
    // Phase 2 additions (optional/additive).
    confidence: v.optional(v.string()), // "strong" | "medium" | "weak"
    note: v.optional(v.string()), // requester's note
    adminNote: v.optional(v.string()), // reviewer's note
    // Light snapshot of the requester for the admin review list (no secrets).
    requesterName: v.optional(v.string()),
    requesterEmailMasked: v.optional(v.string()),
    requestedAt: v.number(),
    reviewedAt: v.optional(v.number()),
    reviewedBy: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_memberDatabaseRowId", ["memberDatabaseRowId"])
    .index("by_clerkUserId", ["clerkUserId"])
    .index("by_status", ["status"]),

  // ---------------------------------------------------------------------------
  // Phase 3 — Database Member admin audit trail. Records meaningful admin
  // actions on imported member data (edits, status/duplicate changes,
  // CSV exports, claim decisions). Admin-only. Additive; nothing else
  // depends on it. `before`/`after`/`metadata` are small JSON strings.
  // ---------------------------------------------------------------------------
  memberDatabaseAuditLogs: defineTable({
    action: v.union(
      v.literal("import_created"),
      v.literal("csv_imported"),
      v.literal("row_updated"),
      v.literal("row_status_changed"),
      v.literal("duplicate_marked"),
      v.literal("duplicate_resolved"),
      v.literal("csv_exported"),
      v.literal("claim_approved"),
      v.literal("claim_rejected"),
    ),
    actorLabel: v.optional(v.string()), // admin session label
    actorClerkUserId: v.optional(v.string()),
    memberDatabaseRowId: v.optional(v.id("memberDatabaseRows")),
    importId: v.optional(v.id("memberImports")),
    claimId: v.optional(v.id("memberClaims")),
    before: v.optional(v.string()), // JSON snapshot (small)
    after: v.optional(v.string()), // JSON snapshot (small)
    metadata: v.optional(v.string()), // JSON misc (e.g. export mode + count)
    createdAt: v.number(),
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_action", ["action"])
    .index("by_memberDatabaseRowId", ["memberDatabaseRowId"])
    .index("by_importId", ["importId"]),

  // ---------------------------------------------------------------------------
  // Phase 11A — Backup Center export history (admin-only operational log).
  // Records every admin CSV snapshot export (type, row count, filename,
  // who/when, status). Additive; nothing else depends on it. No file
  // bytes are stored — the CSV is generated + downloaded client-side.
  // ---------------------------------------------------------------------------
  backupExports: defineTable({
    backupType: v.union(
      v.literal("member_database"),
      v.literal("signed_users"),
      v.literal("profiles"),
      v.literal("rooms"),
      v.literal("participants"),
      v.literal("claims"),
      v.literal("audit_logs"),
      v.literal("push_summary"),
      // Phase 11B — verified member consolidation exports.
      v.literal("verified_member_profiles"),
      v.literal("member_location_review"),
      v.literal("account_profile_coverage"),
    ),
    format: v.literal("csv"),
    status: v.union(v.literal("created"), v.literal("failed")),
    rowCount: v.number(),
    fileName: v.string(),
    createdBy: v.string(), // admin session label (NOT a secret)
    createdAt: v.number(),
    filters: v.optional(v.string()), // small JSON of any applied filters
    errorMessage: v.optional(v.string()),
    // Phase 11B — export target. Absent/"csv" = client CSV download
    // (Phase 11A). "google_sheets" = one-way snapshot pushed to Sheets.
    target: v.optional(v.union(v.literal("csv"), v.literal("google_sheets"))),
    sheetTitle: v.optional(v.string()), // Google Sheets tab name
    spreadsheetIdMasked: v.optional(v.string()), // masked id (never the raw secret)
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_backupType", ["backupType"])
    .index("by_createdBy", ["createdBy"]),

  playerTournamentHistory: defineTable({
    profileId: v.optional(v.id("profiles")),
    memberId: v.optional(v.id("memberDatabaseRows")),
    clerkUserId: v.optional(v.string()),
    tournamentId: v.string(),
    roomCode: v.string(),
    tournamentName: v.string(),
    seasonLabel: v.string(),
    teamName: v.string(),
    rosterSnapshot: v.array(v.string()),
    playerNameSnapshot: v.string(),
    mlbbNicknameSnapshot: v.string(),
    mlbbIdSnapshot: v.optional(v.string()),
    role: v.optional(v.string()),
    placement: v.optional(v.union(v.string(), v.number())),
    resultLabel: v.optional(v.string()),
    achievementLabels: v.array(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    source: v.string(),
    deterministicKey: v.string(),
    adminReviewStatus: v.optional(
      v.union(v.literal("linked"), v.literal("unknown"), v.literal("ignored")),
    ),
    adminReviewNote: v.optional(v.string()),
  })
    .index("by_deterministicKey", ["deterministicKey"])
    .index("by_profileId", ["profileId"])
    .index("by_profileId_createdAt_deterministicKey", [
      "profileId",
      "createdAt",
      "deterministicKey",
    ])
    .index("by_clerkUserId", ["clerkUserId"])
    .index("by_adminReviewStatus", ["adminReviewStatus"]),

  playerMatchHistory: defineTable({
    profileId: v.optional(v.id("profiles")),
    memberId: v.optional(v.id("memberDatabaseRows")),
    clerkUserId: v.optional(v.string()),
    tournamentId: v.string(),
    roomCode: v.string(),
    matchId: v.string(),
    teamName: v.string(),
    opponentTeamName: v.string(),
    roundLabel: v.string(),
    bracketStage: v.optional(v.string()),
    matchDate: v.optional(v.number()),
    scoreFor: v.number(),
    scoreAgainst: v.number(),
    result: v.union(v.literal("win"), v.literal("loss"), v.literal("draw")),
    bestOf: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
    deterministicKey: v.string(),
  })
    .index("by_deterministicKey", ["deterministicKey"])
    .index("by_profileId", ["profileId"])
    .index("by_profileId_createdAt_deterministicKey", [
      "profileId",
      "createdAt",
      "deterministicKey",
    ])
    .index("by_clerkUserId", ["clerkUserId"]),

  // ---------------------------------------------------------------------------
  // PLP Merch Phase 1.1 — Admin-managed product catalog.
  // Additive tables. No existing data is affected.
  // ---------------------------------------------------------------------------
  merchProducts: defineTable({
    slug: v.string(),
    name: v.string(),
    category: v.union(
      v.literal("apparel"),
      v.literal("sticker"),
      v.literal("patch"),
      v.literal("accessory"),
      v.literal("other"),
    ),
    status: v.union(v.literal("in_development"), v.literal("coming_soon"), v.literal("available")),
    shortDescription: v.string(),
    description: v.optional(v.string()),
    story: v.optional(v.string()),
    priceAmount: v.optional(v.number()),
    priceLabel: v.optional(v.string()),
    sizeLabels: v.optional(v.array(v.string())),
    sizeGuideText: v.optional(v.string()),
    materials: v.optional(v.string()),
    careInstructions: v.optional(v.string()),
    productionNote: v.optional(v.string()),
    isVisible: v.boolean(),
    isFeatured: v.boolean(),
    sortOrder: v.number(),
    showOnLanding: v.optional(v.boolean()),
    landingSortOrder: v.optional(v.number()),
    archivedAt: v.optional(v.number()),
    createdAt: v.number(),
    isOrderable: v.optional(v.boolean()),
    updatedAt: v.number(),
    createdBy: v.optional(v.string()),
    updatedBy: v.optional(v.string()),
  })
    .index("by_slug", ["slug"])
    .index("by_isVisible_sortOrder", ["isVisible", "sortOrder"])
    .index("by_isFeatured", ["isFeatured"])
    .index("by_category", ["category"])
    .index("by_sortOrder", ["sortOrder"])
    .index("by_showOnLanding", ["showOnLanding"])
    .index("by_isOrderable", ["isOrderable"]),

  merchProductImages: defineTable({
    productId: v.id("merchProducts"),
    storageId: v.id("_storage"),
    role: v.union(v.literal("cover"), v.literal("gallery")),
    alt: v.string(),
    sortOrder: v.number(),
    createdAt: v.number(),
    createdBy: v.optional(v.string()),
  })
    .index("by_productId", ["productId"])
    .index("by_productId_role_sortOrder", ["productId", "role", "sortOrder"]),

  // Phase 2A.2 — Product variants with SKU, price, activity state, and sort order.
  merchProductVariants: defineTable({
    productId: v.id("merchProducts"),
    sku: v.string(),
    name: v.string(),
    sizeLabel: v.optional(v.string()),
    colorLabel: v.optional(v.string()),
    priceAmount: v.optional(v.number()),
    isActive: v.boolean(),
    sortOrder: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
    createdBy: v.optional(v.string()),
    updatedBy: v.optional(v.string()),
  })
    .index("by_productId", ["productId"])
    .index("by_productId_sortOrder", ["productId", "sortOrder"])
    .index("by_sku", ["sku"])
    .index("by_productId_isActive_sortOrder", ["productId", "isActive", "sortOrder"]),

  // Singleton for managed catalog activation state.
  merchSettings: defineTable({
    sourceMode: v.union(v.literal("static_fallback"), v.literal("managed")),
    landingAutoplayEnabled: v.optional(v.boolean()),
    landingAutoplayIntervalMs: v.optional(v.number()),
    orderingMode: v.optional(v.string()),
    updatedAt: v.number(),
    updatedBy: v.optional(v.string()),
  }),

  // ---------------------------------------------------------------------------
  // Phase 2A.3 — Checkout and Submit Order Request
  // Additive tables. No existing data is affected.
  // ---------------------------------------------------------------------------

  merchOrders: defineTable({
    orderNumber: v.string(),
    ownerSubject: v.string(),
    profileId: v.optional(v.id("profiles")),
    status: v.string(),
    currency: v.string(),
    subtotalAmount: v.number(),
    totalAmount: v.number(),
    totalQuantity: v.number(),
    lineCount: v.number(),
    contactName: v.string(),
    contactPhone: v.string(),
    customerNote: v.optional(v.string()),
    idempotencyKey: v.string(),
    submittedAt: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_orderNumber", ["orderNumber"])
    .index("by_owner_submittedAt", ["ownerSubject", "submittedAt"])
    .index("by_owner_idempotencyKey", ["ownerSubject", "idempotencyKey"])
    .index("by_status_submittedAt", ["status", "submittedAt"]),

  merchOrderItems: defineTable({
    orderId: v.id("merchOrders"),
    productId: v.id("merchProducts"),
    variantId: v.id("merchProductVariants"),
    productSlugSnapshot: v.string(),
    productNameSnapshot: v.string(),
    variantNameSnapshot: v.string(),
    sizeLabelSnapshot: v.optional(v.string()),
    colorLabelSnapshot: v.optional(v.string()),
    skuSnapshot: v.string(),
    unitPriceAmount: v.number(),
    quantity: v.number(),
    lineTotalAmount: v.number(),
    coverUrlSnapshot: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_orderId", ["orderId"]),

  merchOrderEvents: defineTable({
    orderId: v.id("merchOrders"),
    eventType: v.string(),
    actorSubject: v.string(),
    actorRole: v.string(),
    metadata: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_orderId_createdAt", ["orderId", "createdAt"]),
});
