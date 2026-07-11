import * as XLSX from "xlsx";
import { getProvinceForCity } from "./locationAggregator";

export interface MemberRow {
  name: string;
  city: string;
  province: string;
}

/** Thrown when no usable city rows can be found in any sheet. */
export class ExcelFormatError extends Error {}

// Keyword groups — matched as case-insensitive substrings so "Nama Lengkap"
// matches "nama", "Kota/Kabupaten" matches "kota", etc.
const KEYS = {
  name: ["name", "nama", "member", "player", "peserta", "nick", "username", "participant"],
  city: ["city", "kota", "kabupaten", "kab", "domisili", "asal", "daerah"],
  province: ["province", "provinsi", "propinsi", "prov", "wilayah"],
  location: ["location", "lokasi", "alamat", "address", "tempat", "origin", "domisili", "asal"],
};

const norm = (v: unknown) => String(v ?? "").trim();
const matches = (header: string, keys: string[]) => {
  const h = header.toLowerCase();
  return keys.some((k) => h.includes(k));
};

/**
 * Parse a single sheet into MemberRow[]. Returns [] when the sheet has
 * no recognizable city column / no rows with city data — that's the
 * caller's signal to try the next sheet in the workbook.
 *
 * Loose contract (per user spec): the sheet only needs a recognizable
 * city/location column. Missing names are synthesized as "Member 1",
 * "Member 2", … so the row is still counted on the dashboard. Missing
 * province auto-resolves from the city via `getProvinceForCity`;
 * cities outside our reference table fall back to "Unknown" — the
 * aggregator still plots them at the country centroid.
 */
function parseSheet(sheet: XLSX.WorkSheet, synthOffset: number): MemberRow[] {
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
  });
  if (aoa.length === 0) return [];

  // Locate the header row: the one whose cells match the most keywords.
  const allKeys = [...KEYS.name, ...KEYS.city, ...KEYS.province, ...KEYS.location];
  let headerIdx = 0;
  let best = 0;
  for (let i = 0; i < Math.min(aoa.length, 15); i++) {
    const score = (aoa[i] || []).filter(
      (c) => typeof c === "string" && matches(c.trim(), allKeys),
    ).length;
    if (score > best) {
      best = score;
      headerIdx = i;
    }
  }

  const headers = (aoa[headerIdx] || []).map(norm);
  const findCol = (keys: string[]) => headers.findIndex((h) => h && matches(h, keys));

  const ci = findCol(KEYS.city);
  const pi = findCol(KEYS.province);
  const li = findCol(KEYS.location);
  let ni = findCol(KEYS.name);
  // If we can't find ANY column that looks like city/location/name on
  // this sheet, it's almost certainly a planning / dashboard / cover
  // sheet — bail and let the caller try the next one. Without this
  // guard, "Dashboard" sheets with random text fall through to the
  // first-column-as-name heuristic and silently produce garbage.
  if (ci < 0 && li < 0) return [];

  // Name fallback: first column that isn't a detected location column.
  if (ni < 0) {
    ni = headers.findIndex((_, j) => j !== ci && j !== pi && j !== li);
    if (ni < 0) ni = 0;
  }

  const get = (row: unknown[], idx: number) => (idx >= 0 ? norm(row[idx]) : "");

  let synthCounter = synthOffset;
  return aoa
    .slice(headerIdx + 1)
    .map((row) => {
      const rawName = get(row, ni);
      let city = get(row, ci);
      let province = get(row, pi);
      const loc = get(row, li);
      // Split a combined "City, Province" location cell.
      if ((!city || !province) && loc) {
        const parts = loc
          .split(/[,/|]/)
          .map((s) => s.trim())
          .filter(Boolean);
        city = city || parts[0] || "";
        province = province || parts[1] || "";
      }
      // Derive city from the location cell if it's the only signal
      // and the dedicated city column missed.
      if (!city && loc) city = loc;
      return { rawName, city, province };
    })
    .filter((r) => r.city)
    .map((r) => {
      const name = r.rawName || `Member ${++synthCounter}`;
      const province = r.province || getProvinceForCity(r.city) || "Unknown";
      return { name, city: r.city, province };
    });
}

export function parseExcelFile(file: File): Promise<MemberRow[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });
        if (workbook.SheetNames.length === 0) {
          reject(new ExcelFormatError("The file has no readable sheet."));
          return;
        }

        // Try every sheet in the workbook. Real-world Google Sheets
        // exports often have a "Dashboard" or "Cover" first sheet
        // followed by the actual member data. We pick the sheet
        // that yields the MOST usable rows — not just the first
        // non-empty one — so a tiny sample sheet doesn't shadow the
        // real dataset.
        let bestRows: MemberRow[] = [];
        for (const sheetName of workbook.SheetNames) {
          const sheet = workbook.Sheets[sheetName];
          if (!sheet) continue;
          const rows = parseSheet(sheet, bestRows.length);
          if (rows.length > bestRows.length) {
            bestRows = rows;
          }
        }

        if (bestRows.length === 0) {
          reject(
            new ExcelFormatError(
              "Couldn't find any city in the workbook. Pastikan ada kolom kota/domisili/lokasi dengan minimal satu baris terisi di salah satu sheet.",
            ),
          );
          return;
        }
        resolve(bestRows);
      } catch {
        reject(
          new ExcelFormatError("Could not parse the file. Please upload a valid .xlsx/.xls/.csv."),
        );
      }
    };
    reader.onerror = () => reject(new ExcelFormatError("Could not read the file."));
    reader.readAsArrayBuffer(file);
  });
}
