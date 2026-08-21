// Phase 11A — Backup Center (admin-only CSV snapshot exports).
//
// Every function calls requireAdmin. Export queries return SAFE shaped
// rows only: the shaping/whitelist lives in ../src/lib/backup-export
// (unit-tested) and is imported here — the same cross-import precedent
// as attendance.ts → attendance-state — so secrets (rawRow, push
// endpoint/p256dh/auth, audit before/after) can never leave Convex.
//
// CSV is generated + downloaded CLIENT-SIDE; no file bytes are stored.
// recordBackupExport writes a row to `backupExports` for history/audit.
// Convex stays the source of truth — read-only exports, no overwrite,
// no import-back, no Google Sheets.

import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import {
  shapeMemberDatabaseBackupRow,
  shapeSignedUserBackupRow,
  shapeProfileBackupRow,
  shapeRoomBackupRow,
  shapeParticipantBackupRow,
  shapeClaimBackupRow,
  shapeAuditLogBackupRow,
  summarizePushSubscriptions,
  isVerifiedProfile,
  buildVerifiedMemberBackupRows,
  shapeMemberLocationReviewRow,
  buildAccountProfileCoverageRows,
} from "../src/lib/backup-export";

// Bounded scan — staging data is small; this caps worst-case work and
// surfaces `capped: true` so the UI can warn if a dataset ever grows
// past the limit (a later phase can paginate/stream).
const MAX_BACKUP = 20000;

const backupTypeValidator = v.union(
  v.literal("member_database"),
  v.literal("signed_users"),
  v.literal("profiles"),
  v.literal("rooms"),
  v.literal("participants"),
  v.literal("claims"),
  v.literal("audit_logs"),
  v.literal("push_summary"),
  v.literal("verified_member_profiles"),
  v.literal("member_location_review"),
  v.literal("account_profile_coverage"),
);

type ShapedRow = Record<string, unknown>;
type ExportResult = { rows: ShapedRow[]; total: number; capped: boolean };

function result(rows: ShapedRow[]): ExportResult {
  return { rows, total: rows.length, capped: rows.length >= MAX_BACKUP };
}

// ---------------------------------------------------------------------------
// Export queries (admin-only, read-only, safe-shaped)
// ---------------------------------------------------------------------------

export const exportMemberDatabaseBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const rows = await ctx.db.query("memberDatabaseRows").take(MAX_BACKUP);
    return result(rows.map(shapeMemberDatabaseBackupRow));
  },
});

export const exportSignedUsersBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const rows = await ctx.db.query("signedUsers").take(MAX_BACKUP);
    return result(rows.map(shapeSignedUserBackupRow));
  },
});

export const exportProfilesBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const rows = await ctx.db.query("profiles").take(MAX_BACKUP);
    return result(rows.map(shapeProfileBackupRow));
  },
});

export const exportRoomsBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const rooms = await ctx.db.query("rooms").take(MAX_BACKUP);
    const players = await ctx.db.query("players").take(MAX_BACKUP);

    // Aggregate participant + distinct registered-team counts per roomCode.
    const counts = new Map<string, { participantCount: number; teams: Set<string> }>();
    for (const p of players) {
      const code = (p.roomCode ?? "") as string;
      if (!code) continue;
      const entry = counts.get(code) ?? { participantCount: 0, teams: new Set<string>() };
      entry.participantCount += 1;
      const team = ((p.registeredTeamName ?? "") as string).trim();
      if (team) entry.teams.add(team.toLowerCase());
      counts.set(code, entry);
    }

    const shaped = rooms.map((room) => {
      const entry = counts.get((room.roomCode ?? "") as string);
      return shapeRoomBackupRow(room, {
        participantCount: entry?.participantCount ?? 0,
        teamCount: entry?.teams.size ?? 0,
      });
    });
    return result(shaped);
  },
});

export const exportParticipantsBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const rows = await ctx.db.query("players").take(MAX_BACKUP);
    return result(rows.map(shapeParticipantBackupRow));
  },
});

export const exportClaimsBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const rows = await ctx.db.query("memberClaims").take(MAX_BACKUP);
    return result(rows.map(shapeClaimBackupRow));
  },
});

export const exportAuditLogsBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const rows = await ctx.db
      .query("memberDatabaseAuditLogs")
      .withIndex("by_createdAt")
      .order("desc")
      .take(MAX_BACKUP);
    return result(rows.map(shapeAuditLogBackupRow));
  },
});

export const exportPushSummaryBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const subs = await ctx.db.query("pushSubscriptions").take(MAX_BACKUP);
    // summarizePushSubscriptions returns aggregate rows only — no endpoint/
    // p256dh/auth ever reach the client. Cast via unknown: PushSummaryRow is
    // a concrete interface (no index signature) being erased to a CSV row bag.
    return result(summarizePushSubscriptions(subs) as unknown as ShapedRow[]);
  },
});

// ---------------------------------------------------------------------------
// Phase 11B — Verified member consolidation exports (admin-only, read-only)
// ---------------------------------------------------------------------------

type EnrichmentMap = {
  databaseByProfileId: Map<string, Record<string, unknown>>;
  databaseByClerkId: Map<string, Record<string, unknown>>;
  signedByClerkId: Map<string, Record<string, unknown>>;
  latestClaimByProfileId: Map<string, Record<string, unknown>>;
  latestClaimByClerkId: Map<string, Record<string, unknown>>;
};

async function buildEnrichmentMaps(
  ctx: import("./_generated/server").QueryCtx,
): Promise<EnrichmentMap> {
  const [dbRows, signed, claims] = await Promise.all([
    ctx.db.query("memberDatabaseRows").take(MAX_BACKUP),
    ctx.db.query("signedUsers").take(MAX_BACKUP),
    ctx.db.query("memberClaims").take(MAX_BACKUP),
  ]);

  const databaseByProfileId = new Map<string, Record<string, unknown>>();
  const databaseByClerkId = new Map<string, Record<string, unknown>>();
  for (const row of dbRows) {
    const p = row as Record<string, unknown>;
    if (p.matchedProfileId) databaseByProfileId.set(String(p.matchedProfileId), p);
    if (p.matchedClerkUserId) databaseByClerkId.set(String(p.matchedClerkUserId), p);
  }

  const signedByClerkId = new Map<string, Record<string, unknown>>();
  for (const s of signed) {
    const su = s as Record<string, unknown>;
    if (su.clerkUserId) signedByClerkId.set(String(su.clerkUserId), su);
  }

  // Latest claim per profile (and per clerk user) by createdAt.
  const latestClaimByProfileId = new Map<string, Record<string, unknown>>();
  const latestClaimByClerkId = new Map<string, Record<string, unknown>>();
  for (const c of claims) {
    const claim = c as Record<string, unknown>;
    const createdAt = Number(claim.createdAt ?? 0);
    const profileId = claim.profileId ? String(claim.profileId) : undefined;
    const clerkId = claim.clerkUserId ? String(claim.clerkUserId) : undefined;
    if (profileId) {
      const prev = latestClaimByProfileId.get(profileId);
      if (!prev || Number(prev.createdAt ?? 0) < createdAt) latestClaimByProfileId.set(profileId, claim);
    }
    if (clerkId) {
      const prev = latestClaimByClerkId.get(clerkId);
      if (!prev || Number(prev.createdAt ?? 0) < createdAt) latestClaimByClerkId.set(clerkId, claim);
    }
  }

  return { databaseByProfileId, databaseByClerkId, signedByClerkId, latestClaimByProfileId, latestClaimByClerkId };
}

function claimFor(maps: EnrichmentMap, profile: Record<string, unknown>) {
  const byProfile = profile._id ? maps.latestClaimByProfileId.get(String(profile._id)) : undefined;
  if (byProfile) return byProfile;
  const clerk = profile.clerkUserId ? String(profile.clerkUserId) : "";
  return clerk ? maps.latestClaimByClerkId.get(clerk) : undefined;
}

export const exportVerifiedMemberProfilesBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const profiles = await ctx.db.query("profiles").take(MAX_BACKUP);
    const maps = await buildEnrichmentMaps(ctx);

    const rows = buildVerifiedMemberBackupRows(profiles, (profile) => {
      const p = profile as Record<string, unknown>;
      const id = p._id ? String(p._id) : "";
      const clerk = p.clerkUserId ? String(p.clerkUserId) : "";
      const dbRow = maps.databaseByProfileId.get(id) ?? (clerk ? maps.databaseByClerkId.get(clerk) : undefined);
      const signed = clerk ? maps.signedByClerkId.get(clerk) : undefined;
      const claim = claimFor(maps, p);
      return {
        linkedDatabaseMemberId: dbRow?._id ? String(dbRow._id) : undefined,
        linkedSignedUserReference: signed?._id ? String(signed._id) : undefined,
        latestClaimStatus: claim?.status ? String(claim.status) : undefined,
        latestClaimUpdatedAt: claim?.createdAt as number | undefined,
        databaseMemberCity: dbRow?.city ? String(dbRow.city) : undefined,
        databaseMemberProvince: dbRow?.province ? String(dbRow.province) : undefined,
        locationConflict: Boolean(
          dbRow &&
            ((dbRow.city && p.cityOrRegency && dbRow.city !== p.cityOrRegency) ||
              (dbRow.province && p.province && dbRow.province !== p.province)),
        ),
        locationDataStatus: undefined, // derived in the pure shaper
      };
    });
    return result(rows);
  },
});

export const exportMemberLocationReviewBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const profiles = await ctx.db.query("profiles").take(MAX_BACKUP);
    const maps = await buildEnrichmentMaps(ctx);

    const rows = profiles
      .filter((p) => isVerifiedProfile(p as Record<string, unknown>))
      .map((profile) => {
        const p = profile as Record<string, unknown>;
        const id = p._id ? String(p._id) : "";
        const clerk = p.clerkUserId ? String(p.clerkUserId) : "";
        const dbRow = maps.databaseByProfileId.get(id) ?? (clerk ? maps.databaseByClerkId.get(clerk) : undefined);
        return shapeMemberLocationReviewRow(p, {
          linkedDatabaseMemberId: dbRow?._id ? String(dbRow._id) : undefined,
          databaseMemberCity: dbRow?.city ? String(dbRow.city) : undefined,
          databaseMemberProvince: dbRow?.province ? String(dbRow.province) : undefined,
          hasCoordinates: false,
          locationConflict: Boolean(
            dbRow &&
              ((dbRow.city && p.cityOrRegency && dbRow.city !== p.cityOrRegency) ||
                (dbRow.province && p.province && dbRow.province !== p.province)),
          ),
        });
      });
    return result(rows);
  },
});

export const exportAccountProfileCoverageBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const [signedUsers, profiles] = await Promise.all([
      ctx.db.query("signedUsers").take(MAX_BACKUP),
      ctx.db.query("profiles").take(MAX_BACKUP),
    ]);

    const profilesById = new Map<string, Record<string, unknown>>();
    const profilesByClerkUserId = new Map<string, Record<string, unknown>>();
    for (const profile of profiles) {
      const p = profile as Record<string, unknown>;
      if (p._id) profilesById.set(String(p._id), p);
      if (p.clerkUserId) profilesByClerkUserId.set(String(p.clerkUserId), p);
    }

    return result(buildAccountProfileCoverageRows(signedUsers, profilesById, profilesByClerkUserId));
  },
});

// ---------------------------------------------------------------------------
// Counts for the export cards (single round-trip, admin-only)
// ---------------------------------------------------------------------------

export const getBackupCounts = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const [members, signedUsers, profiles, rooms, players, claims, audits, subs] =
      await Promise.all([
        ctx.db.query("memberDatabaseRows").take(MAX_BACKUP),
        ctx.db.query("signedUsers").take(MAX_BACKUP),
        ctx.db.query("profiles").take(MAX_BACKUP),
        ctx.db.query("rooms").take(MAX_BACKUP),
        ctx.db.query("players").take(MAX_BACKUP),
        ctx.db.query("memberClaims").take(MAX_BACKUP),
        ctx.db.query("memberDatabaseAuditLogs").take(MAX_BACKUP),
        ctx.db.query("pushSubscriptions").take(MAX_BACKUP),
      ]);
    const distinctPushUsers = new Set(subs.map((s) => s.clerkUserId)).size;
    const verifiedProfiles = profiles.filter((p) =>
      isVerifiedProfile(p as Record<string, unknown>),
    ).length;
    return {
      member_database: members.length,
      signed_users: signedUsers.length,
      profiles: profiles.length,
      rooms: rooms.length,
      participants: players.length,
      claims: claims.length,
      audit_logs: audits.length,
      push_summary: distinctPushUsers,
      verified_member_profiles: verifiedProfiles,
      member_location_review: verifiedProfiles,
      account_profile_coverage: signedUsers.length,
      verifiedProfileCount: verifiedProfiles,
    };
  },
});

// ---------------------------------------------------------------------------
// Backup history (operational log)
// ---------------------------------------------------------------------------

export const recordBackupExport = mutation({
  args: {
    adminToken: v.string(),
    backupType: backupTypeValidator,
    rowCount: v.number(),
    fileName: v.string(),
    status: v.union(v.literal("created"), v.literal("failed")),
    filters: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdminCapability(ctx, args.adminToken, "backup");
    const id = await ctx.db.insert("backupExports", {
      backupType: args.backupType,
      format: "csv",
      status: args.status,
      rowCount: args.rowCount,
      fileName: args.fileName,
      createdBy: session.session.label ?? "admin",
      createdAt: Date.now(),
      filters: args.filters,
      errorMessage: args.errorMessage,
    });
    return { id };
  },
});

export const listBackupExports = query({
  args: { adminToken: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    const limit = Math.min(Math.max(args.limit ?? 50, 1), 200);
    return await ctx.db.query("backupExports").withIndex("by_createdAt").order("desc").take(limit);
  },
});
