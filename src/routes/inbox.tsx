import { useUser } from "@clerk/tanstack-react-start";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useConvex, useConvexAuth, useConvexConnectionState, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Bell, WarningCircle } from "@phosphor-icons/react/ssr";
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
    // Pen VElCb (390) / s3nPVd (1440); list, empty and loading states extend it.
    <main className="plp-m-page plp-m-inbox">
      <section className="plp-m-intro">
        <h1 className="plp-m-page-title">Inbox</h1>
        <p className="plp-m-body-secondary">Pengumuman dan informasi komunitas.</p>
      </section>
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
      <div className="plp-m-inbox-loading" aria-busy="true" aria-label="Memuat Inbox">
        {[0, 1, 2].map((row) => (
          <div key={row} className="plp-m-skeleton" />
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
      <div className="plp-m-inbox-body">
        <InboxConnectionStatus lifecycle={inboxLifecycle} onRetry={retry} />
        <section className="plp-m-inbox-state">
          <Bell size={28} aria-hidden />
          <h2 className="plp-m-section-title">Belum ada notifikasi.</h2>
          <p className="plp-m-body-secondary">
            Notifikasi penting dari Pak Login Pak akan tersimpan di sini.
          </p>
        </section>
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
    <div className="plp-m-inbox-body">
      <InboxConnectionStatus lifecycle={connectionLifecycle} onRetry={onRetry} />
      {invalidRowCount > 0 ? (
        <p className="plp-m-feedback plp-m-feedback--warning" role="status">
          {invalidRowCount} notifikasi rusak disembunyikan dengan aman.
        </p>
      ) : null}
      <ul className="plp-m-list">
        {page.page.map((notification) => (
          <RouteErrorBoundary
            key={notification.notificationId}
            fallback={
              <li className="plp-m-list-row plp-m-body-secondary">
                Pesan ini tidak dapat ditampilkan.
              </li>
            }
          >
            <NotificationCard notification={notification} />
          </RouteErrorBoundary>
        ))}
      </ul>

      {lifecycle === "load_more_error" ? (
        <div className="plp-m-feedback plp-m-feedback--error" role="alert">
          <p className="plp-m-feedback-title">Notifikasi berikutnya belum dimuat.</p>
          <button type="button" onClick={onLoadMore} className="plp-m-btn plp-m-btn--secondary">
            Coba Lagi
          </button>
        </div>
      ) : lifecycle === "complete" ? (
        <p className="plp-m-list-meta">Semua notifikasi sudah tampil.</p>
      ) : (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={lifecycle === "loading_more"}
          aria-busy={lifecycle === "loading_more" || undefined}
          className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
        >
          {lifecycle === "loading_more" ? "Memuat…" : "Muat Lebih Banyak"}
        </button>
      )}
    </div>
  );
}

// Plain list row: unread is carried by weight, a dot and visible "Belum dibaca" text — never color alone.
function NotificationCard({ notification }: { notification: NotificationListItem }) {
  const unread = notification.readAt === null;
  return (
    <li>
      <Link
        to="/inbox/$notificationId"
        params={{ notificationId: notification.notificationId }}
        preload={false}
        className="plp-m-list-row plp-m-list-row--link plp-m-inbox-row"
        data-unread={unread || undefined}
      >
        <span className="plp-m-list-meta plp-m-inbox-meta">
          {unread ? (
            <span className="plp-m-inbox-unread">
              <span aria-hidden className="plp-m-inbox-dot" />
              Belum dibaca
            </span>
          ) : null}
          {notification.priority === "high" ? <span>Penting</span> : null}
          <span>{formatNotificationDateTimeWib(notification.createdAt)}</span>
        </span>
        <span className="plp-m-subheading">{notification.title}</span>
        <span className="plp-m-body-secondary plp-m-clamp-2">{notification.bodyPreview}</span>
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
      <p className="plp-m-feedback plp-m-feedback--warning" role="status">
        Menyambungkan kembali Inbox… Daftar terakhir tetap dapat dibaca.
      </p>
    );
  }
  if (lifecycle === "refreshing") {
    return (
      <p className="plp-m-feedback" role="status">
        Sesi sedang diperbarui…
      </p>
    );
  }
  if (lifecycle === "recoverable_error") {
    return (
      <div className="plp-m-feedback plp-m-feedback--warning" role="alert">
        <p className="plp-m-feedback-title">Inbox sementara tidak dapat dimuat.</p>
        {onRetry ? (
          <button type="button" onClick={onRetry} className="plp-m-btn plp-m-btn--secondary">
            Coba Lagi
          </button>
        ) : null}
      </div>
    );
  }
  return null;
}

// Pen WsZ8X / SpHbE "Inbox load error".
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
    <section className="plp-m-inbox-state plp-m-inbox-state--error" role="alert">
      <WarningCircle size={28} aria-hidden />
      <h2 className="plp-m-section-title">{title}</h2>
      <p className="plp-m-body-secondary">{description}</p>
      <button type="button" onClick={onRetry} className="plp-m-btn plp-m-inbox-retry">
        Coba lagi
      </button>
    </section>
  );
}
