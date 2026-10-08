import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin } from "./test_admin_helpers";

function createTest() {
  return convexTest(schema, convexModules);
}

describe("Backup Center Google Sheets capability", () => {
  it("denies unrelated admins and writes no export history", async () => {
    const t = createTest();
    const adminToken = await t.run((ctx) =>
      createTestAdmin(ctx, "sheets-backup-unrelated", ["tournament_management"]),
    );

    await expect(
      t.query(api.sheetsBackup.getGoogleSheetsBackupStatus, { adminToken }),
    ).rejects.toThrow("Tidak memiliki izin 'backup'.");
    await expect(
      t.mutation(api.sheetsBackup.recordSheetsBackupExport, {
        adminToken,
        backupType: "member_database",
        rowCount: 10,
        sheetTitle: "member_database_20261008_0000",
        spreadsheetIdMasked: "abc…xyz",
        status: "created",
      }),
    ).rejects.toThrow("Tidak memiliki izin 'backup'.");

    await expect(t.run((ctx) => ctx.db.query("backupExports").collect())).resolves.toHaveLength(0);
  });

  it("allows Backup Center admins and preserves safe status and actor history", async () => {
    const t = createTest();
    const label = "Backup Operator";
    const adminToken = await t.run((ctx) =>
      createTestAdmin(ctx, "sheets-backup-authorized", ["backup"], { label }),
    );

    const status = await t.query(api.sheetsBackup.getGoogleSheetsBackupStatus, { adminToken });
    expect(status).toMatchObject({
      configured: expect.any(Boolean),
      hasSpreadsheetId: expect.any(Boolean),
      hasServiceAccountEmail: expect.any(Boolean),
      hasPrivateKey: expect.any(Boolean),
    });
    expect(
      Object.keys(status).every((key) =>
        [
          "configured",
          "hasSpreadsheetId",
          "hasServiceAccountEmail",
          "hasPrivateKey",
          "spreadsheetIdMasked",
        ].includes(key),
      ),
    ).toBe(true);

    const result = await t.mutation(api.sheetsBackup.recordSheetsBackupExport, {
      adminToken,
      backupType: "member_database",
      rowCount: 10,
      sheetTitle: "member_database_20261008_0000",
      spreadsheetIdMasked: "abc…xyz",
      status: "created",
    });
    const history = await t.run((ctx) => ctx.db.get(result.id));
    expect(history).toMatchObject({
      backupType: "member_database",
      target: "google_sheets",
      status: "created",
      rowCount: 10,
      createdBy: label,
      sheetTitle: "member_database_20261008_0000",
      spreadsheetIdMasked: "abc…xyz",
    });
  });
});
