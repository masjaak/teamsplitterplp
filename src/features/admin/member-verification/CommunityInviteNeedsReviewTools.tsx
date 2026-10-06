import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useConvex, useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import { JoinClaimsPanel } from "./JoinClaimsPanel";
import type { VerificationProfile } from "./memberVerificationState";
import {
  deriveInviteStatus,
  nextInviteComposerState,
  toggleInviteSelection,
  type InviteComposerState,
} from "./communityInviteState";

import type { InviteStatusData, Preview, InviteSelectionFilter, SelectionPreview, ReviewPreview, Campaign, CampaignDetail } from "./CommunityInviteTypes";
import { Composer, ReviewComposer } from "./CommunityInviteComposers";
import { CampaignList, CampaignDetailPanel, CancelConfirmation } from "./CommunityInviteCampaignPanels";
import { CommunityInviteRecipients } from "./CommunityInviteRecipients";

const DEFAULT_TITLE = "Undangan Bergabung ke Grup Pak Login Pak";
const DEFAULT_BODY =
  "Pendaftaran akunmu sudah kami terima. Silakan bergabung ke grup WhatsApp resmi Pak Login Pak melalui tombol di bawah ini.";
const DEFAULT_REVIEW_TITLE = "Pendaftaran Masih Dalam Review";
const DEFAULT_REVIEW_MESSAGE =
  "Pendaftaranmu masih dalam proses review. Cek Profile dan Inbox untuk informasi berikutnya.";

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
  initialView,
  initialClaimId,
  renderProfile,
}: {
  adminToken: string;
  rows: VerificationProfile[];
  search?: string;
  initialView?: "recipients" | "campaigns" | "claims";
  initialClaimId?: string;
  renderProfile: (row: VerificationProfile) => ReactNode;
}) {
  const convex = useConvex();
  const createDraft = useMutation(anyApi.communityInviteCampaigns.createCampaignDraft);
  const prepareCampaign = useMutation(anyApi.communityInviteCampaigns.prepareCampaign);
  const queueCampaign = useMutation(anyApi.communityInviteCampaigns.queueCampaign);
  const cancelCampaign = useMutation(anyApi.communityInviteCampaigns.cancelCampaign);
  const sendReviewNotification = useMutation(anyApi.communityInviteCampaigns.sendReviewNotification);
  const [selected, setSelected] = useState<string[]>([]);
  const [selectionMode, setSelectionMode] = useState<"explicit" | "all">("explicit");
  const [inviteFilter, setInviteFilter] = useState("all");
  const [claimFilter, setClaimFilter] = useState("all");
  const [view, setView] = useState<"recipients" | "campaigns" | "claims">(initialView ?? "recipients");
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
    adminToken && rows.length > 0 ? { adminToken, profileIds: rows.map((row) => row.profileId) } : "skip",
  ) as Record<string, InviteStatusData | null> | undefined;
  const joinClaimStatusByProfile = useQuery(
    anyApi.communityInviteJoinClaims.getNeedsReviewJoinClaimStatuses,
    adminToken && rows.length > 0 ? { adminToken, profileIds: rows.map((row) => row.profileId) } : "skip",
  ) as Record<string, "pending" | "confirmed" | "rejected" | null> | undefined;
  const campaigns = useQuery(
    anyApi.communityInviteCampaigns.listCampaigns,
    adminToken ? { adminToken, limit: 25 } : "skip",
  ) as Campaign[] | undefined;
  const campaignDetail = useQuery(
    anyApi.communityInviteCampaigns.getCampaignDetail,
    adminToken && selectedCampaignId
      ? { adminToken, campaignId: selectedCampaignId, paginationOpts: { numItems: 500, cursor: null } }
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
  const visibleProfileIds = useMemo(
    () => visibleRows.map((row) => row.profileId),
    [visibleRows],
  );
  const allVisibleSelected =
    selectionMode === "all" ||
    (visibleProfileIds.length > 0 && visibleProfileIds.every((profileId) => selected.includes(profileId)));
  const someVisibleSelected =
    selectionMode !== "all" && visibleProfileIds.some((profileId) => selected.includes(profileId));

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
    if (!selectionPreview || selectionPreview.overLimit || selectionPreview.selectedCount === 0) {
      return;
    }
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
      <div className="mb-4 flex flex-wrap items-center gap-2" role="tablist" aria-label="Undangan grup">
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

      {view === "claims" ? <JoinClaimsPanel adminToken={adminToken} initialClaimId={initialClaimId} /> : view === "campaigns" ? (
        <>
          <CampaignList
            campaigns={campaigns}
            onCancel={setCancelTarget}
            onSelect={setSelectedCampaignId}
          />
          {campaignDetail ? <CampaignDetailPanel detail={campaignDetail} onCancel={setCancelTarget} /> : null}
        </>
      ) : (
        <CommunityInviteRecipients
          selectAllRef={selectAllRef}
          allVisibleSelected={allVisibleSelected}
          selectionPreview={selectionPreview}
          toggleAllVisible={toggleAllVisible}
          selectedCount={selectedCount}
          hasSelection={hasSelection}
          openComposer={openComposer}
          openReviewComposer={openReviewComposer}
          inviteFilter={inviteFilter}
          setInviteFilter={setInviteFilter}
          claimFilter={claimFilter}
          setClaimFilter={setClaimFilter}
          visibleRows={visibleRows}
          selectionMode={selectionMode}
          selected={selected}
          toggleRow={toggleRow}
          statusByProfile={statusByProfile}
          joinClaimStatusByProfile={joinClaimStatusByProfile}
          renderProfile={renderProfile}
        />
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
      {cancelTarget ? <CancelConfirmation onCancel={() => setCancelTarget(null)} onConfirm={cancel} /> : null}
    </div>
  );
}
