import { createFileRoute } from "@tanstack/react-router";
import { useConvex, useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Bell, CheckCircle2, Circle, ExternalLink, Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { getAdminToken } from "@/lib/admin-auth";
import { formatNotificationDateTimeWib } from "@/lib/history-date";

export const Route = createFileRoute("/admin_/inbox")({
  head: () => ({
    meta: [
      { title: "Inbox Admin — Pak Login Pak" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminInboxRoute,
});

type InboxFilter = "all" | "unread" | "resolved";

type AdminInboxRow = {
  notificationId: string;
  title: string;
  bodyPreview: string;
  createdAt: number;
  readAt: number | null;
  resolvedAt: number | null;
  action: { label: string; target?: string } | null;
};

type AdminInboxPage = {
  page: AdminInboxRow[];
  isDone: boolean;
  continueCursor: string;
};

function AdminInboxRoute() {
  const [authed, setAuthed] = useState(false);
  useEffect(() => setAuthed(getAdminToken() !== null), []);

  if (!authed) {
    return <AdminLoginGate pageTitle="Inbox Admin" onUnlock={() => setAuthed(true)} />;
  }

  return (
    <AdminShell currentPath="/admin/inbox">
      <RouteErrorBoundary label="Inbox Admin">
        <AdminInboxContent />
      </RouteErrorBoundary>
    </AdminShell>
  );
}

function AdminInboxContent() {
  const adminToken = typeof window === "undefined" ? null : getAdminToken();
  const convex = useConvex();
  const markRead = useMutation(anyApi.notifications.markAdminRead);
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [extraRows, setExtraRows] = useState<AdminInboxRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [paginationDone, setPaginationDone] = useState(false);
  const [loadState, setLoadState] = useState<"ready" | "loading" | "error">("ready");
  const loadStarted = useRef(false);
  const firstPage = useQuery(
    anyApi.notifications.listAdminMine,
    adminToken
      ? {
          adminToken,
          filter,
          paginationOpts: { numItems: 20, cursor: null },
        }
      : "skip",
  ) as AdminInboxPage | undefined;

  useEffect(() => {
    setExtraRows([]);
    setNextCursor(null);
    setPaginationDone(false);
    setLoadState("ready");
  }, [filter]);

  const rows = useMemo(() => {
    const merged = [...(firstPage?.page ?? []), ...extraRows];
    return merged.filter(
      (row, index) => merged.findIndex((candidate) => candidate.notificationId === row.notificationId) === index,
    );
  }, [extraRows, firstPage?.page]);
  const cursor = nextCursor ?? firstPage?.continueCursor ?? "";
  const isDone = paginationDone || Boolean(firstPage?.isDone && nextCursor === null);

  async function openNotification(row: AdminInboxRow) {
    if (adminToken && row.readAt === null) {
      await markRead({ adminToken, notificationId: row.notificationId });
    }
    if (row.action?.target) window.location.assign(row.action.target);
  }

  async function loadMore() {
    if (!adminToken || isDone || !cursor || loadStarted.current) return;
    loadStarted.current = true;
    setLoadState("loading");
    try {
      const result = (await convex.query(anyApi.notifications.listAdminMine, {
        adminToken,
        filter,
        paginationOpts: { numItems: 20, cursor },
      })) as AdminInboxPage;
      setExtraRows((current) => [...current, ...result.page]);
      setNextCursor(result.continueCursor);
      setPaginationDone(result.isDone);
      setLoadState("ready");
    } catch {
      setLoadState("error");
    } finally {
      loadStarted.current = false;
    }
  }

  return (
    <div className="space-y-5">
      <section className="soft-card flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
        <div>
          <p className="eyebrow">Notifikasi operasional</p>
          <h2 className="hero-display-sm mt-1">Inbox Admin</h2>
          <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
            Riwayat pekerjaan admin tetap tersedia setelah notifikasi dibaca atau diselesaikan.
          </p>
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Filter Inbox Admin">
          {(
            [
              ["all", "Semua"],
              ["unread", "Belum Dibaca"],
              ["resolved", "Selesai"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={`rounded-full border px-3 py-2 text-xs font-bold transition-colors ${
                filter === value
                  ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]"
                  : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--ink-muted)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {!firstPage ? (
        <div className="soft-card flex items-center gap-3 p-6 text-sm text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat Inbox Admin…
        </div>
      ) : rows.length === 0 ? (
        <div className="soft-card flex flex-col items-center gap-3 p-10 text-center">
          <Bell className="h-7 w-7 text-[var(--ink-muted)]" aria-hidden />
          <p className="font-semibold text-[var(--ink)]">Tidak ada notifikasi pada filter ini.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <article
              key={row.notificationId}
              className={`soft-card flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5 ${
                row.resolvedAt !== null ? "opacity-75" : ""
              }`}
            >
              <div className="flex min-w-0 gap-3">
                {row.readAt === null ? (
                  <Circle className="mt-1 h-3 w-3 shrink-0 fill-amber-500 text-amber-500" aria-label="Belum dibaca" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]" aria-label="Sudah dibaca" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-[var(--ink)]">{row.title}</h3>
                    <span
                      className={`rounded-full px-2 py-1 text-[10px] font-bold ${
                        row.resolvedAt !== null
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {row.resolvedAt !== null ? "Selesai" : "Aktif"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    {row.bodyPreview}
                  </p>
                  <p className="mt-2 text-xs text-[var(--ink-muted)]">
                    {formatNotificationDateTimeWib(row.createdAt)}
                  </p>
                </div>
              </div>
              {row.action ? (
                <button
                  type="button"
                  onClick={() => void openNotification(row)}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--line)] px-3 py-2 text-sm font-bold text-[var(--ink)] hover:border-[var(--ink-muted)]"
                >
                  {row.action.label}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </button>
              ) : null}
            </article>
          ))}
          {!isDone ? (
            <div className="flex flex-col items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadState === "loading"}
                className="rounded-xl border border-[var(--line)] px-4 py-2 text-sm font-bold text-[var(--ink)] hover:border-[var(--ink-muted)] disabled:cursor-wait disabled:opacity-60"
              >
                {loadState === "loading" ? "Memuat…" : "Muat Lebih Banyak"}
              </button>
              {loadState === "error" ? (
                <p className="text-xs text-rose-700">Gagal memuat halaman berikutnya.</p>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
