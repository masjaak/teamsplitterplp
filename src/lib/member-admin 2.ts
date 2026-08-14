// Phase 3 — pure admin helpers for Database Member operations:
//   - CSV export (escaping, column projection, filename)
//   - duplicate grouping (exact shared keys, priority-deduped)
//   - row-edit normalization (trim, lowercase email, rebuild
//     duplicateKey + normalizedSearchText)
//
// All pure (no Convex/DOM). The admin route consumes these for the
// Export and Duplicate Resolver tabs; the Convex write path re-derives
// duplicateKey/searchText inline for defense-in-depth. Reuses the
// canonical key/search logic from member-import so Phase 1 and Phase 3
// agree on what a duplicate is.

import {
  duplicateKey,
  buildSearchText,
  type MemberStatus,
  type MemberFields,
} from "./member-import";
import { safeCsvCell } from "./securityText";

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Admin backup export columns (incl. email/phone — admin-only export). */
export const EXPORT_COLUMNS = [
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
  "importId",
  "rowNumber",
  "duplicateKey",
  "matchedClerkUserId",
  "matchedProfileId",
  "createdAt",
  "updatedAt",
] as const;

export type ExportColumn = (typeof EXPORT_COLUMNS)[number];

/** RFC-4180-style field escape: quote when the value contains a comma,
 *  quote, CR or LF; double embedded quotes. null/undefined → "". */
export function escapeCsvField(value: unknown): string {
  return safeCsvCell(value);
}

/** Build a CSV string: header row + one row per record. CRLF line
 *  endings (Excel-friendly). Only the given columns are emitted, in
 *  order; missing fields become empty cells. */
export function toCsv(rows: Array<Record<string, unknown>>, columns: readonly string[]): string {
  const header = columns.map(escapeCsvField).join(",");
  const body = rows.map((row) => columns.map((c) => escapeCsvField(row[c])).join(","));
  return [header, ...body].join("\r\n");
}

export type ExportMode = "all" | "filtered" | "import" | "duplicates" | "needs-review";

/** plp-member-database-{mode}-YYYY-MM-DD.csv */
export function buildExportFilename(mode: ExportMode, date: Date): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `plp-member-database-${mode}-${yyyy}-${mm}-${dd}.csv`;
}

// ---------------------------------------------------------------------------
// Duplicate grouping
// ---------------------------------------------------------------------------

export type DuplicateReason = "email" | "mlbbId" | "plpUsername" | "phone";

export interface DuplicateRow {
  id: string;
  displayName?: string;
  plpUsername?: string;
  mlbbNickname?: string;
  mlbbId?: string;
  email?: string;
  phone?: string;
  status: MemberStatus;
  matchedClerkUserId?: string;
}

export interface DuplicateGroup {
  reason: DuplicateReason;
  key: string; // e.g. "email:dup@mail.com"
  rows: DuplicateRow[];
}

const normText = (v: string | undefined): string =>
  (v ?? "").normalize("NFKC").replace(/\s+/g, " ").trim();

const normKey = (v: string | undefined): string => normText(v).toLowerCase();

const normCompactKey = (v: string | undefined): string =>
  normText(v).replace(/\s+/g, "").toLowerCase();

const normPhoneKey = (v: string | undefined): string => {
  let digits = (v ?? "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  return digits;
};

// Priority order: a row joins only its highest-priority shared group.
const DUP_FIELDS: {
  field: keyof DuplicateRow;
  reason: DuplicateReason;
  normalize: (v: string | undefined) => string;
}[] = [
  { field: "email", reason: "email", normalize: normKey },
  { field: "mlbbId", reason: "mlbbId", normalize: normCompactKey },
  { field: "plpUsername", reason: "plpUsername", normalize: normKey },
  { field: "phone", reason: "phone", normalize: normPhoneKey },
];

/**
 * Group rows that share an exact key (email → mlbbId → plpUsername →
 * phone, in priority order). Empty keys are ignored, singletons are not
 * grouped, and a row already placed in a higher-priority group is not
 * reconsidered. Read-only: never mutates row status.
 */
export function groupDuplicateRows(rows: DuplicateRow[]): DuplicateGroup[] {
  const candidates = rows.filter((row) => row.status !== "duplicate" && row.status !== "inactive");
  const assigned = new Set<string>();
  const groups: DuplicateGroup[] = [];

  for (const { field, reason, normalize } of DUP_FIELDS) {
    const buckets = new Map<string, DuplicateRow[]>();
    for (const row of candidates) {
      if (assigned.has(row.id)) continue;
      const value = normalize(row[field] as string | undefined);
      if (!value) continue;
      const bucket = buckets.get(value) ?? [];
      bucket.push(row);
      buckets.set(value, bucket);
    }
    for (const [value, bucket] of buckets) {
      if (bucket.length < 2) continue;
      bucket.forEach((r) => assigned.add(r.id));
      groups.push({ reason, key: `${reason}:${value}`, rows: bucket });
    }
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Row-edit normalization
// ---------------------------------------------------------------------------

const EDITABLE_TEXT_FIELDS = [
  "displayName",
  "plpUsername",
  "mlbbNickname",
  "mlbbId",
  "role",
  "rank",
  "city",
  "province",
] as const;

const VALID_STATUSES: MemberStatus[] = [
  "unclaimed",
  "claimed",
  "needs_review",
  "duplicate",
  "inactive",
];

export interface RowEditInput {
  displayName?: string;
  plpUsername?: string;
  mlbbNickname?: string;
  mlbbId?: string;
  role?: string;
  rank?: string;
  city?: string;
  province?: string;
  email?: string;
  phone?: string;
  status?: MemberStatus;
  note?: string;
}

export interface NormalizedRowEdit {
  fields: RowEditInput;
  duplicateKey: string | null;
  normalizedSearchText: string;
}

const clean = (v: unknown): string =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim();

function normalizePhone(v: unknown): string {
  let digits = String(v ?? "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  return digits;
}

/**
 * Normalize an admin row edit: trim text, lowercase email, light phone
 * normalization, and rebuild `duplicateKey` + `normalizedSearchText`
 * from the result. Restricted fields (importId, rawRow, ids,
 * timestamps) are not part of the input type and are dropped if forced.
 * Never touches rawRow.
 */
export function normalizeRowEdit(input: RowEditInput): NormalizedRowEdit {
  const fields: RowEditInput = {};

  for (const key of EDITABLE_TEXT_FIELDS) {
    if (input[key] !== undefined) {
      const value = clean(input[key]);
      if (value) fields[key] = value;
    }
  }
  if (input.email !== undefined) {
    const email = clean(input.email).toLowerCase();
    if (email) fields.email = email;
  }
  if (input.phone !== undefined) {
    const phone = normalizePhone(input.phone);
    if (phone) fields.phone = phone;
  }
  if (input.status !== undefined && VALID_STATUSES.includes(input.status)) {
    fields.status = input.status;
  }
  if (input.note !== undefined) {
    const note = clean(input.note);
    if (note) fields.note = note;
  }

  const matchFields: MemberFields = {
    displayName: fields.displayName,
    plpUsername: fields.plpUsername,
    mlbbNickname: fields.mlbbNickname,
    mlbbId: fields.mlbbId,
    role: fields.role,
    rank: fields.rank,
    city: fields.city,
    province: fields.province,
    email: fields.email,
    phone: fields.phone,
  };

  return {
    fields,
    duplicateKey: duplicateKey(matchFields),
    normalizedSearchText: buildSearchText(matchFields),
  };
}
