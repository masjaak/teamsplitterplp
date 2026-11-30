import { useConvex, useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useEffect, useMemo, useRef, useState } from "react";
import { getAdminToken } from "@/lib/admin-auth";
import { formatNotificationDateTimeWib } from "@/lib/history-date";

import {
  AdminNote,
  AdminPageHeader,
  AdminRecordTable,
  type AdminRecordColumn,
} from "@/features/admin/shared/AdminPage";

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

export function AdminInboxContent() {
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
      (row, index) =>
        merged.findIndex((candidate) => candidate.notificationId === row.notificationId) === index,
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

  const columns: AdminRecordColumn<AdminInboxRow>[] = [
    {
      header: "Pekerjaan",
      kind: "title",
      cell: (row) => (
        <div>
          <p>{row.title}</p>
          <p className="mt-1 text-sm font-normal text-[var(--ink-secondary)]">{row.bodyPreview}</p>
          <p className="mt-2 text-xs font-normal text-[var(--ink-secondary)]">
            {formatNotificationDateTimeWib(row.createdAt)}
          </p>
        </div>
      ),
    },
    {
      header: "Status",
      cell: (row) =>
        row.resolvedAt !== null
          ? "Selesai"
          : row.readAt === null
            ? "Belum dibaca"
            : "Sudah dibaca · aktif",
    },
    {
      header: "Tujuan",
      kind: "actions",
      cell: (row) =>
        row.action ? (
          <button
            type="button"
            onClick={() => void openNotification(row)}
            className="soft-button-secondary min-h-11"
          >
            {row.action.label}
          </button>
        ) : (
          "Tidak ada tindakan"
        ),
    },
  ];

  return (
    <div className="space-y-6 font-['PLP_Member_Interface']">
      <AdminPageHeader
        title="Inbox admin"
        description="Riwayat pekerjaan admin tetap tersedia setelah notifikasi dibaca atau diselesaikan."
      />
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
            className={
              filter === value ? "soft-button-primary min-h-11" : "soft-button-secondary min-h-11"
            }
          >
            {label}
          </button>
        ))}
      </div>
      <AdminRecordTable
        label="Pekerjaan admin"
        columns={columns}
        rows={firstPage ? rows : undefined}
        rowKey={(row) => row.notificationId}
        template="minmax(0,1.5fr) minmax(0,1fr) minmax(0,1fr)"
        loadingText="Memuat Inbox Admin…"
        emptyText="Tidak ada notifikasi pada filter ini."
      />
      {firstPage && rows.length > 0 && !isDone && (
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadState === "loading"}
            className="soft-button-secondary min-h-11"
          >
            {loadState === "loading" ? "Memuat…" : "Muat Lebih Banyak"}
          </button>
          {loadState === "error" && (
            <p role="alert" className="text-sm text-destructive">
              Gagal memuat halaman berikutnya.
            </p>
          )}
        </div>
      )}
      <AdminNote title="Riwayat tetap tersedia">
        Dibaca bukan berarti pekerjaan selesai. Akses item mengikuti pemilik admin.
      </AdminNote>
    </div>
  );
}
