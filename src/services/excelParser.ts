import * as XLSX from "xlsx";

export interface MemberRow {
  name: string;
  city: string;
  province: string;
}

/** Thrown when no usable name + location rows can be found. */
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

        const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          blankrows: false,
        });
        if (aoa.length === 0) {
          reject(new ExcelFormatError("The sheet is empty."));
          return;
        }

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
        const findCol = (keys: string[]) =>
          headers.findIndex((h) => h && matches(h, keys));

        const ci = findCol(KEYS.city);
        const pi = findCol(KEYS.province);
        const li = findCol(KEYS.location);
        let ni = findCol(KEYS.name);
        // Name fallback: first column that isn't a detected location column.
        if (ni < 0) {
          ni = headers.findIndex((_, j) => j !== ci && j !== pi && j !== li);
          if (ni < 0) ni = 0;
        }

        const get = (row: unknown[], idx: number) => (idx >= 0 ? norm(row[idx]) : "");

        const members: MemberRow[] = aoa
          .slice(headerIdx + 1)
          .map((row) => {
            const name = get(row, ni);
            let city = get(row, ci);
            let province = get(row, pi);
            const loc = get(row, li);
            // Split a combined "City, Province" location cell.
            if ((!city || !province) && loc) {
              const parts = loc.split(/[,/|]/).map((s) => s.trim()).filter(Boolean);
              city = city || parts[0] || "";
              province = province || parts[1] || "";
            }
            if (!city && province) city = province;
            if (!province) province = city ? "Unknown" : "";
            return { name, city, province };
          })
          .filter((m) => m.name && m.city);

        if (members.length === 0) {
          reject(
            new ExcelFormatError(
              "Couldn't find member rows. The sheet needs a name column and a location (city/province) column.",
            ),
          );
          return;
        }
        resolve(members);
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
