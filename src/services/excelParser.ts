import * as XLSX from "xlsx";

export interface MemberRow {
  name: string;
  city: string;
  province: string;
}

export function parseExcelFile(file: File): Promise<MemberRow[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet);

        const members: MemberRow[] = rows
          .map((row) => ({
            name: (row["Name"] || row["name"] || "").trim(),
            city: (row["City"] || row["city"] || row["Kota"] || "").trim(),
            province: (row["Province"] || row["province"] || row["Provinsi"] || "").trim(),
          }))
          .filter((m) => m.name && m.city && m.province);

        resolve(members);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}
