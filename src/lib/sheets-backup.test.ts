// Phase 11B — TDD for Google Sheets snapshot pure helpers.
//
// All the SAFE, testable logic lives here (no network, no Node crypto):
//   - config status (booleans + masked id only — never raw secrets)
//   - service-account resolution from split env or JSON
//   - private-key newline normalization
//   - sheet tab title
//   - the 2D value matrix written to Sheets (reuses the CSV whitelist)
//
// The actual Google API calls (JWT sign + token + write) live in the
// "use node" action and are NOT exercised here (mocked/manual).

import { describe, it, expect } from "vitest";
import {
  getSheetsConfigStatus,
  resolveServiceAccount,
  normalizePrivateKey,
  maskSpreadsheetId,
  buildSheetTitle,
  buildSheetValues,
} from "./sheets-backup";
import { MEMBER_DATABASE_COLUMNS, PUSH_SUMMARY_COLUMNS } from "./backup-export";

describe("getSheetsConfigStatus", () => {
  it("missing env → configured false", () => {
    const s = getSheetsConfigStatus({});
    expect(s.configured).toBe(false);
    expect(s.hasSpreadsheetId).toBe(false);
    expect(s.hasServiceAccountEmail).toBe(false);
    expect(s.hasPrivateKey).toBe(false);
    expect(s.spreadsheetIdMasked).toBeUndefined();
  });

  it("all split env present → configured true", () => {
    const s = getSheetsConfigStatus({
      GOOGLE_SHEETS_SPREADSHEET_ID: "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789",
      GOOGLE_SERVICE_ACCOUNT_EMAIL: "sa@proj.iam.gserviceaccount.com",
      GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY:
        "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----",
    });
    expect(s.configured).toBe(true);
    expect(s.hasSpreadsheetId).toBe(true);
    expect(s.hasServiceAccountEmail).toBe(true);
    expect(s.hasPrivateKey).toBe(true);
    expect(s.spreadsheetIdMasked).toBeTruthy();
  });

  it("JSON env present → configured true", () => {
    const json = JSON.stringify({
      client_email: "sa@proj.iam.gserviceaccount.com",
      private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
    });
    const s = getSheetsConfigStatus({
      GOOGLE_SHEETS_SPREADSHEET_ID: "sheet123456789",
      GOOGLE_SERVICE_ACCOUNT_JSON: json,
    });
    expect(s.configured).toBe(true);
    expect(s.hasServiceAccountEmail).toBe(true);
    expect(s.hasPrivateKey).toBe(true);
  });

  it("returns booleans + masked id only — never raw secret values", () => {
    const s = getSheetsConfigStatus({
      GOOGLE_SHEETS_SPREADSHEET_ID: "SECRETSPREADSHEETID9999",
      GOOGLE_SERVICE_ACCOUNT_EMAIL: "sa@proj.iam.gserviceaccount.com",
      GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "SUPER_SECRET_KEY_MATERIAL",
    });
    const blob = JSON.stringify(s);
    expect(blob).not.toContain("SUPER_SECRET_KEY_MATERIAL");
    expect(blob).not.toContain("sa@proj.iam.gserviceaccount.com");
    expect(blob).not.toContain("SECRETSPREADSHEETID9999"); // only masked form
    // Exactly the safe keys.
    expect(Object.keys(s).sort()).toEqual(
      [
        "configured",
        "hasPrivateKey",
        "hasServiceAccountEmail",
        "hasSpreadsheetId",
        "spreadsheetIdMasked",
      ].sort(),
    );
  });
});

describe("resolveServiceAccount", () => {
  it("reads split env vars", () => {
    const sa = resolveServiceAccount({
      GOOGLE_SERVICE_ACCOUNT_EMAIL: "sa@x.iam.gserviceaccount.com",
      GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY:
        "-----BEGIN PRIVATE KEY-----\\nk\\n-----END PRIVATE KEY-----",
    });
    expect(sa?.email).toBe("sa@x.iam.gserviceaccount.com");
    expect(sa?.privateKey).toContain("BEGIN PRIVATE KEY");
    expect(sa?.privateKey).toContain("\n"); // normalized
  });

  it("reads the JSON env var alternative", () => {
    const sa = resolveServiceAccount({
      GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
        client_email: "sa@y.iam.gserviceaccount.com",
        private_key: "-----BEGIN PRIVATE KEY-----\nk\n-----END PRIVATE KEY-----",
      }),
    });
    expect(sa?.email).toBe("sa@y.iam.gserviceaccount.com");
  });

  it("returns null when incomplete", () => {
    expect(resolveServiceAccount({})).toBeNull();
    expect(resolveServiceAccount({ GOOGLE_SERVICE_ACCOUNT_EMAIL: "x" })).toBeNull();
  });
});

describe("normalizePrivateKey", () => {
  it("turns literal \\n into real newlines", () => {
    expect(normalizePrivateKey("a\\nb\\nc")).toBe("a\nb\nc");
  });
  it("strips surrounding quotes", () => {
    expect(normalizePrivateKey('"a\\nb"')).toBe("a\nb");
  });
});

describe("maskSpreadsheetId", () => {
  it("masks the middle, keeping a hint", () => {
    const m = maskSpreadsheetId("1AbCdEfGhIjKlMnOpQr");
    expect(m).not.toBe("1AbCdEfGhIjKlMnOpQr");
    expect(m.startsWith("1Ab")).toBe(true);
    expect(m.endsWith("pQr")).toBe(true);
  });
  it("fully masks very short ids", () => {
    expect(maskSpreadsheetId("ab")).toBe("••••");
  });
});

describe("buildSheetTitle", () => {
  it("formats {backupType}_{YYYYMMDD_HHmm} in UTC", () => {
    const d = new Date(Date.UTC(2026, 5, 21, 21, 30, 0));
    expect(buildSheetTitle("member_database", d)).toBe("member_database_20260621_2130");
    expect(buildSheetTitle("push_summary", d)).toBe("push_summary_20260621_2130");
  });
  it("only contains safe characters", () => {
    const d = new Date(Date.UTC(2026, 0, 5, 3, 7, 0));
    expect(buildSheetTitle("profiles", d)).toMatch(/^[a-z0-9_]+$/);
  });
});

describe("buildSheetValues", () => {
  const rows = [
    { displayName: "Budi", email: "b@mail.com", status: "unclaimed", rawRow: "SECRET DUMP" },
    { displayName: "Sri", email: "s@mail.com", status: "claimed" },
  ];
  const matrix = buildSheetValues({
    datasetLabel: "Database Member",
    columns: MEMBER_DATABASE_COLUMNS,
    rows,
    exportedAtIso: "2026-06-21T14:30:00.000Z",
  });

  it("starts with metadata rows then a header row matching the columns", () => {
    expect(matrix[0][0]).toBe("PLP Backup Snapshot");
    // header row is the first row equal to the column list
    const headerRow = matrix.find(
      (r) => r.length === MEMBER_DATABASE_COLUMNS.length && r[0] === MEMBER_DATABASE_COLUMNS[0],
    );
    expect(headerRow).toEqual([...MEMBER_DATABASE_COLUMNS]);
  });

  it("includes an exported timestamp + row count in the metadata", () => {
    const flat = matrix.map((r) => r.join("|")).join("\n");
    expect(flat).toContain("2026-06-21T14:30:00.000Z");
    expect(flat).toContain("2"); // rows count
  });

  it("emits only whitelisted columns — rawRow never leaks", () => {
    const flat = JSON.stringify(matrix);
    expect(flat).not.toContain("SECRET DUMP");
    expect(flat).not.toContain("rawRow");
  });

  it("push summary matrix never leaks endpoint/auth/p256dh", () => {
    const m = buildSheetValues({
      datasetLabel: "Push Summary",
      columns: PUSH_SUMMARY_COLUMNS,
      rows: [
        {
          clerkUserId: "u1",
          activeSubscriptionCount: 1,
          endpoint: "https://push/secret",
          auth: "AUTHSECRET",
          p256dh: "KEYSECRET",
        },
      ],
      exportedAtIso: "2026-06-21T14:30:00.000Z",
    });
    const flat = JSON.stringify(m);
    expect(flat).not.toContain("secret");
    expect(flat).not.toContain("AUTHSECRET");
    expect(flat).not.toContain("KEYSECRET");
  });

  it("renders null/undefined cells as empty strings", () => {
    const m = buildSheetValues({
      datasetLabel: "X",
      columns: ["a", "b"],
      rows: [{ a: "x" }],
      exportedAtIso: "t",
    });
    const dataRow = m[m.length - 1];
    expect(dataRow).toEqual(["x", ""]);
  });
});
