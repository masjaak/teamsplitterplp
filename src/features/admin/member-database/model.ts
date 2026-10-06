import * as XLSX from "xlsx";
import { sheetMatrixToTable, type SheetTable } from "@/lib/member-import";

// ---------------------------------------------------------------------------
// File parsing (client-side, first sheet)
// ---------------------------------------------------------------------------

export async function parseMemberFile(file: File): Promise<{ sheetName: string; table: SheetTable }> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(new Uint8Array(buffer), { type: "array" });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error("File belum bisa dibaca. Coba pakai .xlsx atau .csv.");
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
  });
  return { sheetName, table: sheetMatrixToTable(matrix) };
}

export function sourceFromFileName(name: string): "excel" | "csv" {
  return name.toLowerCase().endsWith(".csv") ? "csv" : "excel";
}

// ---------------------------------------------------------------------------
// CSV download helper (UTF-8 with BOM so Excel reads diacritics correctly)
// ---------------------------------------------------------------------------

export function downloadCsv(filename: string, csv: string) {
  if (typeof document === "undefined") return;
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}
