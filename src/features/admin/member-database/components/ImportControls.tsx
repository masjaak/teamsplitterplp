import { useState } from "react";
import { Upload } from "lucide-react";
import { summarizeImport, type ClassifiedRow } from "@/lib/member-import";
import { type AdminTab } from "./../types";
import { Stat, StatusBadge, InvalidBadge } from "./MemberDatabasePresentation";

const TAB_LABELS: { id: AdminTab; label: string }[] = [
  { id: "data", label: "Data Member" },
  { id: "imports", label: "Import History" },
  { id: "duplicates", label: "Duplicate Resolver" },
  { id: "claims", label: "Klaim Member" },
  { id: "audit", label: "Audit Log" },
];

export function TabBar({ tab, onChange }: { tab: AdminTab; onChange: (t: AdminTab) => void }) {
  return (
    <nav aria-label="Bagian database member" className="flex flex-wrap gap-2">
      {TAB_LABELS.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          aria-pressed={tab === t.id}
          className={
            "inline-flex min-h-11 items-center rounded-xl border px-4 text-sm font-semibold transition-colors " +
            (tab === t.id
              ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]"
              : "border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-subtle)]")
          }
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Upload card (drag/drop + picker)
// ---------------------------------------------------------------------------

export function UploadCard({ busy, onFile }: { busy: boolean; onFile: (f: File) => void }) {
  const [dragOver, setDragOver] = useState(false);
  return (
    <section className="soft-card p-5 sm:p-6">
      <h2 className="text-base font-bold text-[var(--ink)]">Upload Excel/CSV</h2>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Pilih file spreadsheet member lama. Data akan dipreview dulu sebelum masuk database.
      </p>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) onFile(f);
        }}
        className={
          "mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-10 text-center transition-colors " +
          (dragOver
            ? "border-[var(--ink)] bg-[var(--surface-frame)]"
            : "border-[var(--line)] bg-[var(--surface-frame)]")
        }
      >
        <Upload className="h-7 w-7 text-[var(--ink-muted)]" />
        <span className="text-sm font-semibold text-[var(--ink)]">
          {busy ? "Membaca file…" : "Tarik file ke sini atau klik untuk pilih"}
        </span>
        <span className="text-xs text-[var(--ink-muted)]">Format: .xlsx, .xls, .csv</span>
        <input
          type="file"
          accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
          className="hidden"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
      </label>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Summary bar + preview
// ---------------------------------------------------------------------------

export function SummaryBar({ summary }: { summary: ReturnType<typeof summarizeImport> }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      <Stat label="Total rows" value={summary.total} />
      <Stat label="Berhasil" value={summary.imported} tone="emerald" />
      <Stat label="Duplicate" value={summary.duplicates} tone="amber" />
      <Stat label="Needs review" value={summary.needsReview} tone="sky" />
      <Stat label="Invalid" value={summary.invalid} tone="rose" />
    </div>
  );
}

export function PreviewTable({ rows, total }: { rows: ClassifiedRow[]; total: number }) {
  return (
    <div>
      <h3 className="text-sm font-bold text-[var(--ink)]">
        Preview ({rows.length} dari {total} baris)
      </h3>
      <div className="mt-2 overflow-x-auto rounded-xl border border-[var(--line)]">
        <table className="w-full text-left text-xs">
          <thead className="bg-[var(--surface-frame)] text-[var(--ink-muted)]">
            <tr>
              <th className="px-2 py-2">#</th>
              <th className="px-2 py-2">Nama</th>
              <th className="px-2 py-2">Nickname</th>
              <th className="px-2 py-2">ID MLBB</th>
              <th className="px-2 py-2">Kota</th>
              <th className="px-2 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.rowNumber} className="border-t border-[var(--line)]">
                <td className="px-2 py-1.5 text-[var(--ink-muted)]">{r.rowNumber}</td>
                <td className="px-2 py-1.5 text-[var(--ink)]">{r.member.displayName ?? "—"}</td>
                <td className="px-2 py-1.5">{r.member.mlbbNickname ?? "—"}</td>
                <td className="px-2 py-1.5">{r.member.mlbbId ?? "—"}</td>
                <td className="px-2 py-1.5">{r.member.city ?? "—"}</td>
                <td className="px-2 py-1.5">
                  {r.valid ? <StatusBadge status={r.member.status} /> : <InvalidBadge />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
