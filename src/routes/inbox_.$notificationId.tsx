import { useUser } from "@clerk/tanstack-react-start";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useConvex, useConvexAuth, useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Bell } from "@phosphor-icons/react/ssr";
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
import { getAdminToken } from "../lib/admin-auth";
import { formatNotificationDateTimeWib } from "../lib/history-date";
import {
  isSafeNotificationId,
  parseNotificationAction,
  parseNotificationAttachments,
  resolveNotificationDetailState,
  resolveNotificationAction,
  safeExternalHttpsUrl,
  type NotificationAccessTier,
  type NotificationActionType,
  type SafeNotificationAction,
  type SafeNotificationAttachment,
  type NotificationType,
} from "../lib/notification-center";

export const Route = createFileRoute("/inbox_/$notificationId")({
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
  action: unknown;
  actionUnavailable: boolean;
  attachments: unknown;
  imageUrl: string | null;
  accessTier: NotificationAccessTier;
};

type NotificationDetailResponse =
  | { state: "not_found" | "expired" | "blocked" }
  | { state: "ready"; notification: NotificationDetail };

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
const claimDisclaimer = "Klaim ini tidak langsung mengubah status akun.";
const confirmedPendingCopy =
  "Admin sudah mengonfirmasi keanggotaan grup. Status member masih menunggu persetujuan akhir.";

function NotificationDetailPage() {
  const { notificationId } = Route.useParams();
  return (
    // Extension of the Inbox frames (VElCb/s3nPVd): tertiary back keycap, display title, plain body.
    <main className="plp-m-page plp-m-inbox">
      <Link to="/inbox" className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed">
        Kembali ke Inbox
      </Link>
      <RouteErrorBoundary
        key={notificationId}
        fallback={(retry) => (
          <UnavailableNotification onRetry={retry} title="Detail belum berhasil dimuat." />
        )}
      >
        <NotificationDetailQuery notificationId={notificationId} />
      </RouteErrorBoundary>
    </main>
  );
}

function useHydratedAdminToken() {
  const [adminToken, setAdminToken] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setAdminToken(getAdminToken());
    sync();
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);

  return adminToken;
}

function NotificationDetailQuery({ notificationId }: { notificationId: string }) {
  const { user, isLoaded } = useUser();
  const { isAuthenticated: convexAuthenticated } = useConvexAuth();
  const validId = isSafeNotificationId(notificationId);
  const adminToken = useHydratedAdminToken();

  const memberDetailResponse = useQuery(
    anyApi.notifications.getMineDetail,
    isLoaded && user && convexAuthenticated && validId ? { notificationId } : "skip",
  ) as NotificationDetailResponse | undefined;

  // CRITICAL: distinguish "still loading" from "server confirmed not_found".
  // undefined means Convex query is in flight — NOT a confirmed absence.
  const memberConfirmedNotFound = memberDetailResponse?.state === "not_found";

  const adminDetailResponse = useQuery(
    anyApi.notifications.getAdminDetail,
    isLoaded && convexAuthenticated && validId && adminToken && memberConfirmedNotFound
      ? { adminToken, notificationId }
      : "skip",
  ) as NotificationDetailResponse | undefined;

  // Member detail takes priority. Only fall through to admin when member
  // query has CONFIRMED not_found AND an admin token exists (never during loading or for non-admins).
  const detailResponse =
    memberConfirmedNotFound && adminToken ? adminDetailResponse : memberDetailResponse;
  const detailLifecycle = resolveNotificationDetailState(detailResponse);
  const detail = detailResponse?.state === "ready" ? detailResponse.notification : null;
  const isAdminNotification = memberConfirmedNotFound && adminDetailResponse?.state === "ready";

  const markReadMember = useMutation(anyApi.notifications.markRead);
  const markReadAdmin = useMutation(anyApi.notifications.markAdminRead);
  const recordInviteOpened = useMutation(anyApi.communityInviteCampaigns.recordInviteOpened);
  const canonicalAction = detail ? parseNotificationAction(detail.action, detail.accessTier) : null;
  const markReadStartedFor = useRef<string | null>(null);
  const inviteOpenStartedFor = useRef<string | null>(null);
  const inviteState = useQuery(
    anyApi.communityInviteCampaigns.getInviteState,
    isLoaded &&
      user &&
      detail &&
      (detail?.actionType === "community_invite" || canonicalAction?.kind === "secure_invite")
      ? { notificationId: detail.notificationId }
      : "skip",
  ) as { state: "active" | "cancelled" | "expired" | "unavailable" } | undefined;

  useEffect(() => {
    if (!detail || detail.readAt !== null || markReadStartedFor.current === detail.notificationId)
      return;
    markReadStartedFor.current = detail.notificationId;
    if (isAdminNotification && adminToken) {
      void markReadAdmin({ adminToken, notificationId: detail.notificationId }).catch(() => {
        if (markReadStartedFor.current === detail.notificationId) markReadStartedFor.current = null;
      });
    } else {
      void markReadMember({ notificationId: detail.notificationId }).catch(() => {
        if (markReadStartedFor.current === detail.notificationId) markReadStartedFor.current = null;
      });
    }
  }, [detail, markReadMember, markReadAdmin, isAdminNotification, adminToken]);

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

  if (!validId || detailLifecycle === "not_found") return <UnavailableNotification />;
  if (!isLoaded || detailLifecycle === "initial_loading") {
    return (
      <div
        className="plp-m-skeleton plp-m-inbox-detail-skeleton"
        aria-busy="true"
        aria-label="Memuat pesan"
      />
    );
  }
  if (detailLifecycle === "expired") {
    return <UnavailableNotification title="Pesan sudah kedaluwarsa" />;
  }
  if (detailLifecycle === "blocked") {
    return <UnavailableNotification title="Akses Inbox diblokir" />;
  }
  if (!detail || detailLifecycle === "recoverable_error") {
    return <UnavailableNotification title="Detail belum berhasil dimuat." />;
  }

  const action = canonicalAction;
  const legacyAction = resolveNotificationAction(detail.actionType, detail.actionReference);
  const attachments = parseNotificationAttachments(
    detail.attachments,
    Date.now(),
    detail.accessTier,
  );
  return (
    <article className="plp-m-inbox-detail">
      <header className="plp-m-intro">
        <p className="plp-m-list-meta">{notificationTypeLabel(detail.type)}</p>
        <h1 className="plp-m-page-title plp-m-break">{detail.title}</h1>
      </header>

      <p className="plp-m-inbox-detail-body">{detail.body}</p>
      {detail.imageUrl ? (
        <img
          src={detail.imageUrl}
          alt={`Lampiran gambar untuk ${detail.title}`}
          className="plp-m-inbox-detail-image"
        />
      ) : null}
      <dl className="plp-m-fields plp-m-inbox-detail-meta">
        <div className="plp-m-field">
          <dt>Dikirim</dt>
          <dd>{formatNotificationDateTimeWib(detail.createdAt)}</dd>
        </div>
        <div className="plp-m-field">
          <dt>Status</dt>
          <dd>{detail.readAt === null ? "Belum dibaca" : "Sudah dibaca"}</dd>
        </div>
      </dl>

      <RouteErrorBoundary
        key={`action-${detail.notificationId}`}
        fallback={<p className="plp-m-body-secondary">Aksi tidak tersedia.</p>}
      >
        {detail.actionType === "community_invite" || action?.kind === "secure_invite" ? (
          <CommunityInviteAction
            notificationId={detail.notificationId}
            state={inviteState?.state}
          />
        ) : action ? (
          <NotificationAction action={action} />
        ) : detail.actionUnavailable ? (
          <p className="plp-m-body-secondary">
            Aksi ini hanya tersedia untuk member terverifikasi.
          </p>
        ) : legacyAction ? (
          <Link to={legacyAction.to as never} className="plp-m-btn plp-m-btn--fixed">
            {legacyAction.label}
          </Link>
        ) : detail.action ? (
          <p className="plp-m-body-secondary">Aksi tidak tersedia.</p>
        ) : null}
      </RouteErrorBoundary>

      {attachments.length > 0 ? (
        <RouteErrorBoundary
          key={`attachments-${detail.notificationId}`}
          fallback={<p className="plp-m-body-secondary">Lampiran tidak dapat dibuka.</p>}
        >
          <NotificationAttachments
            notificationId={detail.notificationId}
            attachments={attachments}
          />
        </RouteErrorBoundary>
      ) : null}
    </article>
  );
}

function NotificationAction({ action }: { action: SafeNotificationAction }) {
  if (action.kind === "internal_route") {
    return (
      <Link to={action.target as never} className="plp-m-btn plp-m-btn--fixed">
        {action.label}
      </Link>
    );
  }
  if (action.kind === "external_https") {
    return (
      <div className="plp-m-section">
        <a
          href={action.target}
          target="_blank"
          rel="noopener noreferrer"
          className="plp-m-btn plp-m-btn--fixed"
        >
          {action.label}
        </a>
        <p className="plp-m-list-meta plp-m-break">{action.hostname}</p>
      </div>
    );
  }
  if (action.kind === "secure_attachment") {
    return (
      <a href="#notification-attachments" className="plp-m-btn plp-m-btn--fixed">
        {action.label}
      </a>
    );
  }
  return null;
}

function NotificationAttachments({
  notificationId,
  attachments,
}: {
  notificationId: string;
  attachments: SafeNotificationAttachment[];
}) {
  const convex = useConvex();
  const [opening, setOpening] = useState<number | null>(null);
  const [failed, setFailed] = useState<number | null>(null);

  const openSecureAttachment = async (attachment: SafeNotificationAttachment) => {
    if (attachment.unavailable || attachment.attachmentIndex === undefined || opening !== null)
      return;
    setOpening(attachment.attachmentIndex);
    setFailed(null);
    try {
      const resolved = (await convex.query(anyApi.notifications.resolveAttachment, {
        notificationId,
        attachmentIndex: attachment.attachmentIndex,
      })) as { url: string } | null;
      const external = safeExternalHttpsUrl(resolved?.url);
      if (!external) throw new Error("Attachment unavailable");
      window.open(external.target, "_blank", "noopener,noreferrer");
    } catch {
      setFailed(attachment.attachmentIndex);
    } finally {
      setOpening(null);
    }
  };

  return (
    <section id="notification-attachments" className="plp-m-section">
      <h2 className="plp-m-section-title">Lampiran</h2>
      <ul className="plp-m-list">
        {attachments.map((attachment) => {
          const content = (
            <>
              <span className="plp-m-subheading plp-m-break">{attachment.label}</span>
              {attachment.filename ? (
                <span className="plp-m-list-meta plp-m-break">{attachment.filename}</span>
              ) : null}
              {attachment.hostname ? (
                <span className="plp-m-list-meta plp-m-break">{attachment.hostname}</span>
              ) : null}
              {attachment.description ? (
                <span className="plp-m-list-meta">{attachment.description}</span>
              ) : null}
            </>
          );
          return (
            <li key={`${attachment.kind}-${attachment.attachmentIndex}`}>
              {attachment.unavailable ? (
                <span className="plp-m-list-row plp-m-inbox-attachment">
                  {content}
                  <span className="plp-m-list-meta">
                    {attachment.unavailableReason === "expired"
                      ? "Lampiran sudah kedaluwarsa."
                      : "Lampiran tidak dapat dibuka."}
                  </span>
                </span>
              ) : attachment.kind === "external_link" && attachment.target ? (
                <a
                  href={attachment.target}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Buka lampiran ${attachment.label}`}
                  className="plp-m-list-row plp-m-list-row--link plp-m-inbox-attachment"
                >
                  {content}
                </a>
              ) : attachment.kind === "internal_resource" && attachment.target ? (
                <Link
                  to={attachment.target as never}
                  aria-label={`Buka lampiran ${attachment.label}`}
                  className="plp-m-list-row plp-m-list-row--link plp-m-inbox-attachment"
                >
                  {content}
                </Link>
              ) : attachment.kind === "secure_invite" ? (
                <Link
                  to="/community-invite/$notificationId"
                  params={{ notificationId }}
                  aria-label={`Buka lampiran ${attachment.label}`}
                  className="plp-m-list-row plp-m-list-row--link plp-m-inbox-attachment"
                >
                  {content}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => void openSecureAttachment(attachment)}
                  disabled={opening !== null}
                  aria-label={`Buka lampiran ${attachment.label}`}
                  className="plp-m-list-row plp-m-list-row--link plp-m-inbox-attachment"
                >
                  {content}
                  {opening === attachment.attachmentIndex ? (
                    <span className="plp-m-list-meta">Membuka…</span>
                  ) : null}
                </button>
              )}
              {failed === attachment.attachmentIndex ? (
                <p className="plp-m-field-error" role="alert">
                  Lampiran tidak dapat dibuka.
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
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
    <div className="plp-m-section">
      {state === "active" ? (
        <>
          <a
            href={`/community-invite/${encodeURIComponent(notificationId)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="plp-m-btn plp-m-btn--fixed"
          >
            Buka Grup WhatsApp
          </a>
          <p className="plp-m-body-secondary">
            Link ini hanya tersedia untuk akun penerima dan dapat dinonaktifkan oleh admin.
          </p>
        </>
      ) : state === "expired" ? (
        <p className="plp-m-body-secondary">
          Undangan sudah berakhir. Hubungi admin Pak Login Pak untuk mendapatkan undangan terbaru.
        </p>
      ) : state === "cancelled" ? (
        <p className="plp-m-body-secondary">Undangan ini sudah tidak aktif.</p>
      ) : state === "unavailable" ? (
        <p className="plp-m-body-secondary">Undangan tidak tersedia untuk status akun saat ini.</p>
      ) : (
        <p className="plp-m-body-secondary">Memeriksa status undangan…</p>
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
              Status bergabungmu akan diajukan ke admin untuk dikonfirmasi. {claimDisclaimer}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction onClick={() => void sendClaim()} disabled={submitting}>
              Ajukan Sudah Bergabung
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
    <section className="plp-m-feedback" aria-live="polite">
      {claim.status === "none" ? (
        <>
          <button
            type="button"
            onClick={onOpenConfirmation}
            disabled={submitting}
            className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
          >
            Saya Sudah Bergabung
          </button>
          <p className="plp-m-body-secondary">
            Gunakan tombol ini setelah kamu benar-benar masuk ke grup WhatsApp Pak Login Pak.
          </p>
        </>
      ) : claim.status === "pending" ? (
        <>
          <p className="plp-m-feedback-title">Menunggu Konfirmasi Admin</p>
          <p className="plp-m-body-secondary">
            Klaimmu sudah diterima dan sedang diperiksa oleh admin Pak Login Pak.
          </p>
        </>
      ) : claim.status === "confirmed" && claim.memberStatus === "verified_member" ? (
        <>
          <p className="plp-m-feedback-title">Member Disetujui</p>
          <p className="plp-m-body-secondary">Status member Pak Login Pak sudah disetujui.</p>
        </>
      ) : claim.status === "confirmed" ? (
        <>
          <p className="plp-m-feedback-title">Bergabung Dikonfirmasi</p>
          <p className="plp-m-body-secondary">{confirmedPendingCopy}</p>
        </>
      ) : (
        <>
          <p className="plp-m-feedback-title">Klaim Belum Dikonfirmasi</p>
          <p className="plp-m-body-secondary">
            Admin belum dapat menemukan atau mengonfirmasi keanggotaanmu di grup.
          </p>
          {claim.reviewNote ? <p className="plp-m-body-secondary">{claim.reviewNote}</p> : null}
          {claim.canResubmit ? (
            <button
              type="button"
              onClick={onOpenConfirmation}
              disabled={submitting}
              className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
            >
              Kirim Ulang Klaim
            </button>
          ) : claim.cooldownRemainingMs > 0 ? (
            <p className="plp-m-body-secondary">
              Tunggu sekitar {cooldownMinutes} menit sebelum mengirim ulang.
            </p>
          ) : null}
        </>
      )}
      {error ? (
        <p className="plp-m-field-error" role="alert">
          {error}
        </p>
      ) : null}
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
    <section className="plp-m-inbox-state">
      <Bell size={28} aria-hidden />
      <h2 className="plp-m-section-title">{title}</h2>
      <p className="plp-m-body-secondary">Pesan ini sudah kedaluwarsa atau tidak lagi tersedia.</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="plp-m-btn plp-m-btn--secondary">
          Coba Lagi
        </button>
      ) : null}
    </section>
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
