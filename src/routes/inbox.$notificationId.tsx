import { useUser } from "@clerk/tanstack-react-start";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { ArrowLeft, Bell } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RouteErrorBoundary } from "../components/RouteErrorBoundary";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../components/ui/alert-dialog";
import { extractErrorMessage } from "../lib/errors";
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
  expiresAt: number | null;
};

type JoinClaimState = {
  status: "none" | "pending" | "confirmed" | "rejected";
  attemptCount?: number;
  claimedAt?: number;
  reviewedAt?: number | null;
  reviewNote: string | null;
  memberStatus?: string | null;
  approvedAt?: number | null;
  canSubmit: boolean;
  canResubmit: boolean;
  cooldownRemainingMs: number;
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
  const recordInviteOpened = useMutation(anyApi.communityInviteCampaigns.recordInviteOpened);
  const markReadStartedFor = useRef<string | null>(null);
  const inviteOpenStartedFor = useRef<string | null>(null);
  const inviteState = useQuery(
    anyApi.communityInviteCampaigns.getInviteState,
    isLoaded && user && detail?.actionType === "community_invite"
      ? { notificationId: detail.notificationId }
      : "skip",
  ) as { state: "active" | "cancelled" | "expired" | "unavailable" } | undefined;

  useEffect(() => {
    if (!detail || detail.readAt !== null || markReadStartedFor.current === detail.notificationId) return;
    markReadStartedFor.current = detail.notificationId;
    void markRead({ notificationId: detail.notificationId }).catch(() => {
      if (markReadStartedFor.current === detail.notificationId) markReadStartedFor.current = null;
    });
  }, [detail, markRead]);

  useEffect(() => {
    if (
      !detail ||
      detail.actionType !== "community_invite" ||
      inviteOpenStartedFor.current === detail.notificationId
    ) {
      return;
    }
    inviteOpenStartedFor.current = detail.notificationId;
    void recordInviteOpened({ notificationId: detail.notificationId }).catch(() => {
      // Opening analytics is best-effort and must never hide the Inbox detail.
    });
  }, [detail, recordInviteOpened]);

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

      {detail.actionType === "community_invite" ? (
        <CommunityInviteAction notificationId={detail.notificationId} state={inviteState?.state} />
      ) : action ? (
        <Link to={action.to as never} className="soft-button-primary mt-6 inline-flex min-h-11 items-center">
          {action.label}
        </Link>
      ) : null}
    </article>
  );
}

function CommunityInviteAction({
  notificationId,
  state,
}: {
  notificationId: string;
  state: "active" | "cancelled" | "expired" | "unavailable" | undefined;
}) {
  const claim = useQuery(anyApi.communityInviteJoinClaims.getMyJoinClaim, {
    notificationId,
  }) as JoinClaimState | undefined;
  const submitClaim = useMutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendClaim = async () => {
    if (submitting) return;
    setConfirmOpen(false);
    setSubmitting(true);
    setError(null);
    try {
      await submitClaim({ notificationId });
    } catch (submitError) {
      setError(extractErrorMessage(submitError, "Klaim belum dapat dikirim."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-6">
      {state === "active" ? (
        <>
        <a
          href={`/community-invite/${encodeURIComponent(notificationId)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="soft-button-primary inline-flex min-h-11 items-center"
        >
          Gabung Grup WhatsApp
        </a>
        <p className="mt-3 text-sm text-[var(--ink-muted)]">
          Link ini hanya tersedia untuk akun penerima dan dapat dinonaktifkan oleh admin.
        </p>
        </>
      ) : state === "expired" ? (
      <p className="mt-6 text-sm text-[var(--ink-muted)]">
        Undangan sudah berakhir. Hubungi admin Pak Login Pak untuk mendapatkan undangan terbaru.
      </p>
      ) : state === "cancelled" ? (
        <p className="mt-6 text-sm text-[var(--ink-muted)]">Undangan ini sudah tidak aktif.</p>
      ) : state === "unavailable" ? (
      <p className="mt-6 text-sm text-[var(--ink-muted)]">
        Undangan tidak tersedia untuk status akun saat ini.
      </p>
      ) : (
        <p className="text-sm text-[var(--ink-muted)]">Memeriksa status undangan…</p>
      )}

      {claim ? (
        <JoinClaimPanel
          claim={claim}
          submitting={submitting}
          error={error}
          onOpenConfirmation={() => setConfirmOpen(true)}
        />
      ) : null}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sudah bergabung ke grup?</AlertDialogTitle>
            <AlertDialogDescription>
              Admin akan memeriksa keanggotaanmu di grup. Klaim ini tidak langsung mengubah status akun.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Belum</AlertDialogCancel>
            <AlertDialogAction onClick={() => void sendClaim()} disabled={submitting}>
              Ya, Kirim Klaim
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function JoinClaimPanel({
  claim,
  submitting,
  error,
  onOpenConfirmation,
}: {
  claim: JoinClaimState;
  submitting: boolean;
  error: string | null;
  onOpenConfirmation: () => void;
}) {
  if (claim.status === "none" && !claim.canSubmit) return null;
  const cooldownMinutes = Math.max(1, Math.ceil(claim.cooldownRemainingMs / 60_000));
  return (
    <section className="mt-5 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4" aria-live="polite">
      {claim.status === "none" ? (
        <>
          <button
            type="button"
            onClick={onOpenConfirmation}
            disabled={submitting}
            className="soft-button-secondary min-h-11 disabled:opacity-50"
          >
            Saya Sudah Bergabung
          </button>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Gunakan tombol ini setelah kamu benar-benar masuk ke grup WhatsApp Pak Login Pak.
          </p>
        </>
      ) : claim.status === "pending" ? (
        <>
          <p className="font-semibold text-[var(--ink)]">Menunggu Konfirmasi Admin</p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Klaimmu sudah diterima dan sedang diperiksa oleh admin Pak Login Pak.
          </p>
        </>
      ) : claim.status === "confirmed" && claim.memberStatus === "verified_member" ? (
        <>
          <p className="font-semibold text-[var(--ink)]">Member Disetujui</p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Status member Pak Login Pak sudah disetujui.
          </p>
        </>
      ) : claim.status === "confirmed" ? (
        <>
          <p className="font-semibold text-[var(--ink)]">Bergabung Dikonfirmasi</p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Admin sudah mengonfirmasi keanggotaan grup. Status member masih menunggu persetujuan akhir.
          </p>
        </>
      ) : (
        <>
          <p className="font-semibold text-[var(--ink)]">Klaim Belum Dikonfirmasi</p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Admin belum dapat menemukan atau mengonfirmasi keanggotaanmu di grup.
          </p>
          {claim.reviewNote ? <p className="mt-2 text-sm text-[var(--ink-secondary)]">{claim.reviewNote}</p> : null}
          {claim.canResubmit ? (
            <button
              type="button"
              onClick={onOpenConfirmation}
              disabled={submitting}
              className="soft-button-secondary mt-3 min-h-11 disabled:opacity-50"
            >
              Kirim Ulang Klaim
            </button>
          ) : claim.cooldownRemainingMs > 0 ? (
            <p className="mt-3 text-sm text-[var(--ink-muted)]">
              Tunggu sekitar {cooldownMinutes} menit sebelum mengirim ulang.
            </p>
          ) : null}
        </>
      )}
      {error ? <p className="mt-3 text-sm text-red-700" role="alert">{error}</p> : null}
    </section>
  );
}

function UnavailableNotification({
  onRetry,
  title = "Notifikasi Tidak Tersedia",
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
          Pesan ini sudah kedaluwarsa atau tidak lagi tersedia.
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
