import * as XLSX from "xlsx";

export interface MemberRow {
  name: string;
  city: string;
  province: string;
}

/** Thrown when the sheet is readable but has no usable Name/City/Province rows. */
export class ExcelFormatError extends Error {}

// Accepted header aliases (compared case-insensitively, trimmed).
const NAME_KEYS = ["name", "nama", "full name", "fullname", "nama lengkap", "member", "player"];
const CITY_KEYS = ["city", "kota", "domisili", "kabupaten", "kab/kota", "kabupaten/kota", "asal kota"];
const PROVINCE_KEYS = ["province", "provinsi", "propinsi", "prov"];

function pick(row: Record<string, unknown>, keys: string[]): string {
  for (const rawKey of Object.keys(row)) {
    if (keys.includes(rawKey.trim().toLowerCase())) {
      const v = row[rawKey];
      if (v != null && String(v).trim() !== "") return String(v).trim();
    }
  }
  return "";
}

export function parseExcelFile(file: File): Promise<MemberRow[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        if (!sheet) {
          reject(new ExcelFormatError("The file has no readable sheet."));
          return;
        }
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });

        const members: MemberRow[] = rows
          .map((row) => ({
            name: pick(row, NAME_KEYS),
            city: pick(row, CITY_KEYS),
            province: pick(row, PROVINCE_KEYS),
          }))
          .filter((m) => m.name && m.city && m.province);

        if (members.length === 0) {
          reject(
            new ExcelFormatError(
              "No valid rows found. The first row must contain the columns: Name, City, Province.",
            ),
          );
          return;
        }
        resolve(members);
      } catch {
        reject(new ExcelFormatError("Could not parse the file. Please upload a valid .xlsx/.xls/.csv."));
      }
    };
    reader.onerror = () => reject(new ExcelFormatError("Could not read the file."));
    reader.readAsArrayBuffer(file);
  });
}
