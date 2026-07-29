import { useUser } from "@clerk/tanstack-react-start";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useConvex, useConvexAuth, useConvexConnectionState, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { AlertCircle, Bell, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { RouteErrorBoundary } from "../components/RouteErrorBoundary";
import { formatNotificationDateTimeWib } from "../lib/history-date";
import {
  classifyNotificationPage,
  mergeNotificationItems,
  resolveInboxLifecycle,
  type NotificationListItem,
  type NotificationPage,
} from "../lib/notification-center";

export const Route = createFileRoute("/inbox")({
  head: () => ({ meta: [{ title: "Inbox — Pak Login Pak" }] }),
  component: InboxPage,
});

function InboxPage() {
  const { isAuthenticated: convexAuthenticated } = useConvexAuth();
  const connection = useConvexConnectionState();
  return (
    <main className="page-shell calm overflow-x-hidden">
      <div className="page-frame mx-auto max-w-2xl py-8">
        <header className="mb-6">
          <p className="eyebrow">Notifikasi</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-[28px]">
            Inbox
          </h1>
        </header>
        <RouteErrorBoundary
          key={`inbox-${convexAuthenticated}-${connection.connectionCount}`}
          fallback={(retry) => (
            <InboxMessage
              title="Inbox belum berhasil dimuat."
              description="Periksa koneksi lalu coba lagi."
              onRetry={retry}
            />
          )}
        >
          <InboxQuery />
        </RouteErrorBoundary>
      </div>
    </main>
  );
}

function InboxQuery() {
  const [attempt, setAttempt] = useState(0);
  return <InboxQueryAttempt key={attempt} retry={() => setAttempt((value) => value + 1)} />;
}

function InboxQueryAttempt({ retry }: { retry: () => void }) {
  const { user, isLoaded } = useUser();
  const { isLoading: convexAuthLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const connection = useConvexConnectionState();
  const convex = useConvex();
  const firstResult = useQuery(
    anyApi.notifications.listMine,
    isLoaded && user && convexAuthenticated
      ? { paginationOpts: { numItems: 20, cursor: null } }
      : "skip",
  );
  const [extraItems, setExtraItems] = useState<NotificationListItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [paginationDone, setPaginationDone] = useState(false);
  const [lifecycle, setLifecycle] = useState<
    "ready" | "loading_more" | "load_more_error" | "complete"
  >("ready");
  const loadMoreStarted = useRef(false);
  const classification = classifyNotificationPage(isLoaded ? firstResult : undefined);
  const lastPage = useRef<NotificationPage | undefined>(undefined);
  if ("data" in classification) lastPage.current = classification.data;
  const safePage = "data" in classification ? classification.data : lastPage.current;
  const inboxLifecycle = resolveInboxLifecycle({
    clerkLoaded: isLoaded,
    userPresent: Boolean(user),
    convexAuthLoading,
    convexAuthenticated,
    isWebSocketConnected: connection.isWebSocketConnected,
    hasEverConnected: connection.hasEverConnected,
    page: safePage,
    malformed: classification.state === "malformed",
  });

  if (inboxLifecycle === "initial_loading") {
    return (
      <div className="space-y-3" aria-label="Memuat Inbox">
        {[0, 1, 2].map((row) => (
          <div key={row} className="h-24 animate-pulse rounded-2xl bg-[var(--surface-frame)]" />
        ))}
      </div>
    );
  }

  if (inboxLifecycle === "recoverable_error" && !safePage) {
    return (
      <InboxMessage
        title="Inbox belum berhasil dimuat."
        description="Periksa koneksi lalu coba lagi."
        onRetry={retry}
      />
    );
  }

  if (inboxLifecycle === "unauthenticated") {
    return (
      <InboxMessage
        title="Sesi Inbox belum tersedia."
        description="Selesaikan login lalu buka Inbox kembali."
        onRetry={retry}
      />
    );
  }

  if (safePage?.page.length === 0 && safePage.isDone && extraItems.length === 0) {
    return (
      <div className="space-y-3">
        <InboxConnectionStatus lifecycle={inboxLifecycle} onRetry={retry} />
        <div className="soft-card flex flex-col items-center gap-3 p-10 text-center">
          <Bell className="h-7 w-7 text-[var(--ink-muted)]" aria-hidden />
          <div>
            <p className="text-base font-semibold text-[var(--ink)]">Belum ada notifikasi.</p>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Notifikasi penting dari Pak Login Pak akan tersimpan di sini.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!safePage) {
    return (
      <InboxMessage
        title="Inbox belum berhasil dimuat."
        description="Periksa koneksi lalu coba lagi."
        onRetry={retry}
      />
    );
  }

  const firstPage = safePage;
  const items = mergeNotificationItems(firstPage.page, extraItems);
  const cursor = nextCursor ?? firstPage.continueCursor;
  const isDone = paginationDone || (nextCursor === null && firstPage.isDone);
  const currentLifecycle = isDone ? "complete" : lifecycle;

  const loadMore = async () => {
    if (isDone || !cursor || loadMoreStarted.current) return;
    loadMoreStarted.current = true;
    setLifecycle("loading_more");
    try {
      const result = classifyNotificationPage(
        await convex.query(anyApi.notifications.listMine, {
          paginationOpts: { numItems: 20, cursor },
        }),
      );
      if (!("data" in result)) throw new Error("Malformed Inbox page");
      setExtraItems((current) => mergeNotificationItems(current, result.data.page));
      setNextCursor(result.data.continueCursor);
      setPaginationDone(result.data.isDone);
      setLifecycle(result.data.isDone ? "complete" : "ready");
    } catch {
      setLifecycle("load_more_error");
    } finally {
      loadMoreStarted.current = false;
    }
  };

  return (
    <InboxReady
      page={{ page: items, isDone, continueCursor: cursor }}
      lifecycle={currentLifecycle}
      connectionLifecycle={inboxLifecycle}
      invalidRowCount={
        "invalidRowCount" in classification ? (classification.invalidRowCount ?? 0) : 0
      }
      onLoadMore={loadMore}
      onRetry={retry}
    />
  );
}

function InboxReady({
  page,
  lifecycle,
  connectionLifecycle,
  invalidRowCount,
  onLoadMore,
  onRetry,
}: {
  page: NotificationPage;
  lifecycle: "ready" | "loading_more" | "load_more_error" | "complete";
  connectionLifecycle: ReturnType<typeof resolveInboxLifecycle>;
  invalidRowCount: number;
  onLoadMore: () => void;
  onRetry: () => void;
}) {
  return (
    <div className="space-y-3">
      <InboxConnectionStatus lifecycle={connectionLifecycle} onRetry={onRetry} />
      {invalidRowCount > 0 ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="status">
          {invalidRowCount} notifikasi rusak disembunyikan dengan aman.
        </p>
      ) : null}
      <ul className="space-y-3">
        {page.page.map((notification) => (
          <RouteErrorBoundary
            key={notification.notificationId}
            fallback={
              <li className="soft-card p-4 text-sm text-[var(--ink-muted)]">
                Pesan ini tidak dapat ditampilkan.
              </li>
            }
          >
            <NotificationCard notification={notification} />
          </RouteErrorBoundary>
        ))}
      </ul>

      {lifecycle === "load_more_error" ? (
        <div className="soft-card flex items-center justify-between gap-3 p-4 text-sm">
          <span className="text-[var(--ink-secondary)]">Notifikasi berikutnya belum dimuat.</span>
          <button type="button" onClick={onLoadMore} className="soft-button-secondary min-h-11">
            Coba Lagi
          </button>
        </div>
      ) : lifecycle === "complete" ? (
        <p className="py-3 text-center text-xs text-[var(--ink-muted)]">
          Semua notifikasi sudah tampil.
        </p>
      ) : (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={lifecycle === "loading_more"}
          className="soft-button-secondary min-h-11 w-full disabled:opacity-60"
        >
          {lifecycle === "loading_more" ? "Memuat…" : "Muat Lebih Banyak"}
        </button>
      )}
    </div>
  );
}

function NotificationCard({ notification }: { notification: NotificationListItem }) {
  const unread = notification.readAt === null;
  return (
    <li>
      <Link
        to="/inbox/$notificationId"
        params={{ notificationId: notification.notificationId }}
        preload={false}
        className={`soft-card flex min-h-24 items-start gap-3 p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)] ${
          unread ? "bg-[var(--surface-frame)]" : ""
        }`}
      >
        <span className="relative mt-0.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--ink-secondary)]">
          <Bell className="h-5 w-5" aria-hidden />
          {unread ? (
            <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-[var(--surface)] bg-red-600">
              <span className="sr-only">Belum dibaca</span>
            </span>
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start gap-2">
            <span
              className={`min-w-0 flex-1 text-sm text-[var(--ink)] ${unread ? "font-bold" : "font-semibold"}`}
            >
              {notification.title}
            </span>
            {notification.priority === "high" ? (
              <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                Penting
              </span>
            ) : null}
          </span>
          <span className="mt-1 line-clamp-2 text-sm text-[var(--ink-secondary)]">
            {notification.bodyPreview}
          </span>
          <span className="mt-2 block text-xs text-[var(--ink-muted)]">
            {formatNotificationDateTimeWib(notification.createdAt)}
          </span>
        </span>
        <ChevronRight className="mt-3 h-4 w-4 shrink-0 text-[var(--ink-muted)]" aria-hidden />
      </Link>
    </li>
  );
}

function InboxConnectionStatus({
  lifecycle,
  onRetry,
}: {
  lifecycle: ReturnType<typeof resolveInboxLifecycle>;
  onRetry?: () => void;
}) {
  if (lifecycle === "reconnecting") {
    return (
      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="status">
        Menyambungkan kembali Inbox… Daftar terakhir tetap dapat dibaca.
      </p>
    );
  }
  if (lifecycle === "refreshing") {
    return (
      <p
        className="rounded-xl bg-[var(--surface-frame)] p-3 text-sm text-[var(--ink-secondary)]"
        role="status"
      >
        Sesi sedang diperbarui…
      </p>
    );
  }
  if (lifecycle === "recoverable_error") {
    return (
      <div
        className="flex items-center justify-between gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"
        role="alert"
      >
        <span>Inbox sementara tidak dapat dimuat.</span>
        {onRetry ? (
          <button type="button" onClick={onRetry} className="soft-button-secondary min-h-11">
            Coba Lagi
          </button>
        ) : null}
      </div>
    );
  }
  return null;
}

function InboxMessage({
  title,
  description,
  onRetry,
}: {
  title: string;
  description: string;
  onRetry: () => void;
}) {
  return (
    <div className="soft-card flex flex-col items-center gap-3 p-10 text-center">
      <AlertCircle className="h-7 w-7 text-[var(--ink-muted)]" aria-hidden />
      <div>
        <p className="text-base font-semibold text-[var(--ink)]">{title}</p>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">{description}</p>
      </div>
      <button type="button" onClick={onRetry} className="soft-button-secondary min-h-11">
        Coba Lagi
      </button>
    </div>
  );
}
