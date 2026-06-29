import { useEffect, useState } from "react";
import { listAuditLogsByRoom } from "@/lib/audit-log";
import { formatAuditLine, type AuditLogRow } from "@/lib/audit-log-format";
import type { AdminAuditLogPanelProps } from "./types";

export function AdminAuditLogPanel({ roomId, reloadSignal }: AdminAuditLogPanelProps) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!open) return;
    setLoading(true);
    (async () => {
      const fetched = await listAuditLogsByRoom(roomId, 20);
      if (cancelled) return;
      setRows(fetched);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, roomId, reloadSignal]);

  return (
    <section className="mb-6 soft-card p-4">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-3 text-left"
        aria-expanded={open}
      >
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            Riwayat Admin
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            20 aksi admin terakhir di room ini. Bukan login — hanya label dari kolom &ldquo;Admin
            aktif&rdquo;.
          </p>
        </div>
        <span className="shrink-0 text-xs font-semibold text-[var(--ink-secondary)]">
          {open ? "Tutup" : "Buka"}
        </span>
      </button>
      {open && (
        <div className="mt-3 border-t border-[var(--line)] pt-3">
          {loading ? (
            <div className="text-xs text-muted-foreground">Memuat...</div>
          ) : rows.length === 0 ? (
            <div className="text-xs text-muted-foreground">Belum ada aksi admin di room ini.</div>
          ) : (
            <ul className="space-y-1.5">
              {rows.map((row) => (
                <li
                  key={row._id}
                  className="rounded-md bg-[var(--surface-frame)] px-3 py-1.5 text-xs text-[var(--ink-secondary)]"
                >
                  {formatAuditLine(row)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
