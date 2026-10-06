import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { extractErrorMessage } from "@/lib/errors";
import { formatNotificationDateTimeWib } from "@/lib/history-date";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type ClaimStatus = "pending" | "confirmed" | "rejected";

type ClaimRow = {
  claimId: string;
  status: ClaimStatus;
  attemptCount: number;
  claimedAt: number;
  lastClaimedAt: number;
  reviewedAt: number | null;
  reviewNote: string | null;
  confirmedAt: number | null;
  confirmedBy: string | null;
  rejectedAt: number | null;
  campaign: { campaignId: string; title: string; status: string; expiresAt: number | null } | null;
  member: {
    displayName: string;
    username: string | null;
    whatsappDisplayName: string | null;
    verificationStatus: string | null;
    inviteStatus: string | null;
    invitedAt: number | null;
    openedAt: number | null;
    ctaClickedAt: number | null;
    accessState: "member" | "restricted";
  };
  approvalHandoff:
    | { status: "ready"; reason: null }
    | { status: "blocked"; reason: string }
    | {
        status: "approved" | "already_approved";
        reason: null;
        approvedAt: number | null;
        approvedBy: string | null;
        approvalSource: "community_invite_join_claim" | "existing_approval";
        onboardingNotificationCreated: boolean;
      };
};

type ClaimDetail = ClaimRow & {
  audit: Array<{
    action: "submitted" | "resubmitted" | "confirmed" | "rejected";
    actorType: "member" | "admin";
    actorLabel: string | null;
    attemptCount: number;
    createdAt: number;
  }>;
};

type ClaimPage = { page: ClaimRow[]; continueCursor: string; isDone: boolean };
type ClaimSummary = {
  pending: { count: number; capped: boolean };
  confirmed: { count: number; capped: boolean };
  rejected: { count: number; capped: boolean };
};
type Campaign = { campaignId: string; title: string };

function localDate(value: number) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function summaryCount(value: { count: number; capped: boolean } | undefined) {
  if (!value) return "…";
  return value.capped ? `${value.count}+` : String(value.count);
}

function statusLabel(status: ClaimStatus) {
  if (status === "pending") return "Pending Review";
  if (status === "confirmed") return "Confirmed";
  return "Rejected";
}

function approvalLabel(status: ClaimRow["approvalHandoff"]["status"]) {
  if (status === "ready") return "Siap Disetujui";
  if (status === "approved") return "Member Disetujui";
  if (status === "already_approved") return "Sudah Disetujui Sebelumnya";
  return "Tidak Dapat Disetujui";
}

export function JoinClaimsPanel({
  adminToken,
  initialClaimId,
}: {
  adminToken: string;
  initialClaimId?: string;
}) {
  const [status, setStatus] = useState<"all" | ClaimStatus>("pending");
  const [campaignId, setCampaignId] = useState("");
  const [claimedDate, setClaimedDate] = useState("");
  const [search, setSearch] = useState("");
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(initialClaimId ?? null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [reviewNote, setReviewNote] = useState("");
  const [busy, setBusy] = useState<"confirm" | "reject" | "approve" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const claims = useQuery(
    anyApi.communityInviteJoinClaims.listJoinClaims,
    adminToken
      ? {
          adminToken,
          status: status === "all" ? undefined : status,
          campaignId: campaignId || undefined,
          paginationOpts: { numItems: 25, cursor: null },
        }
      : "skip",
  ) as ClaimPage | undefined;
  const summary = useQuery(
    anyApi.communityInviteJoinClaims.getJoinClaimSummary,
    adminToken ? { adminToken } : "skip",
  ) as ClaimSummary | undefined;
  const campaigns = useQuery(
    anyApi.communityInviteCampaigns.listCampaigns,
    adminToken ? { adminToken, limit: 25 } : "skip",
  ) as Campaign[] | undefined;
  const detail = useQuery(
    anyApi.communityInviteJoinClaims.getJoinClaimForAdmin,
    adminToken && selectedClaimId ? { adminToken, claimId: selectedClaimId } : "skip",
  ) as ClaimDetail | null | undefined;
  const confirmClaim = useMutation(anyApi.communityInviteJoinClaims.confirmJoinClaim);
  const rejectClaim = useMutation(anyApi.communityInviteJoinClaims.rejectJoinClaim);
  const approveMember = useMutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim);

  const rows = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase();
    return (claims?.page ?? []).filter((claim) => {
      if (claimedDate && localDate(claim.claimedAt) !== claimedDate) return false;
      if (!keyword) return true;
      return [
        claim.member.displayName,
        claim.member.username,
        claim.member.whatsappDisplayName,
        claim.campaign?.title,
      ].some((value) => value?.toLocaleLowerCase().includes(keyword));
    });
  }, [claimedDate, claims?.page, search]);

  const confirm = async () => {
    if (!detail || busy) return;
    setBusy("confirm");
    setError(null);
    try {
      await confirmClaim({ adminToken, claimId: detail.claimId });
      setConfirmOpen(false);
    } catch (reviewError) {
      setError(extractErrorMessage(reviewError, "Klaim belum dapat dikonfirmasi."));
    } finally {
      setBusy(null);
    }
  };

  const reject = async () => {
    if (!detail || busy) return;
    const note = reviewNote.trim();
    if (note.length < 5 || note.length > 300) {
      setError("Catatan review harus terdiri dari 5–300 karakter.");
      return;
    }
    setBusy("reject");
    setError(null);
    try {
      await rejectClaim({ adminToken, claimId: detail.claimId, reviewNote: note });
      setReviewNote("");
    } catch (reviewError) {
      setError(extractErrorMessage(reviewError, "Klaim belum dapat ditolak."));
    } finally {
      setBusy(null);
    }
  };

  const approve = async () => {
    if (!detail || busy || detail.approvalHandoff.status !== "ready") return;
    setBusy("approve");
    setError(null);
    try {
      await approveMember({ adminToken, claimId: detail.claimId });
      setApprovalOpen(false);
    } catch (approvalError) {
      setError(extractErrorMessage(approvalError, "Member belum dapat disetujui."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-4" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-amber-100 px-3 py-2 font-semibold text-amber-900">
          Pending {summaryCount(summary?.pending)}
        </span>
        <span className="rounded-full bg-emerald-100 px-3 py-2 font-semibold text-emerald-900">
          Confirmed {summaryCount(summary?.confirmed)}
        </span>
        <span className="rounded-full bg-rose-100 px-3 py-2 font-semibold text-rose-900">
          Rejected {summaryCount(summary?.rejected)}
        </span>
      </div>

      <div className="grid gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-xs font-semibold text-[var(--ink-secondary)]">
          Status
          <select value={status} onChange={(event) => setStatus(event.target.value as typeof status)} className="min-h-11 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3">
            <option value="all">Semua status</option>
            <option value="pending">Pending Review</option>
            <option value="confirmed">Confirmed</option>
            <option value="rejected">Rejected</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-[var(--ink-secondary)]">
          Campaign
          <select value={campaignId} onChange={(event) => setCampaignId(event.target.value)} className="min-h-11 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3">
            <option value="">Semua campaign</option>
            {(campaigns ?? []).map((campaign) => <option key={campaign.campaignId} value={campaign.campaignId}>{campaign.title}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-[var(--ink-secondary)]">
          Tanggal klaim
          <input type="date" value={claimedDate} onChange={(event) => setClaimedDate(event.target.value)} className="min-h-11 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3" />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-[var(--ink-secondary)]">
          Cari member
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nama atau username" className="min-h-11 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3" />
        </label>
      </div>
      <p className="text-xs text-[var(--ink-muted)]">Pencarian dan tanggal menyaring 25 klaim yang dimuat; status dan campaign difilter server-side.</p>

      {claims === undefined ? <p className="text-sm text-[var(--ink-muted)]">Memuat Join Claim…</p> : null}
      {claims && rows.length === 0 ? <p className="text-sm text-[var(--ink-muted)]">Belum ada Join Claim pada filter ini.</p> : null}
      <div className="grid gap-3">
        {rows.map((claim) => (
          <article key={claim.claimId} className="grid gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 sm:grid-cols-[1fr_auto] sm:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate font-bold text-[var(--ink)]">{claim.member.displayName}</h3>
                <span className="rounded-full bg-[var(--surface)] px-2 py-1 text-xs font-semibold text-[var(--ink-secondary)]">{statusLabel(claim.status)}</span>
                <span className="rounded-full bg-[var(--surface)] px-2 py-1 text-xs font-semibold text-[var(--ink-secondary)]">{approvalLabel(claim.approvalHandoff.status)}</span>
              </div>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">{claim.member.username ? `@${claim.member.username} · ` : ""}{claim.campaign?.title ?? "Campaign tidak tersedia"}</p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">Join Claim Status: {statusLabel(claim.status)} · Member Status: {claim.member.verificationStatus ?? "tidak tersedia"} · Approval Handoff: {approvalLabel(claim.approvalHandoff.status)}</p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">Klaim {formatNotificationDateTimeWib(claim.claimedAt)} · Percobaan {claim.attemptCount} · Link dibuka {claim.member.ctaClickedAt ? formatNotificationDateTimeWib(claim.member.ctaClickedAt) : "belum"}</p>
            </div>
            <button type="button" onClick={() => { setSelectedClaimId(claim.claimId); setError(null); setReviewNote(""); }} className="soft-button-secondary min-h-11 text-xs">
              Review Claim
            </button>
          </article>
        ))}
      </div>

      {detail ? (
        <ClaimDetailPanel
          claim={detail}
          reviewNote={reviewNote}
          error={error}
          busy={busy}
          onReviewNote={setReviewNote}
          onConfirm={() => setConfirmOpen(true)}
          onReject={() => void reject()}
          onApprove={() => setApprovalOpen(true)}
          onClose={() => setSelectedClaimId(null)}
        />
      ) : null}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Konfirmasi Sudah Bergabung</AlertDialogTitle>
            <AlertDialogDescription>Ini hanya mengonfirmasi klaim bergabung ke grup. Status member dan role tidak akan berubah.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirm()} disabled={busy !== null}>Konfirmasi Sudah Bergabung</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={approvalOpen} onOpenChange={setApprovalOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Setujui sebagai Member PLP?</AlertDialogTitle>
            <AlertDialogDescription>
              Tindakan ini akan mengubah status akun menjadi member yang disetujui, menghapusnya dari Needs Review, dan mengirim pesan onboarding melalui Inbox.
              <span className="mt-2 block">Join claim sudah dikonfirmasi, tetapi approval tetap membutuhkan tindakan admin ini.</span>
              {detail?.approvalHandoff.status === "blocked" ? (
                <span className="mt-2 block" role="status">{detail.approvalHandoff.reason}</span>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction onClick={() => void approve()} disabled={busy !== null || detail?.approvalHandoff.status !== "ready"}>
              {busy === "approve" ? "Menyetujui…" : "Ya, Setujui Member"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function ClaimDetailPanel({
  claim,
  reviewNote,
  error,
  busy,
  onReviewNote,
  onConfirm,
  onReject,
  onApprove,
  onClose,
}: {
  claim: ClaimDetail;
  reviewNote: string;
  error: string | null;
  busy: "confirm" | "reject" | "approve" | null;
  onReviewNote: (value: string) => void;
  onConfirm: () => void;
  onReject: () => void;
  onApprove: () => void;
  onClose: () => void;
}) {
  return (
    <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--ink-muted)]">Join Claim</p>
          <h3 className="mt-1 text-lg font-bold text-[var(--ink)]">{claim.member.displayName}</h3>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">Status verifikasi saat ini: {claim.member.verificationStatus ?? "tidak tersedia"}</p>
        </div>
        <button type="button" onClick={onClose} className="soft-button-secondary min-h-11 text-xs">Tutup Detail</button>
      </div>
      <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
        <p>Campaign: <strong>{claim.campaign?.title ?? "Tidak tersedia"}</strong></p>
        <p>Status claim: <strong>{statusLabel(claim.status)}</strong></p>
        <p>Diundang: <strong>{claim.member.invitedAt ? formatNotificationDateTimeWib(claim.member.invitedAt) : "-"}</strong></p>
        <p>Inbox dibuka: <strong>{claim.member.openedAt ? formatNotificationDateTimeWib(claim.member.openedAt) : "-"}</strong></p>
        <p>Link diklik: <strong>{claim.member.ctaClickedAt ? formatNotificationDateTimeWib(claim.member.ctaClickedAt) : "-"}</strong></p>
        <p>Klaim dikirim: <strong>{formatNotificationDateTimeWib(claim.claimedAt)}</strong></p>
        <p>Join Claim Status: <strong>{statusLabel(claim.status)}</strong></p>
        <p>Member Status: <strong>{claim.member.verificationStatus ?? "tidak tersedia"}</strong></p>
        <p>Access: <strong>{claim.member.accessState}</strong></p>
        <p>Approval Handoff: <strong>{approvalLabel(claim.approvalHandoff.status)}</strong></p>
      </div>
      {claim.confirmedAt ? <p className="mt-3 text-sm text-[var(--ink-secondary)]">Dikonfirmasi {formatNotificationDateTimeWib(claim.confirmedAt)} oleh {claim.confirmedBy ?? "Admin PLP"}.</p> : null}
      <p className="mt-4 text-xs text-[var(--ink-muted)]">Riwayat: {claim.audit.map((row) => `${row.action} (attempt ${row.attemptCount})`).join(" · ") || "Belum ada"}</p>

      {claim.status === "pending" ? (
        <div className="mt-5 grid gap-3 border-t border-[var(--line)] pt-4">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onConfirm} disabled={busy !== null} className="soft-button-primary min-h-11 disabled:opacity-50">Konfirmasi Sudah Bergabung</button>
          </div>
          <label htmlFor="join-claim-review-note" className="grid gap-1 text-sm font-semibold text-[var(--ink)]">
            Alasan penolakan
            <textarea id="join-claim-review-note" value={reviewNote} onChange={(event) => onReviewNote(event.target.value)} minLength={5} maxLength={300} rows={3} aria-describedby={error ? "join-claim-review-error" : undefined} className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 font-normal" placeholder="Jelaskan alasan secara aman dan singkat." />
          </label>
          <button type="button" onClick={onReject} disabled={busy !== null} className="soft-button-secondary min-h-11 justify-self-start disabled:opacity-50">Tolak Klaim</button>
        </div>
      ) : claim.reviewNote ? <p className="mt-4 text-sm text-[var(--ink-secondary)]">Catatan review: {claim.reviewNote}</p> : null}
      {claim.status === "confirmed" ? (
        <div className="mt-5 grid gap-3 border-t border-[var(--line)] pt-4">
          <div>
            <p className="font-semibold text-[var(--ink)]">Dampak approval</p>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">Status berubah menjadi verified member, user keluar dari Needs Review, akses member mengikuti status canonical, dan Inbox onboarding dikirim.</p>
          </div>
          {claim.approvalHandoff.status === "ready" ? (
            <button type="button" onClick={onApprove} disabled={busy !== null} className="soft-button-primary min-h-11 justify-self-start disabled:opacity-50">
              Setujui sebagai Member PLP
            </button>
          ) : claim.approvalHandoff.status === "blocked" ? (
            <p className="text-sm text-amber-800" role="status">{claim.approvalHandoff.reason}</p>
          ) : (
            <div className="text-sm text-[var(--ink-secondary)]" role="status">
              <p>{approvalLabel(claim.approvalHandoff.status)}</p>
              <p className="mt-1">Disetujui: {claim.approvalHandoff.approvedAt ? formatNotificationDateTimeWib(claim.approvalHandoff.approvedAt) : "waktu tidak tersedia"} · {claim.approvalHandoff.approvedBy ?? "Admin PLP"}</p>
              <p className="mt-1">Sumber: {claim.approvalHandoff.approvalSource === "community_invite_join_claim" ? "Community Invite Join Claim" : "Approval existing"}</p>
              <p className="mt-1">Onboarding Inbox: {claim.approvalHandoff.onboardingNotificationCreated ? "dibuat" : "tidak dibuat ulang"}</p>
            </div>
          )}
        </div>
      ) : null}
      {error ? <p id="join-claim-review-error" className="mt-3 text-sm text-red-700" role="alert">{error}</p> : null}
    </section>
  );
}
