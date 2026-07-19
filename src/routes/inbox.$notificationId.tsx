import { useUser } from "@clerk/tanstack-react-start";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { ArrowLeft, Bell } from "lucide-react";
import { useEffect, useRef } from "react";
import { RouteErrorBoundary } from "../components/RouteErrorBoundary";
import { formatNotificationDateTimeWib } from "../lib/history-date";
import {
  isSafeNotificationId,
  resolveNotificationAction,
  type NotificationActionType,
  type NotificationType,
} from "../lib/notification-center";

export const Route = createFileRoute("/inbox/$notificationId")({
  head: () => ({ meta: [{ title: "Detail Notifikasi — Pak Login Pak" }] }),
  component: NotificationDetailPage,
});

type NotificationDetail = {
  notificationId: string;
  type: NotificationType;
  title: string;
  body: string;
  priority: "normal" | "high";
  actionType: NotificationActionType;
  actionReference: string | null;
  createdAt: number;
  readAt: number | null;
};

function NotificationDetailPage() {
  const { notificationId } = Route.useParams();
  return (
    <main className="page-shell calm overflow-x-hidden">
      <div className="page-frame mx-auto max-w-2xl py-8">
        <Link
          to="/inbox"
          className="mb-5 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--ink-secondary)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> Kembali ke Inbox
        </Link>
        <RouteErrorBoundary
          fallback={(retry) => (
            <UnavailableNotification onRetry={retry} title="Detail belum berhasil dimuat." />
          )}
        >
          <NotificationDetailQuery notificationId={notificationId} />
        </RouteErrorBoundary>
      </div>
    </main>
  );
}

function NotificationDetailQuery({ notificationId }: { notificationId: string }) {
  const { user, isLoaded } = useUser();
  const validId = isSafeNotificationId(notificationId);
  const detail = useQuery(
    anyApi.notifications.getMine,
    isLoaded && user && validId ? { notificationId } : "skip",
  ) as NotificationDetail | null | undefined;
  const markRead = useMutation(anyApi.notifications.markRead);
  const markReadStarted = useRef(false);

  useEffect(() => {
    if (!detail || detail.readAt !== null || markReadStarted.current) return;
    markReadStarted.current = true;
    void markRead({ notificationId: detail.notificationId }).catch(() => {
      markReadStarted.current = false;
    });
  }, [detail, markRead]);

  if (!validId) return <UnavailableNotification />;
  if (!isLoaded || detail === undefined) {
    return <div className="h-64 animate-pulse rounded-2xl bg-[var(--surface-frame)]" />;
  }
  if (detail === null) return <UnavailableNotification />;

  const action = resolveNotificationAction(detail.actionType, detail.actionReference);
  return (
    <article className="soft-card p-6 sm:p-8">
      <div className="flex items-start gap-3">
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-frame)] text-[var(--ink-secondary)]">
          <Bell className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--ink-muted)]">
            {notificationTypeLabel(detail.type)}
          </p>
          <h1 className="mt-1 break-words text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-[28px]">
            {detail.title}
          </h1>
        </div>
      </div>

      <p className="mt-6 whitespace-pre-wrap break-words text-[15px] leading-7 text-[var(--ink-secondary)]">
        {detail.body}
      </p>
      <dl className="mt-6 border-t border-[var(--line)] pt-4 text-sm">
        <div className="flex flex-wrap justify-between gap-2">
          <dt className="text-[var(--ink-muted)]">Dikirim</dt>
          <dd className="font-medium text-[var(--ink-secondary)]">
            {formatNotificationDateTimeWib(detail.createdAt)}
          </dd>
        </div>
        <div className="mt-2 flex justify-between gap-2">
          <dt className="text-[var(--ink-muted)]">Status</dt>
          <dd className="font-medium text-[var(--ink-secondary)]">
            {detail.readAt === null ? "Belum dibaca" : "Sudah dibaca"}
          </dd>
        </div>
      </dl>

      {action ? (
        <Link to={action.to as never} className="soft-button-primary mt-6 inline-flex min-h-11 items-center">
          {action.label}
        </Link>
      ) : detail.actionType === "community_invite" ? (
        <p className="mt-6 text-sm text-[var(--ink-muted)]">
          Aksi undangan komunitas belum tersedia.
        </p>
      ) : null}
    </article>
  );
}

function UnavailableNotification({
  onRetry,
  title = "Notifikasi tidak tersedia.",
}: {
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <div className="soft-card flex flex-col items-center gap-3 p-10 text-center">
      <Bell className="h-7 w-7 text-[var(--ink-muted)]" aria-hidden />
      <div>
        <p className="text-base font-semibold text-[var(--ink)]">{title}</p>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Notifikasi mungkin sudah kedaluwarsa atau tidak dapat dibuka.
        </p>
      </div>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="soft-button-secondary min-h-11">
          Coba Lagi
        </button>
      ) : null}
    </div>
  );
}

function notificationTypeLabel(type: NotificationType) {
  if (type === "announcement") return "Pengumuman";
  if (type === "verification") return "Verifikasi";
  if (type === "event") return "Event";
  if (type === "room") return "Room";
  if (type === "community_invite") return "Undangan Komunitas";
  return "Sistem";
}
