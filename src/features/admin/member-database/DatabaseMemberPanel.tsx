import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { anyApi } from "convex/server";
import { FileSpreadsheet, X, CheckCircle2 } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import {
  autoMapColumns,
  classifyImport,
  summarizeImport,
  importTransition,
  TARGET_FIELDS,
  TARGET_FIELD_LABELS,
  type ColumnMapping,
  type ColumnTarget,
  type ImportState,
  type ImportEvent,
  type ClassifiedRow,
  type SheetTable,
} from "@/lib/member-import";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { type AdminTab } from "./types";
import { parseMemberFile, sourceFromFileName } from "./model";
import { UploadCard, SummaryBar, PreviewTable, TabBar } from "./components/ImportControls";
import { Stat, TopStats } from "./components/MemberDatabasePresentation";
import { AdminAwareBoundary } from "./MemberDatabaseBoundary";
import { MemberDatabaseTable } from "./components/MemberDatabaseTable";
import { ImportHistoryTab } from "./components/ImportHistoryTab";
import { DuplicateResolverTab } from "./components/DuplicateResolverTab";
import { PendingClaimsSection } from "./components/MemberClaimsSection";
import { AuditLogTab } from "./components/AuditLogTab";
import {
  getSupabaseDevRoomsEnvFromVite,
  isSupabaseDevMemberDatabaseEnabled,
} from "@/lib/plp-supabase-dev-config";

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
// Importer panel (state machine driven)
// ---------------------------------------------------------------------------

export function DatabaseMemberPanel() {
  const supabaseMemberDatabase = isSupabaseDevMemberDatabaseEnabled(
    getSupabaseDevRoomsEnvFromVite(),
  );
  if (supabaseMemberDatabase) {
    return (
      <div className="mx-auto max-w-5xl space-y-6">
        <section className="soft-card p-5 sm:p-6">
          <h1 className="text-lg font-bold text-[var(--ink)]">Review Klaim Member</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Tinjau klaim dari akun member, lalu sambungkan baris yang sudah dikonfirmasi.
          </p>
        </section>
        <AdminAwareBoundary label="Klaim Member">
          <PendingClaimsSection />
        </AdminAwareBoundary>
      </div>
    );
  }
  return <ConvexDatabaseMemberPanel />;
}

function ConvexDatabaseMemberPanel() {
  const [machine, setMachine] = useState<ImportState>("idle");
  const machineRef = useRef<ImportState>("idle");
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
  const markImportFailed = useAdminMutation(anyApi.memberDatabase.markMemberImportFailed);

  // Drive the state machine; surface rejected transitions for debugging.
  function dispatch(event: ImportEvent): boolean {
    const result = importTransition(machineRef.current, event);
    if (!result.ok) return false;
    machineRef.current = result.state;
    setMachine(result.state);
    return true;
  }

  function setMachineState(next: ImportState) {
    machineRef.current = next;
    setMachine(next);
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
      setMachineState("mapping");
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
    if (machine === "preview") setMachineState("mapping");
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
    let importId: string | undefined;
    try {
      importId = (await createImport({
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
      const errorMessage = extractErrorMessage(
        e,
        "Gagal import. Cek Riwayat Import sebelum mencoba lagi.",
      );
      let failureRecordError: string | null = null;
      if (importId) {
        try {
          const result = (await markImportFailed({
            importId: importId as never,
            errorMessage: errorMessage.slice(0, 300),
          })) as { status: "failed" | "imported" };
          if (result.status === "imported") {
            dispatch({ type: "import_success" });
            toast.success("Import sudah tersimpan dan dikonfirmasi di riwayat.");
            return;
          }
        } catch (markError) {
          failureRecordError = extractErrorMessage(
            markError,
            "Status gagal tidak dapat disimpan ke Riwayat Import.",
          );
        }
      }
      dispatch({ type: "import_failed" });
      toast.error(
        failureRecordError
          ? `${errorMessage} Status gagal tidak dapat disimpan: ${failureRecordError}`
          : importId
            ? `${errorMessage} Import ditandai gagal; periksa Riwayat Import sebelum mengulang.`
            : errorMessage,
      );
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
                  onClick={() => setMachineState("mapping")}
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
      {tab === "audit" && (
        <AdminAwareBoundary label="Audit Log">
          <AuditLogTab />
        </AdminAwareBoundary>
      )}
    </div>
  );
}
