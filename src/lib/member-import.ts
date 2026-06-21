// Pure helpers for the Admin "Database Member" import flow.
//
// Phase 1 scope: take spreadsheet rows (parsed elsewhere via xlsx),
// auto-map their columns to PLP member fields, normalize each row,
// detect duplicates, validate, and summarize — plus a small state
// machine that models the import UI. NOTHING here touches Convex, the
// DOM, or the file system, so every rule is unit-testable and
// deterministic. See member-import.test.ts for the contract.

// ---------------------------------------------------------------------------
// Target fields
// ---------------------------------------------------------------------------

export type TargetField =
  | "displayName"
  | "plpUsername"
  | "mlbbNickname"
  | "mlbbId"
  | "role"
  | "mainHero"
  | "ageRange"
  | "rank"
  | "city"
  | "province"
  | "email"
  | "phone"
  | "status";

/** Canonical order — drives the mapping dropdown + preview columns.
 *  Ordered to mirror the community Excel sheet so admins map without
 *  mental translation: Nama Lengkap, Nama Panggilan, Domisili,
 *  No. WhatsApp, ID MLBB, Role, Hero Utama, Range Umur, Email — then the
 *  backward-compat extras (Username PLP alias, Rank, Provinsi, Status). */
export const TARGET_FIELDS: TargetField[] = [
  "displayName",
  "mlbbNickname",
  "city",
  "phone",
  "mlbbId",
  "role",
  "mainHero",
  "ageRange",
  "email",
  "plpUsername",
  "rank",
  "province",
  "status",
];

/** Human labels for the mapping UI — aligned with the community Excel
 *  headers. Internal field names stay unchanged (additive/non-destructive);
 *  only the visible labels follow the sheet. */
export const TARGET_FIELD_LABELS: Record<TargetField, string> = {
  displayName: "Nama Lengkap",
  mlbbNickname: "Nama Panggilan",
  city: "Domisili / Kota",
  phone: "No. WhatsApp",
  mlbbId: "ID MLBB",
  role: "Role",
  mainHero: "Hero Utama",
  ageRange: "Range Umur",
  email: "Email",
  plpUsername: "Username PLP (alias)",
  rank: "Rank",
  province: "Provinsi",
  status: "Status",
};

/** A column maps to a target field or is explicitly ignored. */
export type ColumnTarget = TargetField | "ignore";

/** sourceHeader → target (or "ignore"). */
export type ColumnMapping = Record<string, ColumnTarget>;

// ---------------------------------------------------------------------------
// Sheet matrix → table
// ---------------------------------------------------------------------------

/** Parsed table: detected headers + data rows keyed by header. */
export interface SheetTable {
  headers: string[];
  rows: RawRow[];
}

const isBlankCell = (cell: unknown): boolean =>
  cell === undefined || cell === null || String(cell).trim() === "";

/**
 * Convert a raw sheet matrix (array-of-arrays, as produced by
 * `XLSX.utils.sheet_to_json(sheet, { header: 1 })`) into a header list
 * + row objects. The first non-empty row is the header; blank header
 * cells become "Column N"; fully-empty data rows are dropped. Pure and
 * DOM-free so it's unit-testable.
 */
export function sheetMatrixToTable(matrix: unknown[][]): SheetTable {
  const headerIndex = matrix.findIndex(
    (row) => Array.isArray(row) && row.some((cell) => !isBlankCell(cell)),
  );
  if (headerIndex === -1) return { headers: [], rows: [] };

  const headerRow = matrix[headerIndex] ?? [];
  const headers = headerRow.map((cell, i) =>
    isBlankCell(cell) ? `Column ${i + 1}` : String(cell).trim(),
  );

  const rows: RawRow[] = [];
  for (let r = headerIndex + 1; r < matrix.length; r++) {
    const dataRow = matrix[r] ?? [];
    if (!dataRow.some((cell) => !isBlankCell(cell))) continue; // skip empty
    const obj: RawRow = {};
    headers.forEach((header, i) => {
      const cell = dataRow[i];
      obj[header] = isBlankCell(cell) ? "" : String(cell).trim();
    });
    rows.push(obj);
  }
  return { headers, rows };
}

// ---------------------------------------------------------------------------
// Auto-mapping
// ---------------------------------------------------------------------------

// Keyword tables. Each target lists substrings (lowercased) that, when
// found in a header, vote for that target. Ordering does NOT matter —
// the LONGEST matched keyword across all targets wins, so "id mlbb"
// (mlbbId) beats a hypothetical "mlbb" and "nama lengkap" beats "nama".
const FIELD_KEYWORDS: Record<TargetField, string[]> = {
  mlbbId: ["id mlbb", "id ml", "mlbb id", "ml id", "id mobile legend", "user id", "game id"],
  mlbbNickname: [
    "nama panggilan",
    "panggilan",
    "nickname mlbb",
    "nickname ml",
    "nick mlbb",
    "nick ml",
    "ingame",
    "in-game",
    "in game",
    "nick",
  ],
  plpUsername: ["username plp", "user plp", "plp username", "username", "user name"],
  displayName: ["nama lengkap", "full name", "nama", "name", "member", "peserta"],
  email: ["email", "e-mail", "surel", "mail"],
  phone: [
    "no. whatsapp",
    "no whatsapp",
    "nomor whatsapp",
    "no wa",
    "nomor wa",
    "no. wa",
    "whatsapp",
    "no hp",
    "nomor hp",
    "no telp",
    "phone",
    "telp",
    "hp",
    "wa",
  ],
  province: ["provinsi", "propinsi", "province"],
  city: ["domisili", "kota", "kabupaten", "city", "asal", "daerah"],
  role: ["role", "peran", "posisi"],
  mainHero: ["hero utama", "main hero", "hero andalan", "hero"],
  ageRange: ["range umur", "rentang umur", "range usia", "umur", "usia", "age range", "age"],
  rank: ["rank", "tier", "peringkat"],
  status: ["status", "keterangan"],
};

const lower = (s: string) => s.normalize("NFKC").toLowerCase().trim();

/**
 * Pick the best target for a single header: the target owning the
 * LONGEST keyword that appears as a substring of the header. Returns
 * "ignore" when nothing matches.
 */
function bestTargetForHeader(header: string): ColumnTarget {
  const h = lower(header);
  if (!h) return "ignore";

  let best: ColumnTarget = "ignore";
  let bestLen = 0;
  for (const field of TARGET_FIELDS) {
    for (const kw of FIELD_KEYWORDS[field] ?? []) {
      if (h.includes(kw) && kw.length > bestLen) {
        best = field;
        bestLen = kw.length;
      }
    }
  }
  return best;
}

/**
 * Auto-map a list of source headers to target fields. Two headers that
 * resolve to the same target would be ambiguous, so only the FIRST
 * keeps the target; later collisions fall back to "ignore" (admin can
 * fix in the mapping UI). `status` is never auto-claimed by two
 * columns either.
 */
export function autoMapColumns(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const taken = new Set<TargetField>();
  for (const header of headers) {
    const target = bestTargetForHeader(header);
    if (target !== "ignore" && taken.has(target)) {
      mapping[header] = "ignore";
      continue;
    }
    if (target !== "ignore") taken.add(target);
    mapping[header] = target;
  }
  return mapping;
}

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

export type MemberStatus = "unclaimed" | "claimed" | "needs_review" | "duplicate" | "inactive";

/** A raw spreadsheet row: header → cell value. */
export type RawRow = Record<string, string | number | boolean | null | undefined>;

/** The shape we store per imported member. */
export interface NormalizedMember {
  displayName?: string;
  plpUsername?: string;
  mlbbNickname?: string;
  mlbbId?: string;
  role?: string;
  mainHero?: string;
  ageRange?: string;
  rank?: string;
  city?: string;
  province?: string;
  email?: string;
  phone?: string;
  status: MemberStatus;
  duplicateKey: string | null;
  normalizedSearchText: string;
  rawRow: RawRow;
}

/** Subset of identity/searchable fields used by key + validation helpers. */
export type MemberFields = Partial<
  Pick<
    NormalizedMember,
    | "displayName"
    | "plpUsername"
    | "mlbbNickname"
    | "mlbbId"
    | "role"
    | "mainHero"
    | "ageRange"
    | "rank"
    | "city"
    | "province"
    | "email"
    | "phone"
  >
>;

const cleanString = (v: unknown): string =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** Light phone normalization: digits only, leading 0 → 62 (Indonesia). */
function normalizePhone(v: unknown): string {
  let digits = String(v ?? "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  return digits;
}

const STRONG_ID_FIELDS: (keyof MemberFields)[] = ["email", "mlbbId", "plpUsername", "phone"];
const WEAK_ID_FIELDS: (keyof MemberFields)[] = ["displayName", "mlbbNickname"];

/** Build the lowercase search blob from all human-searchable fields. */
export function buildSearchText(member: MemberFields): string {
  const parts = [
    member.displayName,
    member.plpUsername,
    member.mlbbNickname,
    member.mlbbId,
    member.role,
    member.mainHero,
    member.ageRange,
    member.rank,
    member.city,
    member.province,
    member.email,
    member.phone,
  ].filter((p): p is string => Boolean(p && p.trim()));
  return parts.join(" ").toLowerCase();
}

/**
 * Turn a raw row + column mapping into a normalized member. Pure: no
 * duplicate bookkeeping (that's `classifyImport`'s job) — status is the
 * row's intrinsic status (unclaimed when it has a strong id,
 * needs_review when only weak fields are present).
 */
export function normalizeMemberRow(raw: RawRow, mapping: ColumnMapping): NormalizedMember {
  const fields: MemberFields = {};
  for (const [header, target] of Object.entries(mapping)) {
    if (target === "ignore" || target === "status") continue;
    const rawValue = raw[header];
    if (rawValue === undefined || rawValue === null) continue;

    if (target === "email") {
      const email = cleanString(rawValue).toLowerCase();
      if (email) fields.email = email;
    } else if (target === "phone") {
      const phone = normalizePhone(rawValue);
      if (phone) fields.phone = phone;
    } else {
      const value = cleanString(rawValue);
      if (value) fields[target] = value;
    }
  }

  const member: NormalizedMember = {
    ...fields,
    status: intrinsicStatus(fields),
    duplicateKey: duplicateKey(fields),
    normalizedSearchText: buildSearchText(fields),
    rawRow: raw,
  };
  return member;
}

/** unclaimed when a strong id exists, else needs_review (still valid). */
function intrinsicStatus(fields: MemberFields): MemberStatus {
  const hasStrong = STRONG_ID_FIELDS.some((f) => Boolean(fields[f]));
  return hasStrong ? "unclaimed" : "needs_review";
}

// ---------------------------------------------------------------------------
// Duplicate key
// ---------------------------------------------------------------------------

/**
 * Stable duplicate key with a fixed priority:
 *   1. email  2. mlbbId  3. plpUsername  4. phone
 *   5. displayName + mlbbNickname (weak fallback)
 * Returns null when the row carries no identity at all.
 */
export function duplicateKey(fields: MemberFields): string | null {
  const email = cleanString(fields.email).toLowerCase();
  if (email) return `email:${email}`;

  const mlbbId = cleanString(fields.mlbbId).toLowerCase();
  if (mlbbId) return `mlbbid:${mlbbId}`;

  const plpUsername = cleanString(fields.plpUsername).toLowerCase();
  if (plpUsername) return `plpusername:${plpUsername}`;

  const phone = normalizePhone(fields.phone);
  if (phone) return `phone:${phone}`;

  const name = cleanString(fields.displayName).toLowerCase();
  const nick = cleanString(fields.mlbbNickname).toLowerCase();
  if (name || nick) return `name:${name}|${nick}`;

  return null;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export interface ValidationResult {
  valid: boolean;
  reason?: string;
}

/**
 * A row is useful (valid) when it has at least one identity field —
 * any strong id OR a name/nickname. Pure role/rank/city rows carry no
 * identity and are skipped.
 */
export function validateMemberRow(fields: MemberFields): ValidationResult {
  const hasIdentity = [...STRONG_ID_FIELDS, ...WEAK_ID_FIELDS].some((f) =>
    Boolean(fields[f] && String(fields[f]).trim()),
  );
  if (!hasIdentity) {
    return {
      valid: false,
      reason: "Tidak ada nama, nickname, email, atau ID MLBB.",
    };
  }
  return { valid: true };
}

// ---------------------------------------------------------------------------
// Classification (duplicate bookkeeping across the whole batch)
// ---------------------------------------------------------------------------

export interface ClassifiedRow {
  rowNumber: number; // 1-based, matches preview line numbers
  member: NormalizedMember;
  valid: boolean;
}

/**
 * Normalize + validate every raw row, then resolve duplicates across
 * the batch: the FIRST occurrence of a duplicate key keeps its
 * intrinsic status; later occurrences become "duplicate". Invalid rows
 * never participate in duplicate detection and are flagged valid=false.
 */
export function classifyImport(rawRows: RawRow[], mapping: ColumnMapping): ClassifiedRow[] {
  const seenKeys = new Set<string>();
  return rawRows.map((raw, index) => {
    const member = normalizeMemberRow(raw, mapping);
    const validation = validateMemberRow(member);

    if (!validation.valid) {
      return { rowNumber: index + 1, member, valid: false };
    }

    if (member.duplicateKey) {
      if (seenKeys.has(member.duplicateKey)) {
        member.status = "duplicate";
      } else {
        seenKeys.add(member.duplicateKey);
      }
    }

    return { rowNumber: index + 1, member, valid: true };
  });
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

export interface ImportSummary {
  total: number;
  imported: number; // valid + unclaimed (clean rows = "Berhasil")
  duplicates: number; // valid + duplicate
  needsReview: number; // valid + needs_review
  invalid: number; // valid === false (skipped)
}

/** Partition classified rows into the summary buckets. The four counts
 *  always sum to `total`. */
export function summarizeImport(rows: ClassifiedRow[]): ImportSummary {
  const summary: ImportSummary = {
    total: rows.length,
    imported: 0,
    duplicates: 0,
    needsReview: 0,
    invalid: 0,
  };
  for (const row of rows) {
    if (!row.valid) {
      summary.invalid += 1;
    } else if (row.member.status === "duplicate") {
      summary.duplicates += 1;
    } else if (row.member.status === "needs_review") {
      summary.needsReview += 1;
    } else {
      summary.imported += 1;
    }
  }
  return summary;
}

// ---------------------------------------------------------------------------
// State machine — models the import UI.
//
//   states:  idle → file_selected → parsed → mapping → preview
//                 → importing → imported   (and any → error / reset)
//
//   guards (enforced by allowed transitions below):
//     - cannot import before parse + mapping + preview
//     - parse / import failures route to `error`
//     - `reset` always returns to `idle`
// ---------------------------------------------------------------------------

export type ImportState =
  | "idle"
  | "file_selected"
  | "parsed"
  | "mapping"
  | "preview"
  | "importing"
  | "imported"
  | "error";

export type ImportEvent =
  | { type: "select_file" }
  | { type: "parse_success" }
  | { type: "parse_failed" }
  | { type: "update_mapping" }
  | { type: "preview_rows" }
  | { type: "confirm_import" }
  | { type: "import_success" }
  | { type: "import_failed" }
  | { type: "reset" };

export type TransitionResult =
  | { ok: true; state: ImportState }
  | { ok: false; state: ImportState; reason: string };

// Explicit transition table. Anything not listed here is rejected.
const TRANSITIONS: Record<ImportState, Partial<Record<ImportEvent["type"], ImportState>>> = {
  idle: { select_file: "file_selected" },
  file_selected: {
    select_file: "file_selected",
    parse_success: "parsed",
    parse_failed: "error",
  },
  parsed: { update_mapping: "mapping", select_file: "file_selected" },
  mapping: { update_mapping: "mapping", preview_rows: "preview" },
  preview: {
    confirm_import: "importing",
    update_mapping: "mapping",
  },
  importing: { import_success: "imported", import_failed: "error" },
  imported: {},
  error: { select_file: "file_selected" },
};

/**
 * Pure transition. `reset` is allowed from every state. Invalid
 * (state, event) pairs are rejected and the current state is kept.
 */
export function importTransition(state: ImportState, event: ImportEvent): TransitionResult {
  if (event.type === "reset") return { ok: true, state: "idle" };

  const next = TRANSITIONS[state]?.[event.type];
  if (!next) {
    return {
      ok: false,
      state,
      reason: `Transition "${event.type}" tidak valid dari state "${state}".`,
    };
  }
  return { ok: true, state: next };
}
