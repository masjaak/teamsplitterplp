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
  | "push_summary";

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
  return pickColumns({ ...row, profileId: row._id }, PROFILE_COLUMNS);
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
