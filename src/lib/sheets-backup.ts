// Phase 11B — Google Sheets snapshot pure helpers (no Convex/DOM/network).
//
// One-way export only (Convex → Sheets). This module holds the SAFE,
// testable logic; the actual Google API calls (JWT sign, token, write)
// live in the "use node" action convex/sheetsBackupActions.ts.
//
// Privacy: config status returns booleans + a MASKED spreadsheet id only
// — never the raw id, email, or private key. The value matrix reuses the
// CSV column whitelist (src/lib/backup-export) so no secret field can be
// written to a sheet.

// ---------------------------------------------------------------------------
// Env / config
// ---------------------------------------------------------------------------

export interface SheetsEnvLike {
  GOOGLE_SHEETS_SPREADSHEET_ID?: string;
  GOOGLE_SERVICE_ACCOUNT_EMAIL?: string;
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?: string;
  GOOGLE_SERVICE_ACCOUNT_JSON?: string;
}

export interface SheetsConfigStatus {
  configured: boolean;
  hasSpreadsheetId: boolean;
  hasServiceAccountEmail: boolean;
  hasPrivateKey: boolean;
  /** Masked hint only — NOT the raw spreadsheet id. */
  spreadsheetIdMasked?: string;
}

export interface ServiceAccount {
  email: string;
  privateKey: string;
}

const present = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/** Normalize a PEM private key from an env var: strip surrounding quotes
 *  and turn literal `\n` sequences into real newlines (env stores keys on
 *  one line). */
export function normalizePrivateKey(key: string): string {
  let k = key.trim();
  if (k.startsWith('"') && k.endsWith('"')) k = k.slice(1, -1);
  return k.replace(/\\n/g, "\n");
}

/** Resolve the service account from either split env vars or a JSON blob.
 *  Returns null if email or private key is missing. */
export function resolveServiceAccount(env: SheetsEnvLike): ServiceAccount | null {
  if (present(env.GOOGLE_SERVICE_ACCOUNT_JSON)) {
    try {
      const parsed = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON) as {
        client_email?: string;
        private_key?: string;
      };
      if (present(parsed.client_email) && present(parsed.private_key)) {
        return {
          email: parsed.client_email.trim(),
          privateKey: normalizePrivateKey(parsed.private_key),
        };
      }
    } catch {
      /* fall through to split vars */
    }
  }
  if (
    present(env.GOOGLE_SERVICE_ACCOUNT_EMAIL) &&
    present(env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY)
  ) {
    return {
      email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL.trim(),
      privateKey: normalizePrivateKey(env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY),
    };
  }
  return null;
}

/** Mask a spreadsheet id: keep first/last 3 chars, mask the middle. Short
 *  ids are fully masked. The raw id is never returned to the client. */
export function maskSpreadsheetId(id: string): string {
  const s = id.trim();
  if (s.length <= 6) return "••••";
  return `${s.slice(0, 3)}…${s.slice(-3)}`;
}

/** Safe config status — booleans + masked id only. */
export function getSheetsConfigStatus(env: SheetsEnvLike): SheetsConfigStatus {
  const hasSpreadsheetId = present(env.GOOGLE_SHEETS_SPREADSHEET_ID);
  const sa = resolveServiceAccount(env);
  const hasServiceAccountEmail = !!sa && present(sa.email);
  const hasPrivateKey = !!sa && present(sa.privateKey);
  return {
    configured: hasSpreadsheetId && hasServiceAccountEmail && hasPrivateKey,
    hasSpreadsheetId,
    hasServiceAccountEmail,
    hasPrivateKey,
    spreadsheetIdMasked: hasSpreadsheetId
      ? maskSpreadsheetId(env.GOOGLE_SHEETS_SPREADSHEET_ID as string)
      : undefined,
  };
}

// ---------------------------------------------------------------------------
// Sheet title + value matrix
// ---------------------------------------------------------------------------

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Tab name: {backupType}_{YYYYMMDD_HHmm} (UTC). Safe chars only. */
export function buildSheetTitle(backupType: string, date: Date): string {
  const y = date.getUTCFullYear();
  const m = pad(date.getUTCMonth() + 1);
  const d = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mm = pad(date.getUTCMinutes());
  const safeType = backupType.replace(/[^a-z0-9_]/gi, "_").toLowerCase();
  return `${safeType}_${y}${m}${d}_${hh}${mm}`;
}

function cell(v: unknown): string | number {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return v;
  return String(v);
}

export interface BuildSheetValuesParams {
  datasetLabel: string;
  columns: readonly string[];
  rows: Array<Record<string, unknown>>;
  exportedAtIso: string;
  source?: string;
}

/**
 * Build the 2D matrix written to the sheet: metadata rows, a blank
 * spacer, the header row (= the column whitelist), then one row per
 * record projected onto ONLY those columns. Any non-whitelisted field
 * (rawRow, push endpoint/auth, audit before/after) is dropped here.
 */
export function buildSheetValues(params: BuildSheetValuesParams): Array<Array<string | number>> {
  const { datasetLabel, columns, rows, exportedAtIso } = params;
  const source = params.source ?? "Convex (read-only snapshot, one-way)";
  const matrix: Array<Array<string | number>> = [
    ["PLP Backup Snapshot", datasetLabel],
    ["Exported (UTC)", exportedAtIso],
    ["Source", source],
    ["Rows", rows.length],
    [],
    [...columns],
  ];
  for (const row of rows) {
    matrix.push(columns.map((c) => cell(row[c])));
  }
  return matrix;
}
