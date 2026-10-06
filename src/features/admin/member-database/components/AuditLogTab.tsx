import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { ScrollText } from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { type AuditLog } from "./../types";
import { safeJson } from "./../model";

export function AuditLogTab() {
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
