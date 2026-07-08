// /admin/database-member — Phase 1 "Database Member".
//
// Admin uploads the community's legacy member spreadsheet (Excel/CSV),
// maps its columns to PLP fields, previews validation + duplicates,
// confirms, and the normalized rows land in new Convex tables
// (memberImports / memberDatabaseRows). Below the importer is a
// searchable/filterable admin table of everything imported.
//
// The import flow is a state machine (see src/lib/member-import.ts:
// importTransition) so steps can't be skipped: parse → map → preview →
// import. All Convex calls are admin-gated; email/phone/raw row are
// shown ONLY here (admin), never on public routes.

import { createFileRoute } from "@tanstack/react-router";
import { Component, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery, useConvex } from "convex/react";
import { anyApi } from "convex/server";
import * as XLSX from "xlsx";
import {
  Upload,
  FileSpreadsheet,
  Database,
  Search,
  Trash2,
  Eye,
  X,
  AlertTriangle,
  CheckCircle2,
  CopyCheck,
  ShieldCheck,
  Pencil,
  Download,
  History,
  Layers,
  ScrollText,
} from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken, logoutAdmin } from "@/lib/admin-auth";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { isAdminSessionError } from "@/lib/admin-session-error";
import { useSlowLoading } from "@/lib/use-slow-loading";
import {
  EXPORT_COLUMNS,
  toCsv,
  buildExportFilename,
  groupDuplicateRows,
  type DuplicateRow,
  type ExportMode,
} from "@/lib/member-admin";
import {
  autoMapColumns,
  classifyImport,
  summarizeImport,
  sheetMatrixToTable,
  importTransition,
  TARGET_FIELDS,
  TARGET_FIELD_LABELS,
  type ColumnMapping,
  type ColumnTarget,
  type ImportState,
  type ImportEvent,
  type ClassifiedRow,
  type MemberStatus,
  type SheetTable,
} from "@/lib/member-import";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import {
  ALL_FILTER_VALUE,
  toSelectFilterValue,
  fromSelectStatusValue,
  fromSelectImportValue,
} from "@/lib/admin-member-select";

export const Route = createFileRoute("/admin_/database-member")({
  head: () => ({ meta: [{ title: "Database Member — Admin" }] }),
  component: DatabaseMemberRoute,
});

// Identity targets — at least one must be mapped for a useful import.
const IDENTITY_TARGETS: ColumnTarget[] = [
  "displayName",
  "plpUsername",
  "mlbbNickname",
  "mlbbId",
  "email",
  "phone",
];

const IMPORT_CHUNK_SIZE = 200;
const PREVIEW_ROWS = 12;

// ---------------------------------------------------------------------------
// Gate
// ---------------------------------------------------------------------------

function DatabaseMemberRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked)
    return <AdminLoginGate pageTitle="Database Member" onUnlock={() => setUnlocked(true)} />;
  // Route-level containment: any crash inside the panel shows a friendly
  // LOCAL fallback (admin-session errors → "login admin ulang") — never
  // the global "This page didn't load". /admin dashboard + logout stay
  // reachable.
  return (
    <AdminShell currentPath="/admin/database-member">
      <AdminAwareBoundary label="Database Member">
        <DatabaseMemberPanel />
      </AdminAwareBoundary>
    </AdminShell>
  );
}

// Admin-aware error boundary. If a child query/render throws:
//   - an admin-session rejection (`requireAdmin`) → show a clear
//     "login admin ulang" prompt (the real fix for a stale/expired or
//     cross-deployment admin token), and
//   - anything else → a section-specific contained fallback.
// One failing section degrades locally; the others keep rendering.
class AdminAwareBoundary extends Component<
  { label: string; children: React.ReactNode },
  { error: unknown }
> {
  state: { error: unknown } = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  componentDidCatch(error: unknown) {
    console.error(`[Database Member] ${this.props.label} failed`, error);
  }
  render() {
    if (this.state.error == null) return this.props.children;
    if (isAdminSessionError(this.state.error)) return <AdminSessionExpiredNotice />;
    return (
      <section className="soft-card p-5 text-sm text-[var(--ink-secondary)]">
        Data gagal dimuat. Cek console atau refresh.
      </section>
    );
  }
}

function AdminSessionExpiredNotice() {
  const [busy, setBusy] = useState(false);
  return (
    <section className="soft-card p-5">
      <p className="text-sm font-semibold text-[var(--ink)]">Sesi admin tidak valid, pak.</p>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        Sesi admin lu kadaluarsa atau dari device/deploy lama. Login admin ulang ya, biar data
        kebaca lagi.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await logoutAdmin();
          } finally {
            if (typeof window !== "undefined") window.location.reload();
          }
        }}
        className="soft-button-primary mt-3 disabled:opacity-50"
      >
        {busy ? "Keluar…" : "Login admin ulang"}
      </button>
    </section>
  );
}

// ---------------------------------------------------------------------------
// File parsing (client-side, first sheet)
// ---------------------------------------------------------------------------

async function parseMemberFile(file: File): Promise<{ sheetName: string; table: SheetTable }> {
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

function sourceFromFileName(name: string): "excel" | "csv" {
  return name.toLowerCase().endsWith(".csv") ? "csv" : "excel";
}

// ---------------------------------------------------------------------------
// Importer panel (state machine driven)
// ---------------------------------------------------------------------------

function DatabaseMemberPanel() {
  const [machine, setMachine] = useState<ImportState>("idle");
  const [fileName, setFileName] = useState("");
  const [sheetName, setSheetName] = useState("");
  const [table, setTable] = useState<SheetTable | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<AdminTab>("data");
  const [importFilter, setImportFilter] = useState<string | null>(null);

  const createImport = useAdminMutation(anyApi.memberDatabase.createMemberImport);
  const addRows = useAdminMutation(anyApi.memberDatabase.addMemberImportRows);
  const finalizeImport = useAdminMutation(anyApi.memberDatabase.finalizeMemberImport);

  // Drive the state machine; surface rejected transitions for debugging.
  function dispatch(event: ImportEvent): boolean {
    const result = importTransition(machine, event);
    if (!result.ok) return false;
    setMachine(result.state);
    return true;
  }

  const classified: ClassifiedRow[] = useMemo(() => {
    if (!table) return [];
    return classifyImport(table.rows, mapping);
  }, [table, mapping]);

  const summary = useMemo(() => summarizeImport(classified), [classified]);

  const mappingValid = useMemo(
    () => Object.values(mapping).some((t) => IDENTITY_TARGETS.includes(t)),
    [mapping],
  );

  function resetAll() {
    dispatch({ type: "reset" });
    setFileName("");
    setSheetName("");
    setTable(null);
    setMapping({});
  }

  async function handleFile(file: File) {
    setFileName(file.name);
    dispatch({ type: "select_file" });
    setBusy(true);
    try {
      const { sheetName: sn, table: parsed } = await parseMemberFile(file);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        dispatch({ type: "parse_failed" });
        toast.error("File belum bisa dibaca. Coba pakai .xlsx atau .csv.");
        return;
      }
      setSheetName(sn);
      setTable(parsed);
      setMapping(autoMapColumns(parsed.headers));
      // file_selected → parsed → mapping. setState batches, so set the
      // resolved end state directly (the machine still guards the later
      // preview → import ordering, which is what matters).
      setMachine("mapping");
      toast.success(`Kebaca ${parsed.rows.length} baris dari sheet "${sn}".`);
    } catch (e) {
      dispatch({ type: "parse_failed" });
      toast.error(extractErrorMessage(e, "File belum bisa dibaca. Coba pakai .xlsx atau .csv."));
    } finally {
      setBusy(false);
    }
  }

  function handleMappingChange(header: string, target: ColumnTarget) {
    setMapping((prev) => ({ ...prev, [header]: target }));
    // Stay in / move to the mapping state when the admin edits mapping.
    if (machine === "preview") setMachine("mapping");
  }

  function goPreview() {
    if (!mappingValid) {
      toast.error(
        "Belum ada kolom yang cocok. Mapping dulu minimal nama, nickname, email, atau ID MLBB.",
      );
      return;
    }
    if (summary.total === 0) {
      toast.error("Tidak ada baris untuk diimport.");
      return;
    }
    dispatch({ type: "preview_rows" });
  }

  async function handleImport() {
    if (!table) return;
    const validRows = classified.filter((r) => r.valid);
    if (validRows.length === 0) {
      toast.error("Tidak ada baris valid untuk diimport.");
      return;
    }
    if (!dispatch({ type: "confirm_import" })) return;

    setBusy(true);
    try {
      const importId = (await createImport({
        fileName,
        source: sourceFromFileName(fileName),
        rowCount: table.rows.length,
        columnMapping: JSON.stringify(mapping),
      })) as string;

      for (let i = 0; i < validRows.length; i += IMPORT_CHUNK_SIZE) {
        const chunk = validRows.slice(i, i + IMPORT_CHUNK_SIZE);
        await addRows({
          importId,
          rows: chunk.map((r) => ({
            rowNumber: r.rowNumber,
            displayName: r.member.displayName,
            plpUsername: r.member.plpUsername,
            mlbbNickname: r.member.mlbbNickname,
            mlbbId: r.member.mlbbId,
            role: r.member.role,
            mainHero: r.member.mainHero,
            ageRange: r.member.ageRange,
            rank: r.member.rank,
            city: r.member.city,
            province: r.member.province,
            email: r.member.email,
            phone: r.member.phone,
            status: r.member.status,
            duplicateKey: r.member.duplicateKey ?? undefined,
            rawRow: JSON.stringify(r.member.rawRow),
            normalizedSearchText: r.member.normalizedSearchText,
          })),
        });
      }

      await finalizeImport({
        importId,
        importedCount: summary.imported,
        duplicateCount: summary.duplicates,
        needsReviewCount: summary.needsReview,
        invalidCount: summary.invalid,
      });

      dispatch({ type: "import_success" });
      toast.success("Import selesai. Data member berhasil masuk database.");
    } catch (e) {
      dispatch({ type: "import_failed" });
      toast.error(extractErrorMessage(e, "Gagal import. Coba lagi atau import bertahap."));
    } finally {
      setBusy(false);
    }
  }

  const showImporter = machine === "mapping" || machine === "preview" || machine === "importing";

  const importerSection = (
    <>
      {/* ===== Upload card ===== */}
      {(machine === "idle" || machine === "file_selected" || machine === "error") && (
        <UploadCard busy={busy} onFile={handleFile} />
      )}

      {/* ===== Mapping + preview ===== */}
      {showImporter && table && (
        <section className="soft-card p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-[var(--ink-secondary)]">
              <FileSpreadsheet className="h-4 w-4" />
              <span className="font-semibold text-[var(--ink)]">{fileName}</span>
              <span className="text-[var(--ink-muted)]">
                · sheet "{sheetName}" · {table.rows.length} baris · {table.headers.length} kolom
              </span>
            </div>
            <button
              type="button"
              onClick={resetAll}
              className="soft-button-secondary gap-1.5 text-xs"
            >
              <X className="h-3.5 w-3.5" /> Ganti file
            </button>
          </div>

          {/* Mapping */}
          <div>
            <h2 className="text-base font-bold text-[var(--ink)]">Mapping Kolom</h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Cocokkan kolom spreadsheet dengan field database PLP. Pilih "Abaikan" untuk kolom yang
              tidak dipakai.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {table.headers.map((header) => (
                <div
                  key={header}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2"
                >
                  <span className="truncate text-sm text-[var(--ink)]" title={header}>
                    {header}
                  </span>
                  <SoftSelect
                    value={mapping[header] ?? "ignore"}
                    onValueChange={(v) => handleMappingChange(header, v as ColumnTarget)}
                    triggerClassName="max-w-[55%] text-sm"
                  >
                    <SoftSelectItem value="ignore">Abaikan kolom</SoftSelectItem>
                    {TARGET_FIELDS.map((field) => (
                      <SoftSelectItem key={field} value={field}>
                        {TARGET_FIELD_LABELS[field]}
                      </SoftSelectItem>
                    ))}
                  </SoftSelect>
                </div>
              ))}
            </div>
            {!mappingValid && (
              <p className="mt-2 text-xs text-amber-600">
                Belum ada kolom yang cocok. Mapping dulu minimal nama, nickname, email, atau ID
                MLBB.
              </p>
            )}
          </div>

          {/* Validation summary */}
          <SummaryBar summary={summary} />

          {/* Preview */}
          {machine === "preview" && (
            <PreviewTable rows={classified.slice(0, PREVIEW_ROWS)} total={summary.total} />
          )}

          {/* Actions */}
          <div className="flex flex-wrap gap-2">
            {machine !== "preview" ? (
              <button
                type="button"
                onClick={goPreview}
                disabled={busy || !mappingValid}
                className="soft-button-secondary disabled:opacity-50"
              >
                Preview Data
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleImport}
                  disabled={busy || summary.invalid === summary.total}
                  className="soft-button-primary disabled:opacity-50"
                >
                  {busy
                    ? "Mengimport…"
                    : `Import ke Database Member (${summary.total - summary.invalid})`}
                </button>
                <button
                  type="button"
                  onClick={() => setMachine("mapping")}
                  disabled={busy}
                  className="soft-button-secondary"
                >
                  Edit Mapping
                </button>
              </>
            )}
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            Cek dulu datanya sebelum import, pak. Duplicate dan data yang perlu dicek tetap disimpan
            + ditandai.
          </p>
        </section>
      )}

      {/* ===== Import done summary ===== */}
      {machine === "imported" && (
        <section className="soft-card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-[var(--ink)]">Import selesai</h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Data member berhasil masuk. Duplicate dan data yang perlu dicek sudah ditandai.
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
            <Stat label="Total rows" value={summary.total} />
            <Stat label="Berhasil" value={summary.imported} tone="emerald" />
            <Stat label="Duplicate" value={summary.duplicates} tone="amber" />
            <Stat label="Needs review" value={summary.needsReview} tone="sky" />
            <Stat label="Invalid" value={summary.invalid} tone="rose" />
          </div>
          <button type="button" onClick={resetAll} className="soft-button-secondary mt-4">
            Upload file lain
          </button>
        </section>
      )}
    </>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <AdminAwareBoundary label="Top Stats">
        <TopStats />
      </AdminAwareBoundary>

      <TabBar tab={tab} onChange={setTab} />

      {tab === "data" && (
        <>
          {importerSection}
          <AdminAwareBoundary label="Data Member">
            <MemberDatabaseTable
              importFilter={importFilter}
              onChangeImportFilter={setImportFilter}
            />
          </AdminAwareBoundary>
        </>
      )}
      {tab === "imports" && (
        <AdminAwareBoundary label="Import History">
          <ImportHistoryTab
            onFilterByImport={(id) => {
              setImportFilter(id);
              setTab("data");
            }}
          />
        </AdminAwareBoundary>
      )}
      {tab === "duplicates" && (
        <AdminAwareBoundary label="Duplicate Resolver">
          <DuplicateResolverTab onResolved={() => {}} />
        </AdminAwareBoundary>
      )}
      {tab === "claims" && (
        <AdminAwareBoundary label="Klaim Member">
          <PendingClaimsSection />
        </AdminAwareBoundary>
      )}
      {tab === "verification" && (
        <AdminAwareBoundary label="Verifikasi App Member">
          <MemberVerificationAdminTab />
        </AdminAwareBoundary>
      )}
      {tab === "audit" && (
        <AdminAwareBoundary label="Audit Log">
          <AuditLogTab />
        </AdminAwareBoundary>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

type AdminTab = "data" | "imports" | "duplicates" | "claims" | "verification" | "audit";

const TAB_LABELS: { id: AdminTab; label: string }[] = [
  { id: "data", label: "Data Member" },
  { id: "imports", label: "Import History" },
  { id: "duplicates", label: "Duplicate Resolver" },
  { id: "claims", label: "Klaim Member" },
  { id: "verification", label: "Verifikasi App" },
  { id: "audit", label: "Audit Log" },
];

function TabBar({ tab, onChange }: { tab: AdminTab; onChange: (t: AdminTab) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5 border-b border-[var(--line)] pb-1">
      {TAB_LABELS.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={
            "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors " +
            (tab === t.id
              ? "bg-[var(--ink)] text-[var(--surface)]"
              : "text-[var(--ink-muted)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]")
          }
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Upload card (drag/drop + picker)
// ---------------------------------------------------------------------------

function UploadCard({ busy, onFile }: { busy: boolean; onFile: (f: File) => void }) {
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

function SummaryBar({ summary }: { summary: ReturnType<typeof summarizeImport> }) {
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

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "emerald" | "amber" | "sky" | "rose";
}) {
  const toneClass =
    tone === "emerald"
      ? "text-emerald-600"
      : tone === "amber"
        ? "text-amber-600"
        : tone === "sky"
          ? "text-sky-600"
          : tone === "rose"
            ? "text-rose-600"
            : "text-[var(--ink)]";
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2">
      <p className="text-[10px] tracking-wider text-[var(--ink-muted)] uppercase">{label}</p>
      <p className={"text-lg font-bold " + toneClass}>{value}</p>
    </div>
  );
}

function RolloutStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-white/70 px-3 py-2">
      <p className="text-[10px] tracking-wider text-amber-800 uppercase">{label}</p>
      <p className="mt-0.5 text-base font-bold text-amber-950">{value}</p>
    </div>
  );
}

function PreviewTable({ rows, total }: { rows: ClassifiedRow[]; total: number }) {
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

// ---------------------------------------------------------------------------
// Member database table (search / filter / detail drawer)
// ---------------------------------------------------------------------------

type MemberRowDto = {
  _id: string;
  rowNumber: number;
  displayName: string | null;
  plpUsername: string | null;
  mlbbNickname: string | null;
  mlbbId: string | null;
  role: string | null;
  mainHero?: string | null;
  ageRange?: string | null;
  rank: string | null;
  city: string | null;
  province: string | null;
  email: string | null;
  phone: string | null;
  status: MemberStatus;
  duplicateKey: string | null;
  rawRow: string;
  createdAt: number;
  updatedAt: number;
  // Present on the Phase 3 export feed (listMemberRowsForExport); optional
  // because the Phase 1 listMemberDatabaseRows feed omits them.
  matchedClerkUserId?: string | null;
  matchedProfileId?: string | null;
  canonicalMemberDatabaseRowId?: string | null;
  note?: string | null;
};

type ListResult = { total: number; capped: boolean; rows: MemberRowDto[] };

const STATUS_FILTERS: { value: "" | MemberStatus; label: string }[] = [
  { value: "", label: "Semua status" },
  { value: "unclaimed", label: "Unclaimed" },
  { value: "duplicate", label: "Duplicate" },
  { value: "needs_review", label: "Needs review" },
  { value: "claimed", label: "Claimed" },
  { value: "inactive", label: "Inactive" },
];

function MemberDatabaseTable({
  importFilter,
  onChangeImportFilter,
}: {
  importFilter: string | null;
  onChangeImportFilter: (id: string | null) => void;
}) {
  const adminToken = getAdminToken();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | MemberStatus>("");
  const [limit, setLimit] = useState(50);
  const [detail, setDetail] = useState<MemberRowDto | null>(null);
  const [editRow, setEditRow] = useState<MemberRowDto | null>(null);
  const [exporting, setExporting] = useState(false);

  const recordExport = useAdminMutation(anyApi.memberDatabaseAdmin.recordCsvExport);
  const convex = useConvex();

  const imports = useQuery(
    anyApi.memberDatabase.listMemberImports,
    adminToken ? { adminToken } : "skip",
  ) as Array<{ _id: string; fileName: string }> | undefined;

  const filters = {
    search: search.trim() || undefined,
    status: status || undefined,
    importId: (importFilter as never) || undefined,
  };

  // Convex queries are reactive: this list re-reads automatically after an
  // import or row edit mutates the underlying tables.
  const result = useQuery(
    anyApi.memberDatabase.listMemberDatabaseRows,
    adminToken
      ? {
          adminToken,
          ...filters,
          limit,
        }
      : "skip",
  ) as ListResult | undefined;

  const loading = result === undefined;
  const slowLoading = useSlowLoading(loading);
  const rows = result?.rows ?? [];

  async function handleExport() {
    if (!adminToken) return;
    setExporting(true);
    try {
      const mode: ExportMode = importFilter
        ? "import"
        : status === "duplicate"
          ? "duplicates"
          : status === "needs_review"
            ? "needs-review"
            : status || search.trim()
              ? "filtered"
              : "all";
      const data = (await convex.query(anyApi.memberDatabaseAdmin.listMemberRowsForExport, {
        adminToken,
        ...filters,
      })) as { rows: Array<Record<string, unknown>> };
      if (data.rows.length === 0) {
        toast.error("Tidak ada baris untuk diexport.");
        return;
      }
      const csv = toCsv(data.rows as Array<Record<string, unknown>>, EXPORT_COLUMNS as never);
      downloadCsv(buildExportFilename(mode, new Date()), csv);
      await recordExport({ mode, rowCount: data.rows.length });
      toast.success("CSV berhasil disiapkan.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal export CSV."));
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Database className="h-5 w-5 text-[var(--ink)]" />
          <h2 className="text-base font-bold text-[var(--ink)]">Member Database</h2>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting || rows.length === 0}
          className="soft-button-secondary gap-1.5 text-xs disabled:opacity-50"
          title="Download backup data member saat ini."
        >
          <Download className="h-3.5 w-3.5" /> {exporting ? "Menyiapkan…" : "Export CSV"}
        </button>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Data tersimpan di Convex. Email & nomor HP cuma kelihatan di sini (admin).
      </p>

      {importFilter && (
        <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-[var(--surface-frame)] px-3 py-1 text-xs">
          <span className="text-[var(--ink-secondary)]">Filter: import terpilih</span>
          <button
            type="button"
            onClick={() => onChangeImportFilter(null)}
            className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="mt-4 grid gap-2 sm:grid-cols-4">
        <label className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, nickname, ID, kota, email, HP…"
            className="soft-input w-full pl-10!"
          />
        </label>
        <SoftSelect
          value={toSelectFilterValue(status)}
          onValueChange={(value) => setStatus(fromSelectStatusValue(value) as "" | MemberStatus)}
          triggerClassName="w-full"
        >
          {STATUS_FILTERS.map((s) => (
            <SoftSelectItem key={s.value || ALL_FILTER_VALUE} value={s.value || ALL_FILTER_VALUE}>
              {s.label}
            </SoftSelectItem>
          ))}
        </SoftSelect>
        <SoftSelect
          value={toSelectFilterValue(importFilter)}
          onValueChange={(value) => onChangeImportFilter(fromSelectImportValue(value))}
          triggerClassName="w-full"
        >
          <SoftSelectItem value={ALL_FILTER_VALUE}>Semua import</SoftSelectItem>
          {(imports ?? []).map((imp) => (
            <SoftSelectItem key={imp._id} value={imp._id}>
              {imp.fileName}
            </SoftSelectItem>
          ))}
        </SoftSelect>
      </div>

      {loading && slowLoading && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Memuat data member…</p>
      )}

      {!loading && rows.length === 0 && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">
          Belum ada data member. Upload spreadsheet di atas untuk mulai.
        </p>
      )}

      {rows.length > 0 && (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--line)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--surface-frame)] text-[var(--ink-muted)]">
                <tr>
                  <th className="px-2 py-2">Nama Lengkap</th>
                  <th className="px-2 py-2">Nama Panggilan</th>
                  <th className="px-2 py-2">ID MLBB</th>
                  <th className="px-2 py-2">No. WhatsApp</th>
                  <th className="px-2 py-2">Role</th>
                  <th className="px-2 py-2">Hero Utama</th>
                  <th className="px-2 py-2">Range Umur</th>
                  <th className="px-2 py-2">Domisili</th>
                  <th className="px-2 py-2">Email</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row._id} className="border-t border-[var(--line)]">
                    <td className="px-2 py-1.5 text-[var(--ink)]">{row.displayName ?? "—"}</td>
                    <td className="px-2 py-1.5">{row.mlbbNickname ?? row.plpUsername ?? "—"}</td>
                    <td className="px-2 py-1.5 font-medium text-[var(--ink)]">
                      {row.mlbbId ?? "—"}
                    </td>
                    <td className="px-2 py-1.5">
                      {row.phone ? (
                        <a
                          href={`https://wa.me/${row.phone}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[var(--action)] hover:underline"
                          title="Buka WhatsApp (kontak manual no-show)"
                        >
                          {row.phone}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-2 py-1.5">{row.role ?? "—"}</td>
                    <td className="px-2 py-1.5">{row.mainHero ?? "—"}</td>
                    <td className="px-2 py-1.5">{row.ageRange ?? "—"}</td>
                    <td className="px-2 py-1.5">{row.city ?? "—"}</td>
                    <td className="px-2 py-1.5">{row.email ?? "—"}</td>
                    <td className="px-2 py-1.5">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetail(row)}
                          className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          title="Lihat detail (email, HP, raw)"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditRow(row)}
                          className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          title="Edit data member"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span>
              Menampilkan {rows.length} dari {result?.total ?? rows.length}
              {result?.capped ? " (dibatasi)" : ""}
            </span>
            {result && result.total > rows.length && (
              <button
                type="button"
                onClick={() => setLimit((l) => l + 50)}
                className="soft-button-secondary text-xs"
              >
                Muat lebih banyak
              </button>
            )}
          </div>
        </>
      )}

      {detail && <DetailDrawer row={detail} onClose={() => setDetail(null)} />}
      {editRow && <RowEditDrawer row={editRow} onClose={() => setEditRow(null)} />}
    </section>
  );
}

function DetailDrawer({ row, onClose }: { row: MemberRowDto; onClose: () => void }) {
  let rawPretty = row.rawRow;
  try {
    rawPretty = JSON.stringify(JSON.parse(row.rawRow), null, 2);
  } catch {
    // keep as-is
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="soft-card max-h-[85vh] w-full max-w-lg overflow-y-auto p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[var(--ink)]">
            {row.displayName ?? row.mlbbNickname ?? "Member"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-3 space-y-1.5 text-sm">
          <DetailRow label="Status" value={<StatusBadge status={row.status} />} />
          <DetailRow label="Username PLP" value={row.plpUsername ?? "—"} />
          <DetailRow label="Nickname MLBB" value={row.mlbbNickname ?? "—"} />
          <DetailRow label="ID MLBB" value={row.mlbbId ?? "—"} />
          <DetailRow label="Role / Rank" value={`${row.role ?? "—"} / ${row.rank ?? "—"}`} />
          <DetailRow
            label="Kota / Provinsi"
            value={`${row.city ?? "—"} / ${row.province ?? "—"}`}
          />
          <DetailRow label="Email" value={row.email ?? "—"} />
          <DetailRow label="No. HP / WA" value={row.phone ?? "—"} />
          <DetailRow label="Duplicate key" value={row.duplicateKey ?? "—"} />
        </div>
        <div className="mt-3">
          <p className="text-[10px] tracking-wider text-[var(--ink-muted)] uppercase">Raw row</p>
          <pre className="mt-1 max-h-48 overflow-auto rounded-lg border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-[11px] text-[var(--ink-secondary)]">
            {rawPretty}
          </pre>
        </div>
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-xs text-[var(--ink-muted)]">{label}</span>
      <span className="text-right text-[var(--ink)]">{value}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Badges
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: MemberStatus }) {
  const map: Record<MemberStatus, { label: string; cls: string; icon?: React.ReactNode }> = {
    unclaimed: { label: "Unclaimed", cls: "bg-emerald-500/15 text-emerald-700" },
    duplicate: {
      label: "Duplicate",
      cls: "bg-amber-500/15 text-amber-700",
      icon: <CopyCheck className="h-3 w-3" />,
    },
    needs_review: {
      label: "Needs review",
      cls: "bg-sky-500/15 text-sky-700",
      icon: <AlertTriangle className="h-3 w-3" />,
    },
    claimed: { label: "Claimed", cls: "bg-indigo-500/15 text-indigo-700" },
    inactive: { label: "Inactive", cls: "bg-zinc-500/15 text-zinc-600" },
  };
  const meta = map[status];
  return (
    <span
      className={
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold " +
        meta.cls
      }
    >
      {meta.icon}
      {meta.label}
    </span>
  );
}

function InvalidBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
      <Trash2 className="h-3 w-3" /> Skip
    </span>
  );
}

// ---------------------------------------------------------------------------
// Pending member claims (admin review)
// ---------------------------------------------------------------------------

type ClaimRowDto = {
  _id: string;
  displayName: string | null;
  plpUsername: string | null;
  mlbbNickname: string | null;
  mlbbId: string | null;
  role: string | null;
  rank: string | null;
  city?: string | null;
  province?: string | null;
  status: MemberStatus;
  emailMasked: string | null;
  email: string | null;
};

type PendingClaim = {
  _id: string;
  requesterName: string | null;
  requesterEmailMasked: string | null;
  matchReason: string;
  confidence: string | null;
  note: string | null;
  requestedAt: number;
  row: ClaimRowDto | null;
};

type ClaimedMember = {
  memberRowId: string;
  memberName: string | null;
  plpUsername: string | null;
  mlbbName: string | null;
  mlbbId: string | null;
  city: string | null;
  province: string | null;
  claimedAt: number | null;
  claimedByDisplayName: string;
  claimedByUsername: string | null;
  claimedByAvatarUrl: string | null;
  claimMethod: "auto_match" | "admin_approved" | "manual_claim" | "legacy/imported";
  status: "claimed";
};

function PendingClaimsSection() {
  const adminToken = getAdminToken();
  const claims = useQuery(
    anyApi.memberLink.listPendingMemberClaims,
    adminToken ? { adminToken } : "skip",
  ) as PendingClaim[] | undefined;
  const claimedResult = useQuery(
    anyApi.memberDatabase.listMemberDatabaseRows,
    adminToken ? { adminToken, status: "claimed", limit: 1000 } : "skip",
  ) as ListResult | undefined;
  const review = useAdminMutation(anyApi.memberLink.reviewMemberClaim);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loading = claims === undefined || claimedResult === undefined;
  const slowLoading = useSlowLoading(loading);
  const pendingRows = claims ?? [];
  const claimedRows = useMemo(() => {
    return (claimedResult?.rows ?? []).map(claimedMemberFromRow);
  }, [claimedResult?.rows]);

  async function decide(claimId: string, decision: "approved" | "rejected") {
    if (decision === "rejected" && !confirm("Tolak klaim ini?")) return;
    setBusyId(claimId);
    try {
      await review({ claimId, decision });
      toast.success(
        decision === "approved"
          ? "Klaim disetujui. Data member sudah tersambung."
          : "Klaim ditolak.",
      );
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal memproses klaim."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-[var(--ink)]" />
        <h2 className="text-base font-bold text-[var(--ink)]">Klaim Member</h2>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Cek apakah akun ini benar milik member yang dipilih.
      </p>

      <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-[var(--ink-muted)]">
        <span className="rounded-full border border-[var(--line)] px-3 py-1.5">
          Pending ({pendingRows.length})
        </span>
        <span className="rounded-full border border-[var(--line)] px-3 py-1.5">
          Claimed ({claimedResult?.total ?? claimedRows.length})
        </span>
      </div>

      {loading && slowLoading && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Memuat klaim…</p>
      )}

      {!loading && (
        <div className="mt-5 space-y-6">
          <div>
            <h3 className="text-sm font-bold text-[var(--ink)]">Pending Claims</h3>
            <PendingClaimsList claims={pendingRows} busyId={busyId} onDecide={decide} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[var(--ink)]">Claimed Members</h3>
            <ClaimedMembersList rows={claimedRows} />
          </div>
        </div>
      )}
    </section>
  );
}

function claimedMemberFromRow(row: MemberRowDto): ClaimedMember {
  return {
    memberRowId: row._id,
    memberName: row.displayName ?? null,
    plpUsername: row.plpUsername ?? null,
    mlbbName: row.mlbbNickname ?? null,
    mlbbId: row.mlbbId ?? null,
    city: row.city ?? null,
    province: row.province ?? null,
    claimedAt: row.updatedAt ?? null,
    claimedByDisplayName: "Akun terhubung",
    claimedByUsername: null,
    claimedByAvatarUrl: null,
    claimMethod: "legacy/imported",
    status: "claimed",
  };
}

function PendingClaimsList({
  claims,
  busyId,
  onDecide,
}: {
  claims: PendingClaim[];
  busyId: string | null;
  onDecide: (claimId: string, decision: "approved" | "rejected") => void;
}) {
  if (claims.length === 0) {
    return <p className="mt-4 text-sm text-[var(--ink-muted)]">Belum ada klaim yang menunggu.</p>;
  }

  return (
    <div className="mt-4 space-y-3">
      {claims.map((claim) => (
        <div
          key={claim._id}
          className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <ClaimRequesterSummary
              name={claim.requesterName}
              emailMasked={claim.requesterEmailMasked}
              matchReason={claim.matchReason}
              confidence={claim.confidence}
              timestamp={claim.requestedAt}
              note={claim.note}
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busyId === claim._id}
                onClick={() => onDecide(claim._id, "approved")}
                className="soft-button-primary gap-1.5 text-xs disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve
              </button>
              <button
                type="button"
                disabled={busyId === claim._id}
                onClick={() => onDecide(claim._id, "rejected")}
                className="soft-button-secondary gap-1.5 text-xs disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" /> Reject
              </button>
            </div>
          </div>
          <ClaimMemberPreview row={claim.row} />
        </div>
      ))}
    </div>
  );
}

function ClaimedMembersList({ rows }: { rows: ClaimedMember[] }) {
  if (rows.length === 0) {
    return <p className="mt-4 text-sm text-[var(--ink-muted)]">Belum ada member yang terhubung.</p>;
  }

  return (
    <div className="mt-4 space-y-3">
      {rows.map((row) => (
        <div
          key={row.memberRowId}
          className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-[var(--ink)]">
                {row.memberName ?? row.mlbbName ?? row.plpUsername ?? "Member"}
              </p>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                {row.plpUsername ?? "username PLP kosong"} · {row.mlbbName ?? "MLBB kosong"} ·{" "}
                {row.city ?? "kota kosong"}
                {row.province ? `, ${row.province}` : ""}
              </p>
            </div>
            <StatusBadge status={row.status} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
            {row.claimedByAvatarUrl && (
              <img
                src={row.claimedByAvatarUrl}
                alt=""
                className="h-8 w-8 rounded-full object-cover"
              />
            )}
            <div className="min-w-0">
              <p className="font-semibold text-[var(--ink)]">{row.claimedByDisplayName}</p>
              <p className="text-[var(--ink-muted)]">
                {row.claimedByUsername ?? "akun profile tersambung"} · {row.claimMethod} ·{" "}
                {formatOptionalDate(row.claimedAt)}
              </p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function ClaimRequesterSummary({
  name,
  emailMasked,
  matchReason,
  confidence,
  timestamp,
  note,
}: {
  name: string | null;
  emailMasked: string | null;
  matchReason: string;
  confidence: string | null;
  timestamp: number;
  note: string | null;
}) {
  return (
    <div className="text-sm">
      <p className="font-semibold text-[var(--ink)]">
        {name ?? "Member"}{" "}
        <span className="text-[var(--ink-muted)]">({emailMasked ?? "akun login tersimpan"})</span>
      </p>
      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
        Alasan: {matchReason}
        {confidence ? ` · ${confidence}` : ""} · {new Date(timestamp).toLocaleString("id-ID")}
      </p>
      {note && <p className="mt-1 text-xs text-[var(--ink-secondary)]">"{note}"</p>}
    </div>
  );
}

function ClaimMemberPreview({ row }: { row: ClaimRowDto | null }) {
  if (!row) return null;
  return (
    <div className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
      <p className="font-semibold text-[var(--ink)]">Data member:</p>
      <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[var(--ink-secondary)]">
        <span>Nama: {row.displayName ?? "—"}</span>
        <span>Nickname: {row.mlbbNickname ?? "—"}</span>
        <span>ID MLBB: {row.mlbbId ?? "—"}</span>
        <span>
          Role/Rank: {row.role ?? "—"} / {row.rank ?? "—"}
        </span>
        <span>Email: {row.email ?? row.emailMasked ?? "—"}</span>
        <span>Status: {row.status}</span>
      </div>
    </div>
  );
}

function formatOptionalDate(value: number | null): string {
  return value ? new Date(value).toLocaleString("id-ID") : "waktu claim tidak tersimpan";
}

type VerificationStatus =
  | "pending_review"
  | "verified_member"
  | "needs_review"
  | "rejected"
  | "banned";

type VerificationProfile = {
  _id: string;
  displayName: string | null;
  plpUsername: string | null;
  discordUsername: string | null;
  whatsappName: string | null;
  mlbbNickname: string | null;
  mlbbId: string | null;
  mlbbServer: string | null;
  mainRole: string | null;
  currentRank: string | null;
  usualPlayTime: string | null;
  province: string | null;
  cityOrRegency: string | null;
  district: string | null;
  referralName: string | null;
  reasonToJoin: string | null;
  alreadyJoinedCommunityGroup: string | null;
  cultureConsent: boolean;
  memberStatus: VerificationStatus;
  needsReviewReason: string | null;
  rejectedReason: string | null;
  bannedReason: string | null;
  submittedAt: number | null;
  updatedAt: number;
};

type ExistingUserImpactReport = {
  totalProfiles: number;
  profilesWithMemberStatus: number;
  profilesWithoutMemberStatus: number;
  statusCounts: Record<VerificationStatus, number>;
  existingActiveMembersWithoutStatus: number;
  usersThatWouldBecomePendingReview: number;
  safeBulkVerifyEligible: number;
  missingStatusBlockedByModeration: number;
  missingStatusIncompleteOrUnknown: number;
  eligibleForBulkVerify: number;
  excludedBlocked: number;
  excludedIncomplete: number;
  alreadyVerified: number;
  alreadyRejectedBannedNeedsReview: number;
  adminLockoutRisk: string;
  legacyFallbackActive: boolean;
};

const VERIFICATION_STATUS_FILTERS: { value: "" | VerificationStatus; label: string }[] = [
  { value: "", label: "Semua status" },
  { value: "pending_review", label: "Pending Review" },
  { value: "needs_review", label: "Needs Review" },
  { value: "verified_member", label: "Verified Member" },
  { value: "rejected", label: "Rejected" },
  { value: "banned", label: "Banned" },
];

const MAP_EXPORT_COLUMNS = [
  "province",
  "cityOrRegency",
  "memberCount",
  "verifiedMemberCount",
  "pendingCount",
  "updatedAt",
] as const;

const MEMBER_DETAIL_EXPORT_COLUMNS = [
  "displayName",
  "plpUsername",
  "mlbbNickname",
  "mainRole",
  "currentRank",
  "province",
  "cityOrRegency",
  "memberStatus",
  "submittedAt",
  "approvedAt",
] as const;

function MemberVerificationAdminTab() {
  const adminToken = getAdminToken();
  const convex = useConvex();
  const [status, setStatus] = useState<"" | VerificationStatus>("pending_review");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"map" | "detail" | null>(null);
  const updateStatus = useAdminMutation(anyApi.profiles.updateMemberVerificationStatus);
  const bulkVerifyExisting = useAdminMutation(anyApi.profiles.bulkVerifyExistingProfiles);

  const result = useQuery(
    anyApi.profiles.listMemberVerificationProfiles,
    adminToken
      ? {
          adminToken,
          status: status || undefined,
          search: search.trim() || undefined,
          limit: 500,
        }
      : "skip",
  ) as
    | {
        rows: VerificationProfile[];
        counts: Record<VerificationStatus, number>;
      }
    | undefined;
  const impact = useQuery(
    anyApi.profiles.getExistingUserImpactReport,
    adminToken ? { adminToken } : "skip",
  ) as ExistingUserImpactReport | undefined;

  const loading = result === undefined;
  const slowLoading = useSlowLoading(loading);
  const rows = result?.rows ?? [];
  const counts = result?.counts;

  async function setMemberStatus(profileId: string, nextStatus: VerificationStatus) {
    const reason =
      nextStatus === "verified_member" || nextStatus === "pending_review"
        ? undefined
        : prompt("Catatan admin (opsional):") || undefined;
    setBusyId(profileId);
    try {
      await updateStatus({ profileId, status: nextStatus, reason });
      toast.success("Status member berhasil diupdate.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal update status member."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleBulkVerifyExistingProfiles() {
    if (!impact || impact.safeBulkVerifyEligible <= 0) return;
    const confirmationText = "VERIFY EXISTING PLP MEMBERS";
    const typed = window.prompt(
      `Ketik "${confirmationText}" untuk bulk verify ${impact.safeBulkVerifyEligible} existing member valid. ` +
        "Blocked, incomplete, dan profile yang sudah punya memberStatus akan dilewati.",
    );
    if (typed !== confirmationText) {
      toast.error("Bulk verify dibatalkan: teks konfirmasi tidak cocok.");
      return;
    }
    setBusyId("__bulk_verify_existing__");
    try {
      const res = (await bulkVerifyExisting({ dryRun: false })) as {
        ok: true;
        verifiedCount: number;
        skippedBlockedCount: number;
        skippedIncompleteCount: number;
        skippedAlreadyStatusedCount: number;
        remainingEligible: number;
      };
      toast.success(
        `Verified ${res.verifiedCount} existing profiles. Skipped: ${res.skippedBlockedCount} blocked, ${res.skippedIncompleteCount} incomplete, ${res.skippedAlreadyStatusedCount} already statused.${
          res.remainingEligible > 0 ? ` ${res.remainingEligible} remaining.` : ""
        }`,
      );
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal bulk verify profile existing."));
    } finally {
      setBusyId(null);
    }
  }

  async function exportMapAggregate() {
    if (!adminToken) return;
    setExporting("map");
    try {
      const data = (await convex.query(anyApi.profiles.listMapAggregateExportRows, {
        adminToken,
      })) as { rows: Array<Record<string, unknown>> };
      if (data.rows.length === 0) {
        toast.error("Belum ada data domisili verified untuk export map.");
        return;
      }
      downloadCsv(
        `plp-app-member-map-aggregate-${dateStamp()}.csv`,
        toCsv(data.rows, MAP_EXPORT_COLUMNS),
      );
      toast.success("Aggregate map CSV siap.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal export map aggregate."));
    } finally {
      setExporting(null);
    }
  }

  async function exportMemberDetail() {
    if (!adminToken) return;
    setExporting("detail");
    try {
      const data = (await convex.query(anyApi.profiles.listMemberDetailExportRows, {
        adminToken,
      })) as { rows: Array<Record<string, unknown>> };
      if (data.rows.length === 0) {
        toast.error("Belum ada profile app untuk diexport.");
        return;
      }
      downloadCsv(
        `plp-app-member-detail-admin-${dateStamp()}.csv`,
        toCsv(data.rows, MEMBER_DETAIL_EXPORT_COLUMNS),
      );
      toast.success("Member detail CSV siap.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal export member detail."));
    } finally {
      setExporting(null);
    }
  }

  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--ink)]" />
            <h2 className="text-base font-bold text-[var(--ink)]">Verifikasi App Member</h2>
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Review profile app. Export map hanya agregat provinsi/kota, tanpa Clerk ID/email/HP.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportMapAggregate}
            disabled={exporting !== null}
            className="soft-button-secondary gap-1.5 text-xs disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />{" "}
            {exporting === "map" ? "Exporting..." : "Export Map CSV"}
          </button>
          <button
            type="button"
            onClick={exportMemberDetail}
            disabled={exporting !== null}
            className="soft-button-secondary gap-1.5 text-xs disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />{" "}
            {exporting === "detail" ? "Exporting..." : "Export Detail Admin"}
          </button>
        </div>
      </div>

      {counts && (
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Stat label="Pending" value={counts.pending_review} tone="amber" />
          <Stat label="Needs Review" value={counts.needs_review} tone="sky" />
          <Stat label="Verified" value={counts.verified_member} tone="emerald" />
          <Stat label="Rejected" value={counts.rejected} tone="rose" />
          <Stat label="Banned" value={counts.banned} />
        </div>
      )}

      {impact && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-3xl">
              <p className="font-bold">Production memberStatus rollout panel</p>
              <p className="mt-1 leading-relaxed">
                {impact.profilesWithoutMemberStatus > 0
                  ? `${impact.profilesWithoutMemberStatus} profile belum punya memberStatus. Jangan aktifkan strict gate sebelum eligible existing member diverifikasi.`
                  : "Semua profile sudah punya memberStatus atau tidak ada legacy row yang perlu dimigrasi."}
              </p>
            </div>
            <button
              type="button"
              onClick={handleBulkVerifyExistingProfiles}
              disabled={busyId !== null || impact.safeBulkVerifyEligible <= 0}
              className="soft-button-secondary bg-white text-xs disabled:opacity-50"
            >
              {busyId === "__bulk_verify_existing__"
                ? "Verifying..."
                : "Bulk Verify Existing Valid Members"}
            </button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
            <RolloutStat label="Total profiles" value={impact.totalProfiles} />
            <RolloutStat label="With memberStatus" value={impact.profilesWithMemberStatus} />
            <RolloutStat label="Without memberStatus" value={impact.profilesWithoutMemberStatus} />
            <RolloutStat label="Eligible bulk verify" value={impact.eligibleForBulkVerify} />
            <RolloutStat label="Excluded blocked" value={impact.excludedBlocked} />
            <RolloutStat label="Excluded incomplete" value={impact.excludedIncomplete} />
            <RolloutStat label="Already verified" value={impact.alreadyVerified} />
            <RolloutStat
              label="Rejected/banned/needs review"
              value={impact.alreadyRejectedBannedNeedsReview}
            />
          </div>
          <div className="mt-3 grid gap-1.5 text-[11px] text-amber-900 sm:grid-cols-2">
            <p>
              Admin lockout risk:{" "}
              <strong>
                {impact.adminLockoutRisk === "none_admin_routes_are_not_member_gated"
                  ? "none, admin routes are not member-gated"
                  : impact.adminLockoutRisk}
              </strong>
            </p>
            <p>
              Legacy fallback:{" "}
              <strong>{impact.legacyFallbackActive ? "active" : "inactive"}</strong>
            </p>
          </div>
          {impact.profilesWithoutMemberStatus > 0 && (
            <p className="mt-3 rounded-lg border border-amber-300 bg-white/70 px-3 py-2 font-semibold">
              Warning: profiles without memberStatus still exist. The bulk action requires typing
              VERIFY EXISTING PLP MEMBERS and will not run automatically.
            </p>
          )}
        </div>
      )}

      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <label className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, username, MLBB, kota, referral..."
            className="soft-input w-full pl-10!"
          />
        </label>
        <SoftSelect
          value={toSelectFilterValue(status)}
          onValueChange={(value) =>
            setStatus((value === ALL_FILTER_VALUE ? "" : value) as "" | VerificationStatus)
          }
          triggerClassName="w-full"
        >
          {VERIFICATION_STATUS_FILTERS.map((item) => (
            <SoftSelectItem
              key={item.value || ALL_FILTER_VALUE}
              value={item.value || ALL_FILTER_VALUE}
            >
              {item.label}
            </SoftSelectItem>
          ))}
        </SoftSelect>
      </div>

      {loading && slowLoading && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Memuat profile verifikasi...</p>
      )}
      {!loading && rows.length === 0 && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Belum ada profile di filter ini.</p>
      )}

      {rows.length > 0 && (
        <div className="mt-4 space-y-3">
          {rows.map((row) => (
            <VerificationProfileCard
              key={row._id}
              row={row}
              busy={busyId === row._id}
              onSetStatus={setMemberStatus}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function VerificationProfileCard({
  row,
  busy,
  onSetStatus,
}: {
  row: VerificationProfile;
  busy: boolean;
  onSetStatus: (profileId: string, status: VerificationStatus) => void;
}) {
  return (
    <article className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-[var(--ink)]">
              {row.displayName || row.mlbbNickname || "Member"}
            </h3>
            <VerificationStatusBadge status={row.memberStatus} />
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            @{row.plpUsername || "—"} · {row.mlbbNickname || "—"} · {maskMlbbId(row.mlbbId)}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <StatusAction
            label="Approve"
            disabled={busy}
            onClick={() => onSetStatus(row._id, "verified_member")}
          />
          <StatusAction
            label="Needs Review"
            disabled={busy}
            onClick={() => onSetStatus(row._id, "needs_review")}
          />
          <StatusAction
            label="Reject"
            disabled={busy}
            onClick={() => onSetStatus(row._id, "rejected")}
          />
          <StatusAction
            label="Ban"
            disabled={busy}
            onClick={() => onSetStatus(row._id, "banned")}
          />
          {row.memberStatus === "banned" || row.memberStatus === "rejected" ? (
            <StatusAction
              label="Restore Pending"
              disabled={busy}
              onClick={() => onSetStatus(row._id, "pending_review")}
            />
          ) : null}
        </div>
      </div>

      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <DetailRow
          label="Role / Rank"
          value={`${row.mainRole ?? "—"} / ${row.currentRank ?? "—"}`}
        />
        <DetailRow
          label="Domisili"
          value={`${row.cityOrRegency ?? "—"}, ${row.province ?? "—"}${
            row.district ? ` · ${row.district}` : ""
          }`}
        />
        <DetailRow label="Jam main" value={row.usualPlayTime ?? "—"} />
        <DetailRow label="Sudah join grup" value={row.alreadyJoinedCommunityGroup ?? "—"} />
        <DetailRow label="Referral" value={row.referralName ?? "—"} />
        <DetailRow label="Consent kultur" value={row.cultureConsent ? "Ya" : "Belum"} />
        <DetailRow label="Submitted" value={formatVerificationTs(row.submittedAt)} />
        <DetailRow label="Updated" value={formatVerificationTs(row.updatedAt)} />
      </div>
      <div className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs text-[var(--ink-secondary)]">
        <span className="font-semibold text-[var(--ink)]">Alasan join: </span>
        {row.reasonToJoin || "—"}
      </div>
    </article>
  );
}

function StatusAction({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="soft-button-secondary px-2.5 py-1.5 text-[11px] disabled:opacity-50"
    >
      {disabled ? "..." : label}
    </button>
  );
}

function VerificationStatusBadge({ status }: { status: VerificationStatus }) {
  const cls =
    status === "verified_member"
      ? "bg-emerald-500/15 text-emerald-700"
      : status === "pending_review" || status === "needs_review"
        ? "bg-amber-500/15 text-amber-700"
        : "bg-rose-500/15 text-rose-700";
  return (
    <span className={"rounded-full px-2 py-0.5 text-[10px] font-semibold " + cls}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

function maskMlbbId(value: string | null): string {
  if (!value) return "—";
  if (value.length <= 4) return "***";
  return `${value.slice(0, 3)}***${value.slice(-2)}`;
}

function formatVerificationTs(value: number | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function dateStamp(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
    d.getUTCDate(),
  ).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// CSV download helper (UTF-8 with BOM so Excel reads diacritics correctly)
// ---------------------------------------------------------------------------

function downloadCsv(filename: string, csv: string) {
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

// ---------------------------------------------------------------------------
// Top stats
// ---------------------------------------------------------------------------

function TopStats() {
  const adminToken = getAdminToken();
  const stats = useQuery(
    anyApi.memberDatabase.getMemberDatabaseStats,
    adminToken ? { adminToken } : "skip",
  ) as
    | {
        total: number;
        unclaimed: number;
        claimed: number;
        duplicate: number;
        duplicateRows: number;
        duplicateStatusRows: number;
        needsReview: number;
        inactive: number;
        totalImports: number;
        pendingClaims: number;
      }
    | undefined;

  const cards: { label: string; value: number; tone?: "emerald" | "amber" | "sky" | "rose" }[] = [
    { label: "Total rows", value: stats?.total ?? 0 },
    { label: "Unclaimed", value: stats?.unclaimed ?? 0, tone: "emerald" },
    { label: "Claimed", value: stats?.claimed ?? 0 },
    { label: "Duplicate", value: stats?.duplicate ?? 0, tone: "amber" },
    { label: "Needs review", value: stats?.needsReview ?? 0, tone: "sky" },
    { label: "Inactive", value: stats?.inactive ?? 0 },
    { label: "Total imports", value: stats?.totalImports ?? 0 },
    { label: "Pending claims", value: stats?.pendingClaims ?? 0, tone: "rose" },
  ];

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {cards.map((c) => (
        <Stat key={c.label} label={c.label} value={c.value} tone={c.tone} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Import History tab
// ---------------------------------------------------------------------------

type ImportListItem = {
  _id: string;
  fileName: string;
  uploadedBy: string | null;
  uploadedAt: number;
  rowCount: number;
  importedCount: number;
  duplicateCount: number;
  needsReviewCount: number;
  invalidCount: number;
  status: string;
  source: string;
};

type ImportDetail = ImportListItem & {
  skippedCount: number;
  columnMapping: string | null;
  errorMessage: string | null;
};

function ImportHistoryTab({ onFilterByImport }: { onFilterByImport: (id: string) => void }) {
  const adminToken = getAdminToken();
  const convex = useConvex();
  const recordExport = useAdminMutation(anyApi.memberDatabaseAdmin.recordCsvExport);
  const imports = useQuery(
    anyApi.memberDatabase.listMemberImports,
    adminToken ? { adminToken } : "skip",
  ) as ImportListItem[] | undefined;
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ImportDetail | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);

  const loading = imports === undefined;
  const slowLoading = useSlowLoading(loading);

  async function toggleDetail(id: string) {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    if (!adminToken) return;
    const d = (await convex.query(anyApi.memberDatabaseAdmin.getMemberImportDetail, {
      adminToken,
      importId: id as never,
    })) as ImportDetail | null;
    setDetail(d);
  }

  async function exportImport(imp: ImportListItem) {
    if (!adminToken) return;
    setExportingId(imp._id);
    try {
      const data = (await convex.query(anyApi.memberDatabaseAdmin.listMemberRowsForExport, {
        adminToken,
        importId: imp._id as never,
      })) as { rows: Array<Record<string, unknown>> };
      if (data.rows.length === 0) {
        toast.error("Import ini tidak punya baris.");
        return;
      }
      downloadCsv(
        buildExportFilename("import", new Date()),
        toCsv(data.rows, EXPORT_COLUMNS as never),
      );
      await recordExport({ mode: "import", rowCount: data.rows.length });
      toast.success("CSV berhasil disiapkan.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal export import."));
    } finally {
      setExportingId(null);
    }
  }

  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <History className="h-5 w-5 text-[var(--ink)]" />
        <h2 className="text-base font-bold text-[var(--ink)]">Riwayat Import</h2>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Cek file spreadsheet yang pernah masuk ke database PLP.
      </p>

      {loading && slowLoading && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Memuat riwayat…</p>
      )}
      {!loading && (imports?.length ?? 0) === 0 && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Belum ada import.</p>
      )}

      <div className="mt-4 space-y-2">
        {(imports ?? []).map((imp) => (
          <div
            key={imp._id}
            className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="text-sm">
                <p className="font-semibold text-[var(--ink)]">{imp.fileName}</p>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  {new Date(imp.uploadedAt).toLocaleString("id-ID")} · {imp.source} ·{" "}
                  {imp.uploadedBy ?? "—"} · status: {imp.status}
                </p>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  Total {imp.rowCount} · Imported {imp.importedCount} · Duplicate{" "}
                  {imp.duplicateCount} · Needs review {imp.needsReviewCount} · Invalid{" "}
                  {imp.invalidCount}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => toggleDetail(imp._id)}
                  className="soft-button-secondary text-xs"
                >
                  {openId === imp._id ? "Tutup" : "Detail"}
                </button>
                <button
                  type="button"
                  onClick={() => onFilterByImport(imp._id)}
                  className="soft-button-secondary text-xs"
                >
                  Lihat di tabel
                </button>
                <button
                  type="button"
                  disabled={exportingId === imp._id}
                  onClick={() => exportImport(imp)}
                  className="soft-button-secondary gap-1.5 text-xs disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" /> Export
                </button>
              </div>
            </div>
            {openId === imp._id && detail && detail._id === imp._id && (
              <div className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs text-[var(--ink-secondary)]">
                <p>Skipped: {detail.skippedCount}</p>
                {detail.errorMessage && (
                  <p className="mt-1 text-rose-600">Error: {detail.errorMessage}</p>
                )}
                <p className="mt-2 font-semibold text-[var(--ink)]">Column mapping</p>
                <pre className="mt-1 max-h-40 overflow-auto rounded bg-[var(--surface-frame)] p-2 text-[11px]">
                  {detail.columnMapping
                    ? JSON.stringify(safeJson(detail.columnMapping), null, 2)
                    : "—"}
                </pre>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

// ---------------------------------------------------------------------------
// Duplicate Resolver tab
// ---------------------------------------------------------------------------

type DuplicateResolverGroup = {
  groupId: string;
  groupKey: string;
  groupKeyMasked: string;
  count: number;
  groupType: DuplicateReasonLocal;
  confidence: "strong" | "medium";
  suggestedCanonicalId: string | null;
  rows: MemberRowDto[];
};

function DuplicateResolverTab({ onResolved }: { onResolved: () => void }) {
  const adminToken = getAdminToken();
  const result = useQuery(
    anyApi.memberDatabaseAdmin.listMemberRowsForExport,
    adminToken ? { adminToken } : "skip",
  ) as { total: number; capped: boolean; rows: MemberRowDto[] } | undefined;
  const resolveDuplicate = useAdminMutation(anyApi.memberDatabaseAdmin.resolveMemberDuplicate);
  const markStatus = useAdminMutation(anyApi.memberDatabaseAdmin.markMemberRowStatus);
  const [busy, setBusy] = useState(false);

  const loading = result === undefined;
  const slowLoading = useSlowLoading(loading);
  const groups = useMemo(() => {
    return groupDuplicateRows((result?.rows ?? []).map(toDuplicateRow)).map((group) => ({
      groupId: group.key,
      groupKey: group.key,
      groupKeyMasked: maskDuplicateGroupKey(group.key),
      count: group.rows.length,
      groupType: group.reason,
      confidence: group.reason === "plpUsername" ? ("medium" as const) : ("strong" as const),
      suggestedCanonicalId: suggestDuplicateCanonicalId(group.rows),
      rows: group.rows
        .map((row) => (result?.rows ?? []).find((source) => source._id === row.id))
        .filter((row): row is MemberRowDto => Boolean(row)),
    }));
  }, [result?.rows]);

  async function resolveGroup(group: DuplicateResolverGroup, canonicalId: string) {
    setBusy(true);
    try {
      for (const row of group.rows) {
        if (row._id === canonicalId) continue;
        await resolveDuplicate({
          canonicalRowId: canonicalId as never,
          duplicateRowId: row._id as never,
          mergeEmptyFields: true,
        });
      }
      toast.success("Duplicate sudah ditandai. Data asli tetap aman.");
      onResolved();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal resolve duplicate."));
    } finally {
      setBusy(false);
    }
  }

  async function setRowStatus(rowId: string, status: MemberStatus) {
    setBusy(true);
    try {
      await markStatus({ rowId: rowId as never, status });
      toast.success("Status diperbarui. Data asli tetap aman.");
      onResolved();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal ubah status."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <Layers className="h-5 w-5 text-[var(--ink)]" />
        <h2 className="text-base font-bold text-[var(--ink)]">Duplicate Resolver</h2>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Beresin data dobel tanpa hapus sembarangan.
      </p>

      {loading && slowLoading && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Mencari duplicate…</p>
      )}
      {!loading && groups.length === 0 && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Tidak ada duplicate terdeteksi.</p>
      )}

      <div className="mt-4 space-y-4">
        {groups.map((group) => (
          <DuplicateGroupCard
            key={group.groupId}
            group={group}
            busy={busy}
            onResolve={resolveGroup}
            onSetStatus={setRowStatus}
          />
        ))}
      </div>
    </section>
  );
}

function toDuplicateRow(row: MemberRowDto): DuplicateRow {
  return {
    id: row._id,
    displayName: row.displayName ?? undefined,
    plpUsername: row.plpUsername ?? undefined,
    mlbbNickname: row.mlbbNickname ?? undefined,
    mlbbId: row.mlbbId ?? undefined,
    email: row.email ?? undefined,
    phone: row.phone ?? undefined,
    status: row.status,
    matchedClerkUserId: row.matchedClerkUserId ?? undefined,
  };
}

function suggestDuplicateCanonicalId(rows: DuplicateRow[]): string | null {
  const claimed = rows.filter((row) => row.status === "claimed" || row.matchedClerkUserId);
  return claimed.length === 1 ? claimed[0].id : null;
}

function maskDuplicateGroupKey(groupKey: string): string {
  const separator = groupKey.indexOf(":");
  const type = separator >= 0 ? groupKey.slice(0, separator) : "";
  const value = separator >= 0 ? groupKey.slice(separator + 1) : groupKey;
  if (!value) return "—";
  if (type === "email") {
    const at = value.indexOf("@");
    if (at <= 0) return value;
    return `${value[0]}***${value.slice(at)}`;
  }
  if (type === "phone") {
    if (value.length <= 4) return "***";
    return `${value.slice(0, 3)}***${value.slice(-2)}`;
  }
  if (value.length <= 6) return value;
  return `${value.slice(0, 3)}***${value.slice(-2)}`;
}

function DuplicateGroupCard({
  group,
  busy,
  onResolve,
  onSetStatus,
}: {
  group: DuplicateResolverGroup;
  busy: boolean;
  onResolve: (group: DuplicateResolverGroup, canonicalId: string) => void;
  onSetStatus: (rowId: string, status: MemberStatus) => void;
}) {
  const [canonicalId, setCanonicalId] = useState(
    group.suggestedCanonicalId ?? group.rows[0]?._id ?? "",
  );
  const reasonLabel: Record<DuplicateReasonLocal, string> = {
    email: "Duplicate by email",
    mlbbId: "Duplicate by MLBB ID",
    plpUsername: "Duplicate by username",
    phone: "Duplicate by phone",
  };

  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <p className="text-xs font-bold tracking-wider text-amber-700 uppercase">
        {reasonLabel[group.groupType]} · {group.groupKeyMasked} · {group.confidence} · {group.count}{" "}
        baris
      </p>
      <div className="mt-3 space-y-2">
        {group.rows.map((row) => {
          return (
            <div
              key={row._id}
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`canonical-${group.groupKey}`}
                    checked={canonicalId === row._id}
                    onChange={() => setCanonicalId(row._id)}
                  />
                  <span className="font-semibold text-[var(--ink)]">
                    {row.displayName ?? row.mlbbNickname ?? "—"}
                  </span>
                  <StatusBadge status={row.status} />
                  {row.matchedClerkUserId && (
                    <span className="text-[10px] text-indigo-600">linked</span>
                  )}
                </label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onSetStatus(row._id, "needs_review")}
                    className="rounded-md border border-[var(--line)] px-2 py-1 hover:bg-[var(--surface-frame)] disabled:opacity-50"
                  >
                    Needs review
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onSetStatus(row._id, "inactive")}
                    className="rounded-md border border-[var(--line)] px-2 py-1 hover:bg-[var(--surface-frame)] disabled:opacity-50"
                  >
                    Inactive
                  </button>
                </div>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-x-4 text-[var(--ink-secondary)] sm:grid-cols-3">
                <span>Username: {row.plpUsername ?? "—"}</span>
                <span>ID MLBB: {row.mlbbId ?? "—"}</span>
                <span>Role: {row.role ?? "—"}</span>
                <span>Rank: {row.rank ?? "—"}</span>
                <span>Kota: {row.city ?? "—"}</span>
                <span>Email: {row.email ?? "—"}</span>
              </div>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        disabled={busy || !canonicalId}
        onClick={() => onResolve(group, canonicalId)}
        className="soft-button-primary mt-3 text-xs disabled:opacity-50"
      >
        Tandai sisanya duplicate (canonical dipilih)
      </button>
    </div>
  );
}

type DuplicateReasonLocal = "email" | "mlbbId" | "plpUsername" | "phone";

// ---------------------------------------------------------------------------
// Audit Log tab
// ---------------------------------------------------------------------------

type AuditLog = {
  _id: string;
  action: string;
  actorLabel: string | null;
  memberDatabaseRowId: string | null;
  importId: string | null;
  claimId: string | null;
  before: string | null;
  after: string | null;
  metadata: string | null;
  createdAt: number;
};

function AuditLogTab() {
  const adminToken = getAdminToken();
  const logs = useQuery(
    anyApi.memberDatabaseAdmin.listMemberDatabaseAuditLogs,
    adminToken ? { adminToken, limit: 150 } : "skip",
  ) as AuditLog[] | undefined;
  const loading = logs === undefined;
  const slowLoading = useSlowLoading(loading);

  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <ScrollText className="h-5 w-5 text-[var(--ink)]" />
        <h2 className="text-base font-bold text-[var(--ink)]">Audit Log</h2>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Riwayat perubahan data member oleh admin.
      </p>

      {loading && slowLoading && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Memuat log…</p>
      )}
      {!loading && (logs?.length ?? 0) === 0 && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Belum ada aktivitas.</p>
      )}

      <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--line)]">
        <table className="w-full text-left text-xs">
          <thead className="bg-[var(--surface-frame)] text-[var(--ink-muted)]">
            <tr>
              <th className="px-2 py-2">Waktu</th>
              <th className="px-2 py-2">Admin</th>
              <th className="px-2 py-2">Aksi</th>
              <th className="px-2 py-2">Ringkasan</th>
            </tr>
          </thead>
          <tbody>
            {(logs ?? []).map((log) => (
              <tr key={log._id} className="border-t border-[var(--line)] align-top">
                <td className="px-2 py-1.5 whitespace-nowrap text-[var(--ink-muted)]">
                  {new Date(log.createdAt).toLocaleString("id-ID")}
                </td>
                <td className="px-2 py-1.5">{log.actorLabel ?? "—"}</td>
                <td className="px-2 py-1.5">
                  <span className="rounded-full bg-[var(--surface-frame)] px-2 py-0.5 font-semibold">
                    {log.action}
                  </span>
                </td>
                <td className="px-2 py-1.5 text-[var(--ink-secondary)]">{auditSummary(log)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function auditSummary(log: AuditLog): string {
  const meta = log.metadata ? safeJson(log.metadata) : null;
  if (log.action === "csv_exported" && meta && typeof meta === "object") {
    const m = meta as { mode?: string; rowCount?: number };
    return `Export ${m.mode ?? ""} (${m.rowCount ?? 0} baris)`;
  }
  if (log.action === "duplicate_resolved" && meta && typeof meta === "object") {
    return "Ditandai duplicate dari baris canonical";
  }
  if (log.before && log.after) return "Perubahan data baris";
  return log.memberDatabaseRowId ? "Baris diubah" : "—";
}

// ---------------------------------------------------------------------------
// Row Edit drawer
// ---------------------------------------------------------------------------

const EDIT_STATUS_OPTIONS: MemberStatus[] = [
  "unclaimed",
  "claimed",
  "needs_review",
  "duplicate",
  "inactive",
];

function RowEditDrawer({ row, onClose }: { row: MemberRowDto; onClose: () => void }) {
  const update = useAdminMutation(anyApi.memberDatabaseAdmin.updateMemberDatabaseRow);
  const [form, setForm] = useState({
    displayName: row.displayName ?? "",
    plpUsername: row.plpUsername ?? "",
    mlbbNickname: row.mlbbNickname ?? "",
    mlbbId: row.mlbbId ?? "",
    role: row.role ?? "",
    rank: row.rank ?? "",
    city: row.city ?? "",
    province: row.province ?? "",
    email: row.email ?? "",
    phone: row.phone ?? "",
    status: row.status as MemberStatus,
  });
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setBusy(true);
    try {
      await update({
        rowId: row._id as never,
        patch: {
          displayName: form.displayName,
          plpUsername: form.plpUsername,
          mlbbNickname: form.mlbbNickname,
          mlbbId: form.mlbbId,
          role: form.role,
          rank: form.rank,
          city: form.city,
          province: form.province,
          email: form.email,
          phone: form.phone,
          status: form.status,
        },
      });
      toast.success("Data member berhasil diperbarui.");
      onClose();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal update data member."));
    } finally {
      setBusy(false);
    }
  }

  const fields: { key: keyof typeof form; label: string }[] = [
    { key: "displayName", label: "Nama" },
    { key: "plpUsername", label: "Username PLP" },
    { key: "mlbbNickname", label: "Nickname MLBB" },
    { key: "mlbbId", label: "ID MLBB" },
    { key: "role", label: "Role" },
    { key: "rank", label: "Rank" },
    { key: "city", label: "Kota" },
    { key: "province", label: "Provinsi" },
    { key: "email", label: "Email" },
    { key: "phone", label: "No. HP / WA" },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="soft-card max-h-[88vh] w-full max-w-lg overflow-y-auto p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[var(--ink)]">Edit Data Member</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {row.status === "claimed" && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Data ini sudah tersambung ke akun member. Edit dengan hati-hati, pak.</span>
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {fields.map((f) => (
            <label key={f.key} className="block">
              <span className="text-xs font-semibold text-[var(--ink-muted)]">{f.label}</span>
              <input
                value={form[f.key]}
                onChange={(e) => set(f.key, e.target.value)}
                className="soft-input mt-1 w-full"
              />
            </label>
          ))}
          <label className="block">
            <span className="text-xs font-semibold text-[var(--ink-muted)]">Status</span>
            <SoftSelect
              value={form.status}
              onValueChange={(value) => set("status", value)}
              triggerClassName="mt-1 w-full"
            >
              {EDIT_STATUS_OPTIONS.map((s) => (
                <SoftSelectItem key={s} value={s}>
                  {s}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </label>
        </div>

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="soft-button-primary disabled:opacity-50"
          >
            {busy ? "Menyimpan…" : "Simpan Perubahan"}
          </button>
          <button type="button" onClick={onClose} className="soft-button-secondary">
            Batal
          </button>
        </div>
      </div>
    </div>
  );
}
