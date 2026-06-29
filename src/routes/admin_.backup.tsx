// Phase 11A — Backup Center (admin-only CSV snapshot export).
//
// Admin exports safe CSV snapshots of key PLP data from Convex for
// archive/audit. Read-only: Convex stays the source of truth. No
// two-way sync, no import-back, no Google Sheets (yet), no file storage
// — the CSV is generated + downloaded client-side and each export is
// logged to `backupExports` for history.
//
// All data comes from admin-gated queries in convex/backups.ts that
// return SAFE shaped rows only (no rawRow, push secrets, or audit
// before/after). The column whitelist lives in src/lib/backup-export.ts.

import { createFileRoute, Link } from "@tanstack/react-router";
import { Component, useState } from "react";
import { toast } from "sonner";
import { useQuery, useConvex, useAction } from "convex/react";
import { anyApi } from "convex/server";
import { ArrowLeft, DatabaseBackup, Download, ShieldCheck, Info, Sheet } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken, logoutAdmin } from "@/lib/admin-auth";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { isAdminSessionError } from "@/lib/admin-session-error";
import { toCsv } from "@/lib/member-admin";
import { BACKUP_DATASETS, buildBackupFilename, type BackupType } from "@/lib/backup-export";

export const Route = createFileRoute("/admin_/backup")({
  head: () => ({ meta: [{ title: "Backup Center — Admin" }] }),
  component: BackupCenterRoute,
});

// Map each dataset to its admin-only export query in convex/backups.ts.
const EXPORT_FN: Record<BackupType, string> = {
  member_database: "exportMemberDatabaseBackup",
  profiles: "exportProfilesBackup",
  rooms: "exportRoomsBackup",
  participants: "exportParticipantsBackup",
  claims: "exportClaimsBackup",
  audit_logs: "exportAuditLogsBackup",
  push_summary: "exportPushSummaryBackup",
};

// ---------------------------------------------------------------------------
// Gate
// ---------------------------------------------------------------------------

function BackupCenterRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  if (!unlocked)
    return <AdminLoginGate pageTitle="Backup Center" onUnlock={() => setUnlocked(true)} />;
  return (
    <BackupAwareBoundary>
      <BackupPanel />
    </BackupAwareBoundary>
  );
}

// Local containment: a query/render crash shows a friendly local
// fallback (admin-session errors → "login admin ulang") instead of the
// global "This page didn't load".
class BackupAwareBoundary extends Component<{ children: React.ReactNode }, { error: unknown }> {
  state: { error: unknown } = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    if (this.state.error == null) return this.props.children;
    if (isAdminSessionError(this.state.error)) return <AdminSessionExpiredNotice />;
    return (
      <section className="soft-card m-4 p-5 text-sm text-[var(--ink-secondary)]">
        Backup Center gagal dimuat, pak. Coba refresh atau cek data admin.
      </section>
    );
  }
}

function AdminSessionExpiredNotice() {
  const [busy, setBusy] = useState(false);
  return (
    <section className="soft-card m-4 p-5">
      <p className="text-sm font-semibold text-[var(--ink)]">Sesi admin tidak valid, pak.</p>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        Sesi admin lu kadaluarsa atau dari device/deploy lama. Login admin ulang ya.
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
// Panel
// ---------------------------------------------------------------------------

type BackupHistoryRow = {
  _id: string;
  backupType: BackupType;
  format: string;
  status: "created" | "failed";
  rowCount: number;
  fileName: string;
  createdBy: string;
  createdAt: number;
  target?: "csv" | "google_sheets";
  sheetTitle?: string;
};

type SheetsStatus = {
  configured: boolean;
  hasSpreadsheetId: boolean;
  hasServiceAccountEmail: boolean;
  hasPrivateKey: boolean;
  spreadsheetIdMasked?: string;
};

function BackupPanel() {
  const adminToken = getAdminToken();
  const convex = useConvex();
  const recordBackup = useAdminMutation(anyApi.backups.recordBackupExport);
  const exportToSheets = useAction(anyApi.sheetsBackupActions.exportBackupToGoogleSheets);
  const [busyType, setBusyType] = useState<BackupType | null>(null);
  const [sheetsBusyType, setSheetsBusyType] = useState<BackupType | null>(null);

  const counts = useQuery(anyApi.backups.getBackupCounts, adminToken ? { adminToken } : "skip") as
    | Record<BackupType, number>
    | undefined;

  const sheetsStatus = useQuery(
    anyApi.sheetsBackup.getGoogleSheetsBackupStatus,
    adminToken ? { adminToken } : "skip",
  ) as SheetsStatus | undefined;

  const history = useQuery(
    anyApi.backups.listBackupExports,
    adminToken ? { adminToken, limit: 50 } : "skip",
  ) as BackupHistoryRow[] | undefined;

  async function handleSheetsExport(type: BackupType) {
    if (!adminToken || sheetsBusyType) return;
    const dataset = BACKUP_DATASETS.find((d) => d.id === type);
    if (!dataset) return;
    setSheetsBusyType(type);
    try {
      const res = (await exportToSheets({ backupType: type })) as {
        ok: boolean;
        rowCount: number;
        sheetTitle: string;
      };
      toast.success(
        `Snapshot berhasil dikirim ke Google Sheets: ${res.sheetTitle} (${res.rowCount} baris).`,
      );
    } catch (e) {
      toast.error(
        extractErrorMessage(
          e,
          "Google Sheets export gagal, pak. Cek konfigurasi service account dan akses spreadsheet.",
        ),
      );
    } finally {
      setSheetsBusyType(null);
    }
  }

  async function handleExport(type: BackupType) {
    if (!adminToken || busyType) return;
    const dataset = BACKUP_DATASETS.find((d) => d.id === type);
    if (!dataset) return;
    setBusyType(type);
    const fileName = buildBackupFilename(type, new Date());
    try {
      const data = (await convex.query(anyApi.backups[EXPORT_FN[type]], {
        adminToken,
      })) as { rows: Array<Record<string, unknown>>; total: number; capped: boolean };

      if (!data || data.total === 0) {
        toast.message(`Belum ada data untuk ${dataset.label}, pak.`);
        return;
      }

      const csv = toCsv(data.rows, dataset.columns);
      downloadCsv(fileName, csv);
      await recordBackup({
        backupType: type,
        rowCount: data.total,
        fileName,
        status: "created",
      });
      toast.success(
        `Backup ${dataset.label} siap: ${data.total} baris${data.capped ? " (terpotong di batas aman)" : ""}.`,
      );
    } catch (e) {
      // Best-effort failure log (ignore secondary errors).
      try {
        await recordBackup({
          backupType: type,
          rowCount: 0,
          fileName,
          status: "failed",
          errorMessage: extractErrorMessage(e, "Gagal export").slice(0, 300),
        });
      } catch {
        /* ignore */
      }
      toast.error(extractErrorMessage(e, `Gagal export ${dataset.label}.`));
    } finally {
      setBusyType(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link
          to="/admin"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)]"
          aria-label="Kembali ke admin"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="flex items-center gap-2">
          <DatabaseBackup className="h-5 w-5 text-[var(--ink)]" />
          <h1 className="text-lg font-semibold text-[var(--ink)]">Backup Center</h1>
        </div>
      </div>
      <p className="mt-2 text-sm text-[var(--ink-secondary)]">
        Export snapshot data PLP ke CSV untuk arsip dan audit. Convex tetap jadi source of truth.
      </p>

      {/* Warning */}
      <div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--hairline)] bg-[var(--surface-frame)] p-3 text-sm text-[var(--ink-secondary)]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink)]" />
        <span>
          Backup ini hanya export snapshot. Tidak ada sync dua arah dan tidak akan overwrite data
          Convex. Data sensitif (raw spreadsheet, endpoint/secret push, dump audit) tidak ikut
          terexport.
        </span>
      </div>

      {/* Google Sheets snapshot status panel */}
      <section className="mt-4 soft-card p-4">
        <div className="flex items-center gap-2">
          <Sheet className="h-4 w-4 text-[var(--ink)]" />
          <h2 className="text-sm font-semibold text-[var(--ink)]">Google Sheets Snapshot</h2>
        </div>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
          Export satu arah dari Convex ke Google Sheets. Tidak ada sync dua arah.
        </p>
        <div className="mt-2 text-xs">
          {sheetsStatus === undefined ? (
            <span className="text-[var(--ink-secondary)]">Cek konfigurasi…</span>
          ) : sheetsStatus.configured ? (
            <span className="text-emerald-700">
              Terkonfigurasi · Spreadsheet {sheetsStatus.spreadsheetIdMasked ?? "—"}
            </span>
          ) : (
            <span className="text-[var(--ink-secondary)]">
              Google Sheets belum dikonfigurasi. CSV tetap bisa digunakan.
            </span>
          )}
        </div>
      </section>

      {/* Export cards */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {BACKUP_DATASETS.map((dataset) => {
          const count = counts?.[dataset.id];
          const isBusy = busyType === dataset.id;
          const isSheetsBusy = sheetsBusyType === dataset.id;
          const sheetsConfigured = sheetsStatus?.configured === true;
          return (
            <section key={dataset.id} className="soft-card flex flex-col p-4">
              <h2 className="text-sm font-semibold text-[var(--ink)]">{dataset.label}</h2>
              <p className="mt-1 flex-1 text-xs text-[var(--ink-secondary)]">
                {dataset.description}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--ink-secondary)]">
                  {counts === undefined
                    ? "Menghitung…"
                    : `${count ?? 0} ${dataset.id === "push_summary" ? "user" : "baris"}`}
                </span>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy || !!busyType}
                    onClick={() => handleExport(dataset.id)}
                    className="soft-button-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {isBusy ? "Menyiapkan…" : "CSV"}
                  </button>
                  {sheetsConfigured && (
                    <button
                      type="button"
                      disabled={isSheetsBusy || !!sheetsBusyType}
                      onClick={() => handleSheetsExport(dataset.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--hairline)] px-3 py-1.5 text-xs text-[var(--ink)] hover:bg-[var(--surface-frame)] disabled:opacity-50"
                    >
                      <Sheet className="h-3.5 w-3.5" />
                      {isSheetsBusy ? "Mengirim…" : "Sheets"}
                    </button>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {/* Google Sheets — disabled note */}
      <div className="mt-4 flex items-start gap-2 rounded-xl border border-dashed border-[var(--hairline)] p-3 text-xs text-[var(--ink-secondary)]">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>Export Google Sheets menyusul nanti. Untuk sekarang pakai CSV snapshot.</span>
      </div>

      {/* History */}
      <h2 className="mt-7 text-sm font-semibold text-[var(--ink)]">Riwayat Backup</h2>
      <div className="mt-2 overflow-x-auto rounded-xl border border-[var(--hairline)]">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="bg-[var(--surface-frame)] text-[var(--ink-secondary)]">
            <tr>
              <th className="px-3 py-2 font-medium">Tanggal</th>
              <th className="px-3 py-2 font-medium">Jenis</th>
              <th className="px-3 py-2 font-medium">Target</th>
              <th className="px-3 py-2 font-medium">Baris</th>
              <th className="px-3 py-2 font-medium">Dibuat oleh</th>
              <th className="px-3 py-2 font-medium">File / Tab</th>
              <th className="px-3 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {history === undefined ? (
              <tr>
                <td colSpan={7} className="px-3 py-4 text-center text-[var(--ink-secondary)]">
                  Memuat riwayat…
                </td>
              </tr>
            ) : history.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-4 text-center text-[var(--ink-secondary)]">
                  Belum ada backup yang dibuat.
                </td>
              </tr>
            ) : (
              history.map((row) => (
                <tr key={row._id} className="border-t border-[var(--hairline)]">
                  <td className="px-3 py-2 text-[var(--ink-secondary)]">
                    {formatDateTime(row.createdAt)}
                  </td>
                  <td className="px-3 py-2 text-[var(--ink)]">{labelForType(row.backupType)}</td>
                  <td className="px-3 py-2 text-[var(--ink-secondary)]">
                    {row.target === "google_sheets" ? "Google Sheets" : "CSV"}
                  </td>
                  <td className="px-3 py-2 text-[var(--ink-secondary)]">{row.rowCount}</td>
                  <td className="px-3 py-2 text-[var(--ink-secondary)]">{row.createdBy}</td>
                  <td className="px-3 py-2 text-[var(--ink-secondary)]">
                    {row.sheetTitle ?? row.fileName}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={
                        row.status === "created"
                          ? "rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700"
                          : "rounded-full bg-red-100 px-2 py-0.5 text-red-700"
                      }
                    >
                      {row.status === "created" ? "Berhasil" : "Gagal"}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function labelForType(type: BackupType): string {
  return BACKUP_DATASETS.find((d) => d.id === type)?.label ?? type;
}

function formatDateTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(ms);
  }
}

// CSV download helper (UTF-8 with BOM so Excel reads diacritics correctly).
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
