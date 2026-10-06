import { useState } from "react";
import { toast } from "sonner";
import { useQuery, useConvex } from "convex/react";
import { anyApi } from "convex/server";
import { Download, History } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { EXPORT_COLUMNS, toCsv, buildExportFilename } from "@/lib/member-admin";
import { type ImportListItem, type ImportDetail } from "./../types";
import { downloadCsv, safeJson } from "./../model";

export function ImportHistoryTab({ onFilterByImport }: { onFilterByImport: (id: string) => void }) {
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
