// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { parseMemberFile } from "@/features/admin/member-database/model";
import { parseExcelFile, ExcelFormatError } from "@/services/excelParser";
import { toCsv } from "./member-admin";

const rows = [
  ["Nama", "Kota", "Provinsi", "ID MLBB"],
  ["José Pak", "Jakarta", "DKI Jakarta", "001234"],
  [],
  ["Pak Dua", "Bandung", "Jawa Barat", "987654"],
];
function workbookFile(bookType: XLSX.BookType) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Members");
  return new File([XLSX.write(wb, { type: "array", bookType })], `members.${bookType}`);
}

describe("patched spreadsheet import and export compatibility", () => {
  it("uses a SheetJS release outside both known vulnerable ranges", () => {
    const [major, minor, patch] = XLSX.version.split(".").map(Number);
    expect(major > 0 || minor > 20 || (minor === 20 && patch >= 2)).toBe(true);
  });
  it.each(["xlsx", "xls", "csv"] as const)(
    "preserves %s member values without blank records",
    async (format) => {
      const parsed = await parseMemberFile(workbookFile(format));
      expect(parsed.table.rows).toEqual([
        // CSV numeric coercion is pre-existing; this upgrade preserves its current contract.
        {
          Nama: "José Pak",
          Kota: "Jakarta",
          Provinsi: "DKI Jakarta",
          "ID MLBB": format === "csv" ? "1234" : "001234",
        },
        { Nama: "Pak Dua", Kota: "Bandung", Provinsi: "Jawa Barat", "ID MLBB": "987654" },
      ]);
      expect(await parseExcelFile(workbookFile(format))).toEqual([
        { name: "José Pak", city: "Jakarta", province: "DKI Jakarta" },
        { name: "Pak Dua", city: "Bandung", province: "Jawa Barat" },
      ]);
    },
  );
  it("keeps quoted Unicode CSV exports readable", async () => {
    const csv = toCsv([{ Nama: 'Pak "José", Satu', Kota: "Jakarta" }], ["Nama", "Kota"]);
    expect((await parseMemberFile(new File(["\uFEFF" + csv], "export.csv"))).table.rows).toEqual([
      { Nama: 'Pak "José", Satu', Kota: "Jakarta" },
    ]);
  });
  it("rejects a workbook with no member location data", async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Notes"], ["invalid"]]), "Cover");
    await expect(
      parseExcelFile(
        new File([XLSX.write(wb, { type: "array", bookType: "xlsx" })], "invalid.xlsx"),
      ),
    ).rejects.toBeInstanceOf(ExcelFormatError);
  });
});
