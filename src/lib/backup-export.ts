// Phase 11A — Backup Center pure helpers (no Convex/DOM).
//
// Single source of truth for the CSV backup datasets:
//   - the column whitelist per dataset (what may leave Convex), and
//   - the shaping of a raw Convex doc into a safe export row.
//
// convex/backups.ts imports these directly (same precedent as
// attendance.ts → attendance-state) so the server CANNOT leak a field
// that isn't whitelisted here. Privacy rules enforced:
//   - member_database: no rawRow / normalizedSearchText
//   - push_summary:    no endpoint / p256dh / auth (aggregate only)
//   - audit_logs:      no before / after JSON dumps
//
// Pure + framework-free → unit-tested in backup-export.test.ts.

export type BackupType =
  | "member_database"
  | "signed_users"
  | "profiles"
  | "rooms"
  | "participants"
  | "claims"
  | "audit_logs"
  | "push_summary"
  | "verified_member_profiles"
  | "member_location_review"
  | "account_profile_coverage";

/** The Phase 11B consolidation datasets (verified members + map prep). */
export const CONSOLIDATION_BACKUP_TYPES: readonly BackupType[] = [
  "verified_member_profiles",
  "member_location_review",
  "account_profile_coverage",
];

export function isConsolidationBackupType(type: BackupType): boolean {
  return CONSOLIDATION_BACKUP_TYPES.includes(type);
}

export interface BackupDataset {
  id: BackupType;
  label: string;
  /** Filename slug (kebab-case). */
  slug: string;
  /** Short Indonesian description for the export card. */
  description: string;
  /** Ordered CSV columns = the privacy whitelist for this dataset. */
  columns: readonly string[];
}

// ---------------------------------------------------------------------------
// Column whitelists (order = CSV column order)
// ---------------------------------------------------------------------------

export const MEMBER_DATABASE_COLUMNS = [
  "displayName",
  "plpUsername",
  "mlbbNickname",
  "mlbbId",
  "role",
  "rank",
  "city",
  "province",
  "email",
  "phone",
  "status",
  "matchedClerkUserId",
  "matchedProfileId",
  "importId",
  "rowNumber",
  "duplicateKey",
  "createdAt",
  "updatedAt",
] as const;

export const SIGNED_USER_COLUMNS = [
  "signedUserId",
  "clerkUserId",
  "displayName",
  "username",
  "email",
  "profileId",
  "profileStatus",
  "reviewConsent",
  "reviewStatus",
  "createdAt",
  "updatedAt",
  "lastSeenAt",
  "appLastOpenedAt",
] as const;

export const PROFILE_COLUMNS = [
  "profileId",
  "clerkUserId",
  "whatsappName",
  "ingameNickname",
  "mlbbId",
  "mlbbServerId",
  "mobileLegendId",
  "mainRole",
  "secondaryRole",
  "currentRank",
  "participationStatus",
  "createdAt",
  "updatedAt",
] as const;

export const ROOM_COLUMNS = [
  "roomId",
  "roomCode",
  "title",
  "status",
  "matchTime",
  "matchAt",
  "registrationDeadline",
  "maxPlayers",
  "participantCount",
  "teamCount",
  "createdAt",
  "updatedAt",
  "archivedAt",
] as const;

export const PARTICIPANT_COLUMNS = [
  "participantId",
  "roomId",
  "roomCode",
  "name",
  "nickname",
  "mainRole",
  "secondaryRole",
  "assignedRole",
  "rank",
  "teamName",
  "registeredTeamName",
  "status",
  "clerkUserId",
  "participationMode",
  "createdAt",
  "updatedAt",
] as const;

export const CLAIM_COLUMNS = [
  "claimId",
  "memberDatabaseRowId",
  "clerkUserId",
  "profileId",
  "status",
  "matchReason",
  "confidence",
  "requestedAt",
  "reviewedAt",
  "reviewedBy",
  "createdAt",
] as const;

export const AUDIT_LOG_COLUMNS = [
  "auditId",
  "action",
  "actorLabel",
  "actorClerkUserId",
  "memberDatabaseRowId",
  "importId",
  "claimId",
  "metadata",
  "createdAt",
] as const;

export const PUSH_SUMMARY_COLUMNS = [
  "clerkUserId",
  "activeSubscriptionCount",
  "inactiveSubscriptionCount",
  "lastSeenAt",
  "createdAt",
  "updatedAt",
] as const;

// Phase 11B — Verified Member Profiles (canonical verified member export).
// One row per canonical verified profile (memberStatus === "verified_member",
// moderationStatus !== "blocked"), domicile/map-ready, deterministic id
// linkage only. No coordinates are fabricated — locationDataStatus describes
// what is actually available.
export const VERIFIED_MEMBER_COLUMNS = [
  "profileId",
  "clerkUserId",
  "displayName",
  "ingameNickname",
  "ingameNicknameDisplay",
  "mlbbId",
  "mlbbServerId",
  "mobileLegendId",
  "mainRole",
  "secondaryRole",
  "currentRank",
  "memberStatus",
  "isVerified",
  "verifiedAt",
  "createdAt",
  "updatedAt",
  "linkedDatabaseMemberId",
  "linkedSignedUserReference",
  "latestClaimStatus",
  "latestClaimUpdatedAt",
  "province",
  "provinceNormalized",
  "cityOrRegency",
  "cityOrRegencyNormalized",
  "district",
  "districtNormalized",
  "databaseMemberCity",
  "databaseMemberProvince",
  "locationConflict",
  "locationDataStatus",
] as const;

// Phase 11B — Member Location Review (manual review prep for Map placement).
export const LOCATION_REVIEW_COLUMNS = [
  "profileId",
  "displayName",
  "memberStatus",
  "province",
  "provinceNormalized",
  "cityOrRegency",
  "cityOrRegencyNormalized",
  "district",
  "districtNormalized",
  "databaseMemberCity",
  "databaseMemberProvince",
  "coordinatesAvailable",
  "linkedSourceAvailable",
  "missingLocationReason",
  "locationConflict",
  "locationDataStatus",
  "recommendedManualReviewCategory",
] as const;

// Phase 11B — Account & Profile Coverage (signed users vs profiles).
// Deterministic id linkage only (clerkUserId / profileId) — never by name.
export const ACCOUNT_COVERAGE_COLUMNS = [
  "accountReference",
  "hasProfile",
  "profileReference",
  "profileStatus",
  "profileCreatedAt",
  "lastSignedInAt",
  "appLastOpenedAt",
  "linkageStatus",
  "missingProfileReason",
] as const;

export type LocationDataStatus =
  | "complete"
  | "missing_domicile"
  | "missing_coordinates"
  | "raw_text_only"
  | "source_conflict"
  | "unlinked_source";

export const BACKUP_DATASETS: readonly BackupDataset[] = [
  {
    id: "member_database",
    label: "Database Member",
    slug: "member-database",
    description: "Data member PLP hasil import (tanpa raw spreadsheet).",
    columns: MEMBER_DATABASE_COLUMNS,
  },
  {
    id: "signed_users",
    label: "Signed Users",
    slug: "signed-users",
    description: "Akun Clerk yang sudah pernah login/open app (dedupe per user).",
    columns: SIGNED_USER_COLUMNS,
  },
  {
    id: "profiles",
    label: "Profiles",
    slug: "profiles",
    description: "Profil akun member yang sudah login.",
    columns: PROFILE_COLUMNS,
  },
  {
    id: "rooms",
    label: "Rooms / Tournaments",
    slug: "rooms",
    description: "Ringkasan room & turnamen beserta jumlah peserta.",
    columns: ROOM_COLUMNS,
  },
  {
    id: "participants",
    label: "Participants",
    slug: "participants",
    description: "Roster peserta per room (snapshot).",
    columns: PARTICIPANT_COLUMNS,
  },
  {
    id: "claims",
    label: "Member Claims",
    slug: "claims",
    description: "Riwayat klaim member untuk audit.",
    columns: CLAIM_COLUMNS,
  },
  {
    id: "audit_logs",
    label: "Audit Logs",
    slug: "audit-logs",
    description: "Log aksi admin (tanpa dump before/after).",
    columns: AUDIT_LOG_COLUMNS,
  },
  {
    id: "push_summary",
    label: "Push Summary",
    slug: "push-summary",
    description: "Ringkasan langganan push per user (tanpa endpoint/secret).",
    columns: PUSH_SUMMARY_COLUMNS,
  },
  {
    id: "verified_member_profiles",
    label: "Verified Member Profiles",
    slug: "verified-members",
    description: "Member terverifikasi dengan data domisili siap-peta.",
    columns: VERIFIED_MEMBER_COLUMNS,
  },
  {
    id: "member_location_review",
    label: "Member Location Review",
    slug: "verified-member-location-review",
    description: "Tinjauan kelengkapan domisili member terverifikasi.",
    columns: LOCATION_REVIEW_COLUMNS,
  },
  {
    id: "account_profile_coverage",
    label: "Account & Profile Coverage",
    slug: "account-profile-coverage",
    description: "Rekonsiliasi akun login vs profil PLP.",
    columns: ACCOUNT_COVERAGE_COLUMNS,
  },
];

export function getBackupDataset(id: BackupType): BackupDataset | undefined {
  return BACKUP_DATASETS.find((d) => d.id === id);
}

// ---------------------------------------------------------------------------
// Filename
// ---------------------------------------------------------------------------

/** plp-backup-{slug}-YYYY-MM-DD.csv (UTC date). */
export function buildBackupFilename(backupType: BackupType, date: Date): string {
  const slug = getBackupDataset(backupType)?.slug ?? backupType.replace(/_/g, "-");
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `plp-backup-${slug}-${yyyy}-${mm}-${dd}.csv`;
}

// ---------------------------------------------------------------------------
// Shaping (privacy whitelist applied here)
// ---------------------------------------------------------------------------

type AnyRow = Record<string, unknown>;

/** Return a new object with ONLY the whitelisted keys. Missing keys map
 *  to `undefined` (CSV renders empty). Everything else is dropped — this
 *  is the core guarantee that secrets never leave Convex. */
export function pickColumns(row: AnyRow, columns: readonly string[]): AnyRow {
  const out: AnyRow = {};
  for (const c of columns) out[c] = row[c];
  return out;
}

export function shapeMemberDatabaseBackupRow(row: AnyRow): AnyRow {
  return pickColumns(row, MEMBER_DATABASE_COLUMNS);
}

export function shapeSignedUserBackupRow(row: AnyRow): AnyRow {
  return pickColumns({ ...row, signedUserId: row._id }, SIGNED_USER_COLUMNS);
}

export function shapeProfileBackupRow(row: AnyRow): AnyRow {
  return pickColumns(
    {
      ...row,
      profileId: row._id,
      mlbbId: row.mlbbId ?? row.mobileLegendId,
      mlbbServerId: row.mlbbServerId ?? row.mlbbServer,
    },
    PROFILE_COLUMNS,
  );
}

export function shapeRoomBackupRow(
  row: AnyRow,
  counts: { participantCount: number; teamCount: number },
): AnyRow {
  return pickColumns(
    {
      ...row,
      roomId: row._id,
      participantCount: counts.participantCount,
      teamCount: counts.teamCount,
    },
    ROOM_COLUMNS,
  );
}

export function shapeParticipantBackupRow(row: AnyRow): AnyRow {
  return pickColumns({ ...row, participantId: row._id }, PARTICIPANT_COLUMNS);
}

export function shapeClaimBackupRow(row: AnyRow): AnyRow {
  return pickColumns({ ...row, claimId: row._id }, CLAIM_COLUMNS);
}

export function shapeAuditLogBackupRow(row: AnyRow): AnyRow {
  return pickColumns({ ...row, auditId: row._id }, AUDIT_LOG_COLUMNS);
}

// ---------------------------------------------------------------------------
// Push subscription summary (aggregate — never per-subscription secrets)
// ---------------------------------------------------------------------------

export interface PushSubscriptionLike {
  clerkUserId: string;
  isActive?: boolean;
  lastSeenAt?: number;
  createdAt?: number;
  updatedAt?: number;
  // endpoint / p256dh / auth may be present on input but are NEVER emitted.
  [key: string]: unknown;
}

export interface PushSummaryRow {
  clerkUserId: string;
  activeSubscriptionCount: number;
  inactiveSubscriptionCount: number;
  lastSeenAt: number;
  createdAt: number;
  updatedAt: number;
}

/** Aggregate push subscriptions by clerkUserId into a safe summary.
 *  A missing `isActive` is treated as active (subscriptions default to
 *  active). Output is built field-by-field so endpoint/p256dh/auth can
 *  never leak. */
export function summarizePushSubscriptions(
  subs: readonly PushSubscriptionLike[],
): PushSummaryRow[] {
  const byUser = new Map<string, PushSummaryRow>();
  for (const sub of subs) {
    const key = sub.clerkUserId;
    if (!key) continue;
    const active = sub.isActive !== false;
    const lastSeen = typeof sub.lastSeenAt === "number" ? sub.lastSeenAt : 0;
    const created = typeof sub.createdAt === "number" ? sub.createdAt : lastSeen;
    const updated = typeof sub.updatedAt === "number" ? sub.updatedAt : lastSeen;

    const existing = byUser.get(key);
    if (!existing) {
      byUser.set(key, {
        clerkUserId: key,
        activeSubscriptionCount: active ? 1 : 0,
        inactiveSubscriptionCount: active ? 0 : 1,
        lastSeenAt: lastSeen,
        createdAt: created,
        updatedAt: updated,
      });
      continue;
    }
    if (active) existing.activeSubscriptionCount += 1;
    else existing.inactiveSubscriptionCount += 1;
    existing.lastSeenAt = Math.max(existing.lastSeenAt, lastSeen);
    existing.createdAt = Math.min(existing.createdAt, created);
    existing.updatedAt = Math.max(existing.updatedAt, updated);
  }
  return [...byUser.values()];
}

// ---------------------------------------------------------------------------
// Phase 11B — Canonical verified member profile
// ---------------------------------------------------------------------------

export const VERIFIED_MEMBER_STATUS = "verified_member";

/** Canonical verified filter: memberStatus === "verified_member" AND not
 *  moderation-blocked. Never counts pending/rejected/banned as verified. */
export function isVerifiedProfile(profile: AnyRow): boolean {
  return (
    profile.memberStatus === VERIFIED_MEMBER_STATUS &&
    profile.moderationStatus !== "blocked"
  );
}

export interface VerifiedMemberEnrichment {
  linkedDatabaseMemberId?: string;
  linkedSignedUserReference?: string;
  latestClaimStatus?: string;
  latestClaimUpdatedAt?: number;
  databaseMemberCity?: string;
  databaseMemberProvince?: string;
  locationConflict?: boolean;
  locationDataStatus?: LocationDataStatus;
}

/** One row per canonical verified profile — dedupe by profileId so a
 *  duplicate/joined profile can never yield duplicate verified rows. */
export function buildVerifiedMemberBackupRows(
  profiles: readonly AnyRow[],
  enrich: (profile: AnyRow) => VerifiedMemberEnrichment | undefined,
): AnyRow[] {
  const seen = new Set<string>();
  const rows: AnyRow[] = [];
  for (const profile of profiles) {
    if (!isVerifiedProfile(profile)) continue;
    const id = String(profile._id ?? profile.profileId ?? "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const e = enrich(profile) ?? {};
    rows.push(
      pickColumns(
        {
          ...profile,
          profileId: id,
          mlbbId: profile.mlbbId ?? profile.mobileLegendId,
          mlbbServerId: profile.mlbbServerId ?? profile.mlbbServer,
          isVerified: true,
          verifiedAt: profile.verifiedAt ?? profile.approvedAt ?? profile.updatedAt,
          linkedDatabaseMemberId: e.linkedDatabaseMemberId,
          linkedSignedUserReference: e.linkedSignedUserReference,
          latestClaimStatus: e.latestClaimStatus,
          latestClaimUpdatedAt: e.latestClaimUpdatedAt,
          databaseMemberCity: e.databaseMemberCity,
          databaseMemberProvince: e.databaseMemberProvince,
          locationConflict: e.locationConflict,
          locationDataStatus: e.locationDataStatus,
        },
        VERIFIED_MEMBER_COLUMNS,
      ),
    );
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Phase 11B — Location data status + manual review category
// ---------------------------------------------------------------------------

export function classifyLocationDataStatus(input: {
  hasProfileDomicile: boolean;
  hasProfileNormalized: boolean;
  hasCoordinates: boolean;
  hasLinkedSource: boolean;
  sourceConflict: boolean;
}): LocationDataStatus {
  if (input.sourceConflict) return "source_conflict";
  if (!input.hasProfileDomicile) {
    return input.hasLinkedSource ? "missing_domicile" : "unlinked_source";
  }
  if (!input.hasProfileNormalized) return "raw_text_only";
  if (!input.hasCoordinates) return "missing_coordinates";
  return "complete";
}

const MANUAL_REVIEW_CATEGORY: Record<LocationDataStatus, string> = {
  complete: "Data lengkap — siap tinjauan peta",
  missing_domicile: "Perlu melengkapi domisili",
  missing_coordinates: "Perlu menentukan titik koordinat",
  raw_text_only: "Perlu normalisasi teks domisili",
  source_conflict: "Perlu rekonsiliasi sumber data",
  unlinked_source: "Perlu identifikasi akun / sumber",
};

export function recommendManualReviewCategory(status: LocationDataStatus): string {
  return MANUAL_REVIEW_CATEGORY[status];
}

export interface LocationReviewEnrichment {
  linkedDatabaseMemberId?: string;
  databaseMemberCity?: string;
  databaseMemberProvince?: string;
  hasCoordinates?: boolean;
  locationConflict?: boolean;
  locationDataStatus?: LocationDataStatus;
}

/** Location review row: coordinates are NEVER fabricated — the review flags
 *  what is missing and recommends a manual category. */
export function shapeMemberLocationReviewRow(
  profile: AnyRow,
  enrichment: LocationReviewEnrichment = {},
): AnyRow {
  const id = String(profile._id ?? profile.profileId ?? "");
  const hasProfileDomicile = Boolean(
    profile.province || profile.cityOrRegency || profile.district,
  );
  const hasProfileNormalized = Boolean(
    profile.provinceNormalized ||
      profile.cityOrRegencyNormalized ||
      profile.districtNormalized ||
      enrichment.databaseMemberCity ||
      enrichment.databaseMemberProvince,
  );
  const status =
    enrichment.locationDataStatus ??
    classifyLocationDataStatus({
      hasProfileDomicile,
      hasProfileNormalized,
      hasCoordinates: Boolean(enrichment.hasCoordinates),
      hasLinkedSource: Boolean(enrichment.linkedDatabaseMemberId),
      sourceConflict: Boolean(enrichment.locationConflict),
    });
  return pickColumns(
    {
      profileId: id,
      displayName: profile.displayName ?? profile.ingameNicknameDisplay ?? profile.ingameNickname,
      memberStatus: profile.memberStatus,
      province: profile.province,
      provinceNormalized: profile.provinceNormalized,
      cityOrRegency: profile.cityOrRegency,
      cityOrRegencyNormalized: profile.cityOrRegencyNormalized,
      district: profile.district,
      districtNormalized: profile.districtNormalized,
      databaseMemberCity: enrichment.databaseMemberCity,
      databaseMemberProvince: enrichment.databaseMemberProvince,
      coordinatesAvailable: Boolean(enrichment.hasCoordinates),
      linkedSourceAvailable: Boolean(enrichment.linkedDatabaseMemberId),
      missingLocationReason:
        status === "unlinked_source"
          ? "Belum ada tautan akun/sumber"
          : status === "missing_domicile"
            ? "Domisili belum diisi"
            : status === "missing_coordinates"
              ? "Titik koordinat belum ditentukan"
              : undefined,
      locationConflict: enrichment.locationConflict,
      locationDataStatus: status,
      recommendedManualReviewCategory: recommendManualReviewCategory(status),
    },
    LOCATION_REVIEW_COLUMNS,
  );
}

// ---------------------------------------------------------------------------
// Phase 11B — Account & Profile Coverage (deterministic id linkage only)
// ---------------------------------------------------------------------------

/** One row per signed account, linked to a profile ONLY by clerkUserId /
 *  profileId — identical display names are never conflated (no name joins). */
export function buildAccountProfileCoverageRows(
  signedUsers: readonly AnyRow[],
  profilesById: ReadonlyMap<string, AnyRow>,
  profilesByClerkUserId: ReadonlyMap<string, AnyRow>,
): AnyRow[] {
  return signedUsers.map((user) => {
    const accountReference = String(user.clerkUserId ?? user._id ?? "");
    const profile: AnyRow | undefined =
      profilesById.get(String(user.profileId ?? "")) ??
      profilesByClerkUserId.get(accountReference);
    const hasProfile = profile !== undefined;
    const row: AnyRow = {
      accountReference,
      hasProfile,
      profileReference: hasProfile ? String(profile._id ?? profile.profileId ?? "") : undefined,
      profileStatus: hasProfile ? String(profile.memberStatus ?? "") : undefined,
      profileCreatedAt: hasProfile ? (profile.createdAt as number) : undefined,
      lastSignedInAt: user.lastSeenAt as number | undefined,
      appLastOpenedAt: user.appLastOpenedAt as number | undefined,
      linkageStatus: hasProfile ? "linked" : "unlinked",
      missingProfileReason: hasProfile
        ? undefined
        : "Akun belum memiliki profil PLP (belum dibuat / tidak ditemukan).",
    };
    return pickColumns(row, ACCOUNT_COVERAGE_COLUMNS);
  });
}

// ---------------------------------------------------------------------------
// Phase 11B — Consolidation filenames (date + time, UTC)
// ---------------------------------------------------------------------------

/** plp-{slug}-YYYY-MM-DD-HHmm.csv (UTC). Consolidation exports use a richer
 *  timestamp so repeated daily runs never overwrite each other. */
export function buildConsolidationBackupFilename(backupType: BackupType, date: Date): string {
  const slug = getBackupDataset(backupType)?.slug ?? backupType.replace(/_/g, "-");
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const min = String(date.getUTCMinutes()).padStart(2, "0");
  return `plp-${slug}-${yyyy}-${mm}-${dd}-${hh}${min}.csv`;
}
