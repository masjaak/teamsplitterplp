// Phase 11B — guards for the Google Sheets one-way snapshot export.
//
//  1) Backend functions exist + are admin-gated.
//  2) The export action validates admin and returns NO secrets
//     (no private key / token / raw spreadsheet id — masked only).
//  3) One-way only: no Sheets→Convex import / two-way / overwrite.
//  4) Route wires the Sheets status + action and says "one-way".

import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const statusSrc = readFileSync(resolve(ROOT, "convex/sheetsBackup.ts"), "utf-8");
const actionSrc = readFileSync(resolve(ROOT, "convex/sheetsBackupActions.ts"), "utf-8");
const routeSrc = [
  readFileSync(resolve(ROOT, "src/routes/admin_.backup.tsx"), "utf-8"),
  readFileSync(resolve(ROOT, "src/features/admin/backup/BackupCenterPage.tsx"), "utf-8"),
].join("\n");

describe("convex/sheetsBackup.ts (status + history)", () => {
  it("exports the status query + the history mutation", () => {
    expect(/export const getGoogleSheetsBackupStatus\s*=/.test(statusSrc)).toBe(true);
    expect(/export const recordSheetsBackupExport\s*=/.test(statusSrc)).toBe(true);
  });

  it("both functions require the Backup Center capability", () => {
    const backupGuards =
      statusSrc.match(/requireAdminCapability\(ctx, args\.adminToken, "backup"\)/g) ?? [];
    expect(backupGuards).toHaveLength(2);
    expect(statusSrc).toContain(
      'const { session } = await requireAdminCapability(ctx, args.adminToken, "backup")',
    );
  });

  it("status uses the tested pure helper (no raw env passthrough)", () => {
    expect(statusSrc).toContain("getSheetsConfigStatus");
  });
});

describe("convex/sheetsBackupActions.ts (export action)", () => {
  it("exports the export action", () => {
    expect(/export const exportBackupToGoogleSheets\s*=/.test(actionSrc)).toBe(true);
  });

  it("gates on admin via an admin export query before doing work", () => {
    expect(actionSrc).toContain("ctx.runQuery");
    expect(actionSrc).toContain("adminToken");
  });

  it("returns only a MASKED spreadsheet id — never the raw id, key, or token", () => {
    // The declared result type must expose the masked id, not the raw one.
    expect(actionSrc).toContain("spreadsheetIdMasked");
    // No secret-bearing field names in the returned result shape.
    const resultType = actionSrc.slice(actionSrc.indexOf("): Promise<{"), actionSrc.indexOf("}>"));
    expect(resultType).not.toMatch(/privateKey|access_token|serviceAccount/i);
    expect(resultType).not.toMatch(/spreadsheetId\s*:/); // only the masked variant
  });

  it("is ONE-WAY: write-only (addSheet + values write), no read-back or overwrite", () => {
    // Creates a NEW tab and writes values — never reads from or clears Sheets.
    expect(actionSrc).toContain("addSheet");
    expect(actionSrc).toMatch(/valueInputOption|values\//);
    // No Sheets→Convex read-back (no GET / batchGet on values).
    expect(actionSrc).not.toMatch(/:batchGet|spreadsheets\.values\.get/i);
    expect(actionSrc).not.toMatch(/method:\s*["']GET["']/i);
    // No overwrite/clear of existing tabs.
    expect(actionSrc).not.toMatch(/clearValues|:clear\b/i);
  });
});

describe("/admin/backup route — Sheets wiring", () => {
  it("wires the Sheets status query + export action", () => {
    expect(routeSrc).toContain("anyApi.sheetsBackup.getGoogleSheetsBackupStatus");
    expect(routeSrc).toContain("anyApi.sheetsBackupActions.exportBackupToGoogleSheets");
  });

  it("describes one-way export and not two-way sync", () => {
    expect(routeSrc).toContain("Google Sheets");
    expect(routeSrc).toContain("Tidak ada sync dua arah");
    expect(routeSrc).not.toMatch(/sync dua arah aktif|two-way sync enabled/i);
  });

  it("still keeps CSV export working (Phase 11A untouched)", () => {
    expect(routeSrc).toContain("downloadCsv");
    expect(routeSrc).toContain("anyApi.backups[EXPORT_FN[type]]");
  });

  it("the route file still exists + is registered + stable-guarded", () => {
    expect(existsSync(resolve(ROOT, "src/routes/admin_.backup.tsx"))).toBe(true);
    const guard = readFileSync(resolve(ROOT, "scripts/check-stable-routes.mjs"), "utf-8");
    expect(guard).toContain("admin_.backup.tsx");
  });
});
