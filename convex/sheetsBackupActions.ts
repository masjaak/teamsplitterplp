"use node";
// Phase 11B — Google Sheets snapshot export (action layer).
//
// ONE-WAY ONLY: Convex → Google Sheets. No import-back, no two-way sync,
// no background sync, no overwrite of existing tabs (a fresh tab is
// created per export). Convex stays the source of truth.
//
// Uses the Convex action runtime's Web Crypto + fetch (same as auth.ts):
// a service-account JWT (RS256 via crypto.subtle) mints an access token,
// creates a new sheet tab, and writes the SAFE backup matrix (same
// whitelist as the CSV export).
//
// Secrets (private key, access token, raw spreadsheet id) NEVER leave
// this action: the result returns only a masked id + the new tab title.

import { ConvexError, v } from "convex/values";
import { action } from "./_generated/server";
import { api } from "./_generated/api";
import {
  resolveServiceAccount,
  buildSheetTitle,
  buildSheetValues,
  maskSpreadsheetId,
  type ServiceAccount,
} from "../src/lib/sheets-backup";
import { BACKUP_DATASETS } from "../src/lib/backup-export";
import { isExternalSideEffectsEnabled } from "./lib/runtimeEnvironment";

const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";

// The Convex action runtime exposes Web Crypto + fetch + atob/btoa +
// TextEncoder globally, but the convex tsconfig (lib: ESNext, no DOM)
// lacks their typings — declare minimal module-scoped signatures (same
// approach as convex/auth.ts). Runtime is unaffected.
type CryptoKeyLike = unknown;
declare const crypto: {
  subtle: {
    importKey(
      format: string,
      keyData: Uint8Array,
      algorithm: { name: string; hash: string },
      extractable: boolean,
      keyUsages: string[],
    ): Promise<CryptoKeyLike>;
    sign(algorithm: string, key: CryptoKeyLike, data: Uint8Array): Promise<ArrayBuffer>;
  };
};
declare class TextEncoder {
  encode(input: string): Uint8Array;
}
declare function atob(data: string): string;
declare function btoa(data: string): string;
type FetchResponse = {
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<unknown>;
};
declare const fetch: (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<FetchResponse>;

function formEncode(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([k, val]) => `${encodeURIComponent(k)}=${encodeURIComponent(val)}`)
    .join("&");
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function strToBase64Url(s: string): string {
  return bytesToBase64Url(new TextEncoder().encode(s));
}

type BackupExportResult = { rows: Array<Record<string, unknown>>; total: number };

const backupTypeValidator = v.union(
  v.literal("member_database"),
  v.literal("signed_users"),
  v.literal("profiles"),
  v.literal("rooms"),
  v.literal("participants"),
  v.literal("claims"),
  v.literal("audit_logs"),
  v.literal("push_summary"),
);

// Import a PKCS#8 PEM private key as a Web Crypto signing key (RS256).
async function importPrivateKey(pem: string): Promise<CryptoKeyLike> {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/g, "")
    .replace(/-----END [^-]+-----/g, "")
    .replace(/\s+/g, "");
  return crypto.subtle.importKey(
    "pkcs8",
    base64ToBytes(body),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

// Service-account JWT → OAuth2 access token (scope: spreadsheets).
async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = strToBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = strToBase64Url(
    JSON.stringify({
      iss: sa.email,
      scope: SHEETS_SCOPE,
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${claim}`;
  const key = await importPrivateKey(sa.privateKey);
  const sigBuf = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned),
  );
  const assertion = `${unsigned}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: formEncode({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!res.ok) {
    throw new ConvexError("Gagal autentikasi Google service account.");
  }
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) throw new ConvexError("Token Google tidak diterima.");
  return json.access_token;
}

// Create a NEW tab. Never overwrites: on a duplicate-title error we
// append a short numeric suffix and retry (a few attempts).
async function createNewSheetTab(
  token: string,
  spreadsheetId: string,
  baseTitle: string,
): Promise<string> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const title = attempt === 0 ? baseTitle : `${baseTitle}_${attempt + 1}`;
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] }),
      },
    );
    if (res.ok) return title;
    const text = await res.text();
    // Duplicate tab name → try the next suffix; never overwrite.
    if (res.status === 400 && /already exists/i.test(text)) continue;
    throw new ConvexError("Gagal membuat tab baru di Google Sheets.");
  }
  throw new ConvexError("Tab dengan nama itu sudah ada. Coba lagi sebentar.");
}

async function writeValues(
  token: string,
  spreadsheetId: string,
  title: string,
  values: Array<Array<string | number>>,
): Promise<void> {
  const range = `${title}!A1`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ values }),
    },
  );
  if (!res.ok) {
    throw new ConvexError("Gagal menulis data ke Google Sheets.");
  }
}

export const exportBackupToGoogleSheets = action({
  args: { backupType: backupTypeValidator, adminToken: v.string() },
  handler: async (
    ctx,
    { backupType, adminToken },
  ): Promise<{
    ok: true;
    backupType: string;
    rowCount: number;
    spreadsheetIdMasked: string;
    sheetTitle: string;
  }> => {
    const dataset = BACKUP_DATASETS.find((d) => d.id === backupType);
    if (!dataset) throw new ConvexError("Jenis backup tidak dikenal.");

    // Config check first (don't run if Sheets isn't set up).
    // Admin gate + safe rows FIRST (export query runs requireAdmin), so a
    // non-admin is rejected before learning anything about config state.
    // Map a backup type to its admin-gated export query (reused from 11A);
    // built inside the handler so the module has no top-level api refs.
    const exportRefByType = {
      member_database: api.backups.exportMemberDatabaseBackup,
      signed_users: api.backups.exportSignedUsersBackup,
      profiles: api.backups.exportProfilesBackup,
      rooms: api.backups.exportRoomsBackup,
      participants: api.backups.exportParticipantsBackup,
      claims: api.backups.exportClaimsBackup,
      audit_logs: api.backups.exportAuditLogsBackup,
      push_summary: api.backups.exportPushSummaryBackup,
    } as const;
    const data = (await ctx.runQuery(
      exportRefByType[backupType as keyof typeof exportRefByType],
      {
        adminToken,
      },
    )) as BackupExportResult;

    if (!isExternalSideEffectsEnabled()) {
      throw new ConvexError("Google Sheets export is disabled outside verified production.");
    }

    // Then verify Sheets is configured (don't run the write if not set up).
    const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
    const sa = resolveServiceAccount({
      GOOGLE_SERVICE_ACCOUNT_EMAIL: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY,
      GOOGLE_SERVICE_ACCOUNT_JSON: process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
    });
    if (!spreadsheetId || !sa) {
      throw new ConvexError("Google Sheets belum dikonfigurasi.");
    }

    const spreadsheetIdMasked = maskSpreadsheetId(spreadsheetId);
    const title = buildSheetTitle(backupType, new Date());

    try {
      const token = await getAccessToken(sa);
      const sheetTitle = await createNewSheetTab(token, spreadsheetId, title);
      const values = buildSheetValues({
        datasetLabel: dataset.label,
        columns: dataset.columns,
        rows: data.rows,
        exportedAtIso: new Date().toISOString(),
      });
      await writeValues(token, spreadsheetId, sheetTitle, values);

      await ctx.runMutation(api.sheetsBackup.recordSheetsBackupExport, {
        adminToken,
        backupType,
        rowCount: data.total,
        sheetTitle,
        spreadsheetIdMasked,
        status: "created",
      });

      return { ok: true, backupType, rowCount: data.total, spreadsheetIdMasked, sheetTitle };
    } catch (e) {
      // Best-effort failure log (admin already verified above).
      try {
        await ctx.runMutation(api.sheetsBackup.recordSheetsBackupExport, {
          adminToken,
          backupType,
          rowCount: 0,
          sheetTitle: title,
          spreadsheetIdMasked,
          status: "failed",
          errorMessage:
            e instanceof ConvexError ? String(e.data).slice(0, 300) : "Google Sheets export gagal",
        });
      } catch {
        /* ignore secondary error */
      }
      if (e instanceof ConvexError) throw e;
      throw new ConvexError("Google Sheets export gagal, pak. Cek konfigurasi service account.");
    }
  },
});
