import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useConvex, useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import { JoinClaimsPanel } from "./JoinClaimsPanel";
import type { VerificationProfile } from "./memberVerificationState";
import {
  canConfirmCommunityInvitePreview,
  deriveInviteStatus,
  formatCommunityInvitePreviewMessage,
  nextInviteComposerState,
  toggleInviteSelection,
  type InviteComposerState,
} from "./communityInviteState";

const DEFAULT_TITLE = "Undangan Bergabung ke Grup Pak Login Pak";
const DEFAULT_BODY =
  "Pendaftaran akunmu sudah kami terima. Silakan bergabung ke grup WhatsApp resmi Pak Login Pak melalui tombol di bawah ini.";
const DEFAULT_REVIEW_TITLE = "Pendaftaran Masih Dalam Review";
const DEFAULT_REVIEW_MESSAGE =
  "Pendaftaranmu masih dalam proses review. Cek Profile dan Inbox untuk informasi berikutnya.";

type InviteStatusData = {
  inboxCreatedAt: number | null;
  pushStatus: "queued" | "no_subscription" | "sent" | "partial_failure" | "failed" | null;
  openedAt: number | null;
  ctaClickedAt: number | null;
  skippedAt: number | null;
  expiresAt: number | null;
};

type Preview = {
  selectedRows: number;
  eligibleRecipients: number;
  skippedRecipients: number;
  skippedByReason: Record<string, number>;
  activePushRecipients: number;
  withoutPushRecipients: number;
  gate: { allowed: boolean; reason?: string };
  gateMode: "disabled" | "controlled_test" | "production_enabled";
  recipientPolicy: "controlled_allowlist" | "admin_selected";
  maximumRecipients: number;
  expiresAt: number | null;
  maskedInviteUrl: string;
  inboxPreview: { title: string; body: string };
  pushPreview: string;
};

type InviteSelectionFilter = {
  search?: string;
  inviteStatus:
    | "all"
    | "Belum Diundang"
    | "Inbox Terkirim"
    | "Undangan Dibuka"
    | "Link Dibuka"
    | "Undangan Kedaluwarsa"
    | "Gagal Diproses";
  claimStatus: "all" | "none" | "pending" | "confirmed" | "rejected";
};

type SelectionPreview = {
  selectedCount: number;
  profileIds: string[];
  maximumRecipients: number;
  overLimit: boolean;
  capped: boolean;
};

type ReviewPreview = {
  selectedCount: number;
  eligibleCount: number;
  skippedCount: number;
  skippedByReason: Record<string, number>;
  activePushRecipients: number;
  withoutPushRecipients: number;
  allowed: boolean;
  blockedReason: string | null;
};

type Campaign = {
  campaignId: string;
  title: string;
  status: string;
  createdAt: number;
  snapshotRecipientCount: number;
  processedCount: number;
  inboxCreatedCount: number;
  inboxIdempotentCount?: number;
  skippedCount: number;
  maskedInviteUrl: string;
  expiresAt: number | null;
};

type CampaignDetail = {
  campaign: Campaign;
  summary: {
    recipients: number;
    selected?: number;
    eligible?: number;
    inboxCreated: number;
    inboxIdempotent?: number;
    inboxDelivered?: number;
    skipped: number;
    alreadyInvited?: number;
    alreadyJoined?: number;
    invalid?: number;
    pushTargets?: number;
    pushSent: number;
    noSubscription: number;
    pushFailed: number;
    opened: number;
    clicked: number;
    countsReconciled?: boolean;
  };
  recipients: {
    page: Array<{
      recipientId: string;
      displayName: string;
      processingState: string;
      inboxCreatedAt: number | null;
      pushStatus: InviteStatusData["pushStatus"];
      openedAt: number | null;
      ctaClickedAt: number | null;
      skippedAt: number | null;
      skipReason: string | null;
    }>;
  };
  audit: Array<{ _id: string; action: string; actorLabel?: string; createdAt: number }>;
};

function joinClaimLabel(status: "pending" | "confirmed" | "rejected" | null | undefined) {
  if (status === "pending") return "Menunggu Konfirmasi";
  if (status === "confirmed") return "Bergabung Dikonfirmasi";
  if (status === "rejected") return "Klaim Ditolak";
  return "Belum Klaim";
}

function newIdempotencyKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? `community-invite:${crypto.randomUUID()}`
    : `community-invite:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

function newReviewOperationId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? `review:${crypto.randomUUID()}`
    : `review:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

function parseWibDate(value: string) {
  if (!value) return undefined;
  const timestamp = new Date(`${value}:00+07:00`).getTime();
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

export function CommunityInviteNeedsReviewTools({
  adminToken,
  rows,
  search = "",
  renderProfile,
}: {
  adminToken: string;
  rows: VerificationProfile[];
  search?: string;
  renderProfile: (row: VerificationProfile) => ReactNode;
}) {
  const convex = useConvex();
  const createDraft = useMutation(anyApi.communityInviteCampaigns.createCampaignDraft);
  const prepareCampaign = useMutation(anyApi.communityInviteCampaigns.prepareCampaign);
  const queueCampaign = useMutation(anyApi.communityInviteCampaigns.queueCampaign);
  const cancelCampaign = useMutation(anyApi.communityInviteCampaigns.cancelCampaign);
  const sendReviewNotification = useMutation(
    anyApi.communityInviteCampaigns.sendReviewNotification,
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [selectionMode, setSelectionMode] = useState<"explicit" | "all">("explicit");
  const [inviteFilter, setInviteFilter] = useState("all");
  const [claimFilter, setClaimFilter] = useState("all");
  const [view, setView] = useState<"recipients" | "campaigns" | "claims">("recipients");
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerState, setComposerState] = useState<InviteComposerState>("idle");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [typedConfirmation, setTypedConfirmation] = useState("");
  const [reviewProfileIds, setReviewProfileIds] = useState<string[]>([]);
  const [reviewComposerOpen, setReviewComposerOpen] = useState(false);
  const [reviewPreview, setReviewPreview] = useState<ReviewPreview | null>(null);
  const [reviewConfirming, setReviewConfirming] = useState(false);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewForm, setReviewForm] = useState({
    title: DEFAULT_REVIEW_TITLE,
    message: DEFAULT_REVIEW_MESSAGE,
    actionType: "open_profile" as "open_inbox" | "open_profile",
  });
  const [form, setForm] = useState({
    campaignTitle: DEFAULT_TITLE,
    notificationTitle: DEFAULT_TITLE,
    body: DEFAULT_BODY,
    inviteUrl: "",
    expiresAtWib: "",
    includePreviouslyInvited: false,
  });
  const idempotencyKey = useRef(newIdempotencyKey());
  const reviewOperationId = useRef(newReviewOperationId());
  const selectAllRef = useRef<HTMLInputElement>(null);
  const statusByProfile = useQuery(
    anyApi.communityInviteCampaigns.getNeedsReviewInviteStatuses,
    adminToken && rows.length > 0
      ? { adminToken, profileIds: rows.map((row) => row.profileId) }
      : "skip",
  ) as Record<string, InviteStatusData | null> | undefined;
  const joinClaimStatusByProfile = useQuery(
    anyApi.communityInviteJoinClaims.getNeedsReviewJoinClaimStatuses,
    adminToken && rows.length > 0
      ? { adminToken, profileIds: rows.map((row) => row.profileId) }
      : "skip",
  ) as Record<string, "pending" | "confirmed" | "rejected" | null> | undefined;
  const campaigns = useQuery(
    anyApi.communityInviteCampaigns.listCampaigns,
    adminToken ? { adminToken, limit: 25 } : "skip",
  ) as Campaign[] | undefined;
  const campaignDetail = useQuery(
    anyApi.communityInviteCampaigns.getCampaignDetail,
    adminToken && selectedCampaignId
      ? {
          adminToken,
          campaignId: selectedCampaignId,
          paginationOpts: { numItems: 500, cursor: null },
        }
      : "skip",
  ) as CampaignDetail | null | undefined;
  const selectionFilter = useMemo<InviteSelectionFilter>(
    () => ({
      search: search.trim() || undefined,
      inviteStatus: inviteFilter as InviteSelectionFilter["inviteStatus"],
      claimStatus: claimFilter as InviteSelectionFilter["claimStatus"],
    }),
    [claimFilter, inviteFilter, search],
  );
  const selectionPreview = useQuery(
    anyApi.communityInviteCampaigns.previewNeedsReviewSelection,
    adminToken ? { adminToken, selectionFilter } : "skip",
  ) as SelectionPreview | undefined;
  const visibleRows = useMemo(
    () =>
      rows.filter((row) => {
        const inviteStatus = deriveInviteStatus(statusByProfile?.[row.profileId] ?? {});
        const claimStatus = joinClaimStatusByProfile?.[row.profileId] ?? "none";
        return (
          (inviteFilter === "all" || inviteStatus === inviteFilter) &&
          (claimFilter === "all" || claimStatus === claimFilter)
        );
      }),
    [claimFilter, inviteFilter, joinClaimStatusByProfile, rows, statusByProfile],
  );

  const selectionFilterKey = JSON.stringify(selectionFilter);
  useEffect(() => {
    setSelected([]);
    setSelectionMode("explicit");
  }, [selectionFilterKey]);
  const visibleProfileIds = useMemo(() => visibleRows.map((row) => row.profileId), [visibleRows]);
  const allVisibleSelected =
    visibleProfileIds.length > 0 &&
    (selectionMode === "all" ||
      visibleProfileIds.every((profileId) => selected.includes(profileId)));
  const someVisibleSelected = visibleProfileIds.some((profileId) => selected.includes(profileId));

  useEffect(() => {
    if (!selectAllRef.current) return;
    selectAllRef.current.indeterminate = someVisibleSelected && !allVisibleSelected;
  }, [allVisibleSelected, someVisibleSelected]);

  const selectedCount =
    selectionMode === "all" ? (selectionPreview?.selectedCount ?? 0) : selected.length;
  const hasSelection = selectedCount > 0;
  const selectedProfileIdsForAction =
    selectionMode === "all" ? (selectionPreview?.profileIds ?? []) : selected;
  const toggleAllVisible = () => {
    if (selectionMode === "all") {
      setSelectionMode("explicit");
      setSelected([]);
      return;
    }
    if (!selectionPreview || selectionPreview.overLimit || selectionPreview.selectedCount === 0)
      return;
    setSelectionMode("all");
    setSelected([]);
  };

  const toggleRow = (profileId: string) => {
    if (selectionMode === "all") {
      setSelected((selectionPreview?.profileIds ?? []).filter((id) => id !== profileId));
      setSelectionMode("explicit");
      return;
    }
    setSelected((current) => toggleInviteSelection(current, profileId));
  };

  const openComposer = () => {
    if (!hasSelection) return;
    setComposerOpen(true);
    setComposerState("idle");
    setPreview(null);
    setCampaignId(null);
    setTypedConfirmation("");
    idempotencyKey.current = newIdempotencyKey();
  };

  const buildDraftArgs = () => ({
    adminToken,
    title: form.campaignTitle,
    notificationTitle: form.notificationTitle,
    body: form.body,
    inviteUrl: form.inviteUrl,
    expiresAt: parseWibDate(form.expiresAtWib),
    recipientMode: selectionMode === "all" ? ("all_eligible" as const) : ("selected" as const),
    selectedProfileIds: selectionMode === "all" ? undefined : selected,
    selectionFilter: selectionMode === "all" ? selectionFilter : undefined,
    includePreviouslyInvited: form.includePreviouslyInvited,
  });

  const makePreview = async () => {
    if (composerState === "submitting") return;
    try {
      const created = (await createDraft({
        ...buildDraftArgs(),
        idempotencyKey: idempotencyKey.current,
      })) as { campaignId: string };
      const prepared = (await prepareCampaign({
        adminToken,
        campaignId: created.campaignId,
      })) as Preview;
      setCampaignId(created.campaignId);
      setPreview(prepared);
      setComposerState(nextInviteComposerState("idle", "preview"));
    } catch (error) {
      setComposerState("error");
      toast.error(extractErrorMessage(error, "Preview campaign gagal dibuat."));
    }
  };

  const sendCampaign = async () => {
    if (!campaignId || composerState === "submitting") return;
    if (preview && preview.eligibleRecipients > 100 && typedConfirmation !== "KIRIM UNDANGAN") {
      toast.error("Ketik KIRIM UNDANGAN untuk campaign besar.");
      return;
    }
    setComposerState(nextInviteComposerState("confirming", "submit"));
    try {
      await queueCampaign({ adminToken, campaignId });
      setComposerState(nextInviteComposerState("submitting", "queued"));
      toast.success("Campaign masuk antrean. Inbox dibuat terlebih dahulu, lalu push diproses.");
      setComposerOpen(false);
    } catch (error) {
      setComposerState("error");
      toast.error(extractErrorMessage(error, "Campaign belum dapat dikirim."));
    }
  };

  const cancel = async () => {
    if (!cancelTarget) return;
    try {
      await cancelCampaign({ adminToken, campaignId: cancelTarget });
      toast.success("Campaign dibatalkan. Tidak ada batch baru yang akan diproses.");
      setCancelTarget(null);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Campaign tidak dapat dibatalkan."));
    }
  };

  const openReviewComposer = (profileIds = selectedProfileIdsForAction) => {
    if (profileIds.length === 0) return;
    setReviewProfileIds(profileIds);
    setReviewPreview(null);
    setReviewConfirming(false);
    setReviewSubmitting(false);
    reviewOperationId.current = newReviewOperationId();
    setReviewComposerOpen(true);
  };

  const previewReview = async () => {
    try {
      const result = (await convex.query(
        anyApi.communityInviteCampaigns.previewReviewNotification,
        { adminToken, profileIds: reviewProfileIds },
      )) as ReviewPreview;
      setReviewPreview(result);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Preview notifikasi review gagal dibuat."));
    }
  };

  const sendReview = async () => {
    if (!reviewPreview?.allowed || reviewSubmitting) return;
    setReviewSubmitting(true);
    try {
      const result = (await sendReviewNotification({
        adminToken,
        profileIds: reviewProfileIds,
        title: reviewForm.title,
        message: reviewForm.message,
        actionType: reviewForm.actionType,
        operationId: reviewOperationId.current,
      })) as { inboxCreated: number; duplicateCount: number };
      toast.success(
        result.inboxCreated > 0
          ? `${result.inboxCreated} notifikasi review dikirim ke Inbox.`
          : `${result.duplicateCount} notifikasi dari operasi ini sudah ada di Inbox.`,
      );
      setReviewComposerOpen(false);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Notifikasi review belum dapat dikirim."));
    } finally {
      setReviewSubmitting(false);
    }
  };

  return (
    <div className="mt-4">
      <div
        className="mb-4 flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label="Undangan grup"
      >
        <button
          type="button"
          role="tab"
          aria-selected={view === "recipients"}
          onClick={() => setView("recipients")}
          className="soft-button-secondary min-h-11 text-xs"
        >
          Needs Review
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "campaigns"}
          onClick={() => setView("campaigns")}
          className="soft-button-secondary min-h-11 text-xs"
        >
          Invite Campaigns
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "claims"}
          onClick={() => setView("claims")}
          className="soft-button-secondary min-h-11 text-xs"
        >
          Join Claims
        </button>
      </div>

      {view === "claims" ? (
        <JoinClaimsPanel adminToken={adminToken} />
      ) : view === "campaigns" ? (
        <>
          <CampaignList
            campaigns={campaigns}
            onCancel={setCancelTarget}
            onSelect={setSelectedCampaignId}
          />
          {campaignDetail ? (
            <CampaignDetailPanel detail={campaignDetail} onCancel={setCancelTarget} />
          ) : null}
        </>
      ) : (
        <>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allVisibleSelected}
                  disabled={
                    visibleRows.length === 0 ||
                    !selectionPreview ||
                    selectionPreview.selectedCount === 0 ||
                    selectionPreview.overLimit
                  }
                  onChange={toggleAllVisible}
                  aria-label="Pilih semua calon member sesuai filter server"
                />
                Pilih Semua Sesuai Filter{selectedCount > 0 ? ` (${selectedCount})` : ""}
              </label>
              <button
                type="button"
                disabled={!hasSelection}
                onClick={openComposer}
                className="soft-button-primary min-h-11 text-xs disabled:opacity-50"
              >
                Kirim Undangan Grup{selectedCount > 0 ? ` (${selectedCount})` : ""}
              </button>
              <button
                type="button"
                disabled={!hasSelection}
                onClick={() => openReviewComposer()}
                className="soft-button-secondary min-h-11 text-xs disabled:opacity-50"
              >
                Kirim Notifikasi{selectedCount > 0 ? ` (${selectedCount})` : ""}
              </button>
              <label className="ml-auto flex min-h-11 items-center gap-2 text-xs text-[var(--ink-secondary)]">
                Status undangan
                <select
                  value={inviteFilter}
                  onChange={(event) => setInviteFilter(event.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-2"
                >
                  <option value="all">Semua</option>
                  <option value="Belum Diundang">Belum Diundang</option>
                  <option value="Inbox Terkirim">Sudah Diundang</option>
                  <option value="Undangan Dibuka">Dibuka</option>
                  <option value="Link Dibuka">Link Dibuka</option>
                  <option value="Undangan Kedaluwarsa">Kedaluwarsa</option>
                  <option value="Gagal Diproses">Gagal Diproses</option>
                </select>
              </label>
              <label className="flex min-h-11 items-center gap-2 text-xs text-[var(--ink-secondary)]">
                Join Claim
                <select
                  value={claimFilter}
                  onChange={(event) => setClaimFilter(event.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-2"
                >
                  <option value="all">Semua</option>
                  <option value="none">Belum Klaim</option>
                  <option value="pending">Menunggu Konfirmasi</option>
                  <option value="confirmed">Bergabung Dikonfirmasi</option>
                  <option value="rejected">Klaim Ditolak</option>
                </select>
              </label>
            </div>
            <p className="mt-2 text-xs text-[var(--ink-muted)]" aria-live="polite">
              {selectionPreview?.overLimit
                ? `Hasil filter berisi ${selectionPreview.selectedCount}+ member; batas campaign ${selectionPreview.maximumRecipients}. Persempit filter.`
                : `${selectedCount} calon member dipilih dari hasil filter server. Mengubah filter akan mengosongkan pilihan.`}
            </p>
          </div>

          <div className="mt-4 space-y-3">
            {visibleRows.map((row) => {
              const status = deriveInviteStatus(statusByProfile?.[row.profileId] ?? {});
              return (
                <div
                  key={row.profileId}
                  className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-2"
                >
                  <div className="flex items-center justify-between gap-2 px-2 pb-2">
                    <label className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                      <input
                        type="checkbox"
                        checked={selectionMode === "all" || selected.includes(row.profileId)}
                        onChange={() => toggleRow(row.profileId)}
                        aria-label={`Pilih ${row.displayName || row.mlbbNickname || "member"}`}
                      />
                      Pilih untuk tindakan admin
                    </label>
                    <div className="flex flex-wrap justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => openReviewComposer([row.profileId])}
                        className="soft-button-secondary min-h-11 text-xs"
                      >
                        Kirim Notifikasi
                      </button>
                      <span className="rounded-full bg-[var(--surface)] px-2 py-1 text-xs font-semibold text-[var(--ink-secondary)]">
                        {status}
                      </span>
                      <span className="rounded-full bg-[var(--surface)] px-2 py-1 text-xs font-semibold text-[var(--ink-secondary)]">
                        {joinClaimLabel(joinClaimStatusByProfile?.[row.profileId])}
                      </span>
                    </div>
                  </div>
                  {renderProfile(row)}
                </div>
              );
            })}
          </div>
        </>
      )}

      {composerOpen ? (
        <Composer
          form={form}
          state={composerState}
          preview={preview}
          typedConfirmation={typedConfirmation}
          onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
          onClose={() => setComposerOpen(false)}
          onPreview={makePreview}
          onConfirm={() => setComposerState(nextInviteComposerState("preview_ready", "confirm"))}
          onSend={sendCampaign}
          onTypedConfirmation={setTypedConfirmation}
        />
      ) : null}
      {reviewComposerOpen ? (
        <ReviewComposer
          form={reviewForm}
          preview={reviewPreview}
          confirming={reviewConfirming}
          submitting={reviewSubmitting}
          onChange={(patch) => setReviewForm((current) => ({ ...current, ...patch }))}
          onClose={() => setReviewComposerOpen(false)}
          onPreview={previewReview}
          onConfirm={() => setReviewConfirming(true)}
          onSend={sendReview}
        />
      ) : null}
      {cancelTarget ? (
        <CancelConfirmation onCancel={() => setCancelTarget(null)} onConfirm={cancel} />
      ) : null}
    </div>
  );
}

function Composer({
  form,
  state,
  preview,
  typedConfirmation,
  onChange,
  onClose,
  onPreview,
  onConfirm,
  onSend,
  onTypedConfirmation,
}: {
  form: {
    campaignTitle: string;
    notificationTitle: string;
    body: string;
    inviteUrl: string;
    expiresAtWib: string;
    includePreviouslyInvited: boolean;
  };
  state: InviteComposerState;
  preview: Preview | null;
  typedConfirmation: string;
  onChange: (patch: Partial<typeof form>) => void;
  onClose: () => void;
  onPreview: () => void;
  onConfirm: () => void;
  onSend: () => void;
  onTypedConfirmation: (value: string) => void;
}) {
  const confirming = state === "confirming";
  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-black/40 p-3 sm:items-center sm:justify-center"
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="community-invite-title"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="community-invite-title" className="text-lg font-bold text-[var(--ink)]">
              Kirim Undangan Grup
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Semua penerima yang memenuhi syarat menerima Inbox. Push hanya untuk perangkat aktif.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="soft-button-secondary min-h-11 text-xs"
          >
            Tutup
          </button>
        </div>

        {!preview ? (
          <div className="mt-5 grid gap-3">
            <Field label="Campaign Title">
              <input
                value={form.campaignTitle}
                onChange={(event) => onChange({ campaignTitle: event.target.value })}
              />
            </Field>
            <Field label="Inbox Title">
              <input
                value={form.notificationTitle}
                onChange={(event) => onChange({ notificationTitle: event.target.value })}
              />
            </Field>
            <Field label="Inbox Message">
              <textarea
                value={form.body}
                onChange={(event) => onChange({ body: event.target.value })}
                rows={4}
              />
            </Field>
            <Field label="WhatsApp Group Invite Link">
              <input
                value={form.inviteUrl}
                onChange={(event) => onChange({ inviteUrl: event.target.value })}
                placeholder="https://chat.whatsapp.com/..."
              />
            </Field>
            <Field label="Kedaluwarsa (WIB, opsional)">
              <input
                type="datetime-local"
                value={form.expiresAtWib}
                onChange={(event) => onChange({ expiresAtWib: event.target.value })}
              />
            </Field>
            <label className="inline-flex min-h-11 items-center gap-2 text-sm text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={form.includePreviouslyInvited}
                onChange={(event) => onChange({ includePreviouslyInvited: event.target.checked })}
              />
              Kirim ulang ke user yang pernah diundang tetapi belum join
            </label>
            <button type="button" onClick={onPreview} className="soft-button-primary min-h-11">
              Lihat Preview
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="grid gap-2 rounded-xl bg-[var(--surface-frame)] p-4 text-sm sm:grid-cols-2">
              <p>
                Penerima terpilih: <strong>{preview.selectedRows}</strong>
              </p>
              <p>
                Memenuhi syarat: <strong>{preview.eligibleRecipients}</strong>
              </p>
              <p>
                Push aktif: <strong>{preview.activePushRecipients}</strong>
              </p>
              <p>
                Tanpa push: <strong>{preview.withoutPushRecipients}</strong>
              </p>
              <p>
                Dilewati: <strong>{preview.skippedRecipients}</strong>
              </p>
              <p>
                Mode: <strong>{preview.gateMode}</strong>
              </p>
              <p>
                Policy: <strong>{preview.recipientPolicy}</strong>
              </p>
              <p>
                Maksimum: <strong>{preview.maximumRecipients}</strong>
              </p>
              <p className="sm:col-span-2">
                Link: <strong>{preview.maskedInviteUrl}</strong>
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line)] p-4 text-sm">
              <p className="font-semibold text-[var(--ink)]">Preview Inbox</p>
              <p className="mt-1 font-medium text-[var(--ink)]">{preview.inboxPreview.title}</p>
              <p className="mt-1 text-[var(--ink-secondary)]">{preview.inboxPreview.body}</p>
              <p className="mt-3 text-xs text-[var(--ink-muted)]">Push: {preview.pushPreview}</p>
            </div>
            <p
              className={`rounded-lg p-3 text-sm ${
                preview.gate.allowed
                  ? "bg-emerald-50 text-emerald-900"
                  : "bg-amber-50 text-amber-900"
              }`}
            >
              {formatCommunityInvitePreviewMessage(preview)}
            </p>
            {!confirming ? (
              <button
                type="button"
                disabled={!canConfirmCommunityInvitePreview(preview.gate)}
                onClick={onConfirm}
                className="soft-button-primary min-h-11 disabled:opacity-50"
              >
                Lanjutkan Konfirmasi
              </button>
            ) : (
              <div className="rounded-xl border border-[var(--line)] p-4">
                <p className="font-semibold text-[var(--ink)]">
                  Kirim undangan ke {preview.eligibleRecipients} calon member?
                </p>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  Pesan disimpan di Inbox setiap penerima. User dengan push aktif juga menerima push
                  notification.
                </p>
                {preview.eligibleRecipients > 100 ? (
                  <Field label="Ketik KIRIM UNDANGAN untuk melanjutkan">
                    <input
                      value={typedConfirmation}
                      onChange={(event) => onTypedConfirmation(event.target.value)}
                    />
                  </Field>
                ) : null}
                <button
                  type="button"
                  disabled={!preview.gate.allowed}
                  onClick={onSend}
                  className="soft-button-primary mt-4 min-h-11 disabled:opacity-50"
                >
                  {`Kirim ${preview.eligibleRecipients} Undangan`}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function ReviewComposer({
  form,
  preview,
  confirming,
  submitting,
  onChange,
  onClose,
  onPreview,
  onConfirm,
  onSend,
}: {
  form: {
    title: string;
    message: string;
    actionType: "open_inbox" | "open_profile";
  };
  preview: ReviewPreview | null;
  confirming: boolean;
  submitting: boolean;
  onChange: (patch: Partial<typeof form>) => void;
  onClose: () => void;
  onPreview: () => void;
  onConfirm: () => void;
  onSend: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-black/40 p-3 sm:items-center sm:justify-center"
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-notification-title"
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="review-notification-title" className="text-lg font-bold text-[var(--ink)]">
              Kirim Notifikasi Needs Review
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Inbox selalu dibuat. Push hanya dikirim ke perangkat aktif.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="soft-button-secondary min-h-11 text-xs"
          >
            Tutup
          </button>
        </div>

        {!preview ? (
          <div className="mt-5 grid gap-3">
            <Field label="Judul Notifikasi">
              <input
                value={form.title}
                maxLength={100}
                onChange={(event) => onChange({ title: event.target.value })}
              />
            </Field>
            <Field label="Pesan Notifikasi">
              <textarea
                value={form.message}
                maxLength={2000}
                rows={5}
                onChange={(event) => onChange({ message: event.target.value })}
              />
            </Field>
            <Field label="Tujuan Aman">
              <select
                value={form.actionType}
                onChange={(event) =>
                  onChange({ actionType: event.target.value as "open_inbox" | "open_profile" })
                }
                className="min-h-11 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3"
              >
                <option value="open_profile">Profile</option>
                <option value="open_inbox">Inbox</option>
              </select>
            </Field>
            <button type="button" onClick={onPreview} className="soft-button-primary min-h-11">
              Lihat Preview
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="grid gap-2 rounded-xl bg-[var(--surface-frame)] p-4 text-sm sm:grid-cols-2">
              <p>
                Dipilih: <strong>{preview.selectedCount}</strong>
              </p>
              <p>
                Memenuhi syarat: <strong>{preview.eligibleCount}</strong>
              </p>
              <p>
                Dilewati: <strong>{preview.skippedCount}</strong>
              </p>
              <p>
                Push aktif: <strong>{preview.activePushRecipients}</strong>
              </p>
              <p>
                Tanpa push: <strong>{preview.withoutPushRecipients}</strong>
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line)] p-4 text-sm">
              <p className="font-semibold text-[var(--ink)]">{form.title}</p>
              <p className="mt-1 text-[var(--ink-secondary)]">{form.message}</p>
            </div>
            {!preview.allowed ? (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                {preview.blockedReason}
              </p>
            ) : !confirming ? (
              <button type="button" onClick={onConfirm} className="soft-button-primary min-h-11">
                Lanjutkan Konfirmasi
              </button>
            ) : (
              <div className="rounded-xl border border-[var(--line)] p-4">
                <p className="font-semibold text-[var(--ink)]">
                  Kirim {preview.eligibleCount} notifikasi ke Inbox?
                </p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onSend}
                  className="soft-button-primary mt-4 min-h-11 disabled:opacity-50"
                >
                  {submitting ? "Mengirim…" : `Kirim ${preview.eligibleCount} Notifikasi`}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm font-semibold text-[var(--ink)]">
      {label}
      <span className="[&>input]:min-h-11 [&>input]:w-full [&>input]:rounded-lg [&>input]:border [&>input]:border-[var(--line)] [&>input]:bg-[var(--surface)] [&>input]:px-3 [&>textarea]:w-full [&>textarea]:rounded-lg [&>textarea]:border [&>textarea]:border-[var(--line)] [&>textarea]:bg-[var(--surface)] [&>textarea]:p-3">
        {children}
      </span>
    </label>
  );
}

function CampaignList({
  campaigns,
  onCancel,
  onSelect,
}: {
  campaigns: Campaign[] | undefined;
  onCancel: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  if (campaigns === undefined)
    return <p className="text-sm text-[var(--ink-muted)]">Memuat campaign…</p>;
  if (campaigns.length === 0)
    return <p className="text-sm text-[var(--ink-muted)]">Belum ada invite campaign.</p>;
  return (
    <div className="space-y-3">
      {campaigns.map((campaign) => (
        <article
          key={campaign.campaignId}
          className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-bold text-[var(--ink)]">{campaign.title}</h3>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                {campaign.status} · Inbox{" "}
                {(campaign.inboxCreatedCount ?? 0) + (campaign.inboxIdempotentCount ?? 0)}/
                {campaign.snapshotRecipientCount} · Dilewati {campaign.skippedCount}
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">{campaign.maskedInviteUrl}</p>
            </div>
            {["draft", "ready", "queued", "sending"].includes(campaign.status) ? (
              <button
                type="button"
                onClick={() => onCancel(campaign.campaignId)}
                className="soft-button-secondary min-h-11 text-xs"
              >
                Batalkan
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onSelect(campaign.campaignId)}
              className="soft-button-secondary min-h-11 text-xs"
            >
              Lihat Detail
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}

function CampaignDetailPanel({
  detail,
  onCancel,
}: {
  detail: CampaignDetail;
  onCancel: (id: string) => void;
}) {
  const { campaign, summary } = detail;
  return (
    <section className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-[var(--ink)]">{campaign.title}</h3>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            {campaign.status} · {campaign.maskedInviteUrl}
          </p>
        </div>
        {["draft", "ready", "queued", "sending"].includes(campaign.status) ? (
          <button
            type="button"
            onClick={() => onCancel(campaign.campaignId)}
            className="soft-button-secondary min-h-11 text-xs"
          >
            Batalkan Campaign
          </button>
        ) : null}
      </div>
      <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Summary label="Terpilih" value={summary.selected ?? campaign.snapshotRecipientCount} />
        <Summary label="Memenuhi syarat" value={summary.eligible ?? 0} />
        <Summary
          label="Inbox total"
          value={summary.inboxDelivered ?? summary.inboxCreated + (summary.inboxIdempotent ?? 0)}
        />
        <Summary label="Inbox baru" value={summary.inboxCreated} />
        <Summary label="Inbox idempotent" value={summary.inboxIdempotent ?? 0} />
        <Summary label="Target push" value={summary.pushTargets ?? 0} />
        <Summary label="Push terkirim" value={summary.pushSent} />
        <Summary label="Tanpa push" value={summary.noSubscription} />
        <Summary label="Push gagal" value={summary.pushFailed} />
        <Summary label="Sudah join" value={summary.alreadyJoined ?? 0} />
        <Summary label="Pernah diundang" value={summary.alreadyInvited ?? 0} />
        <Summary label="Invalid/eksklusi" value={summary.invalid ?? 0} />
        <Summary label="Dibuka" value={summary.opened} />
        <Summary label="Link dibuka" value={summary.clicked} />
        <Summary label="Dilewati" value={summary.skipped} />
        <Summary label="Total snapshot" value={campaign.snapshotRecipientCount} />
      </div>
      <p className="mt-3 text-xs text-[var(--ink-muted)]" aria-live="polite">
        {summary.countsReconciled === false
          ? "Perhitungan campaign belum lengkap; periksa detail penerima."
          : "Inbox adalah sumber delivery. Push dihitung terpisah berdasarkan perangkat aktif."}
      </p>
      <div className="mt-4 space-y-2">
        {detail.recipients.page.map((recipient) => (
          <div
            key={recipient.recipientId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface)] px-3 py-2 text-sm"
          >
            <span className="font-medium text-[var(--ink)]">{recipient.displayName}</span>
            <span className="text-[var(--ink-secondary)]">
              {deriveInviteStatus({
                inboxCreatedAt: recipient.inboxCreatedAt,
                pushStatus: recipient.pushStatus,
                openedAt: recipient.openedAt,
                ctaClickedAt: recipient.ctaClickedAt,
                skippedAt: recipient.skippedAt,
              })}
              {recipient.skipReason ? ` · ${recipient.skipReason}` : ""}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs text-[var(--ink-muted)]">
        Audit: {detail.audit.map((row) => row.action).join(" · ") || "Belum ada"}
      </p>
    </section>
  );
}

function Summary({ label, value }: { label: string; value: number }) {
  return (
    <p className="rounded-lg bg-[var(--surface)] px-3 py-2 text-[var(--ink-secondary)]">
      {label}: <strong className="text-[var(--ink)]">{value}</strong>
    </p>
  );
}

function CancelConfirmation({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3"
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-campaign-title"
        className="w-full max-w-md rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
      >
        <h2 id="cancel-campaign-title" className="text-lg font-bold text-[var(--ink)]">
          Batalkan campaign?
        </h2>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Inbox yang sudah dibuat tetap tersimpan, tetapi link dan batch baru akan dinonaktifkan.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={onCancel} className="soft-button-secondary min-h-11">
            Kembali
          </button>
          <button type="button" onClick={onConfirm} className="soft-button-primary min-h-11">
            Batalkan Campaign
          </button>
        </div>
      </section>
    </div>
  );
}
