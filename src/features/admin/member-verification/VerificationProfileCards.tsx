import { getDiscoverySourceLabel, getMaritalStatusLabel } from "@/lib/onboarding-eligibility";
import type {
  ProfileUpdateReviewRequest,
  SectionId,
  VerificationProfile,
  VerificationStatus,
} from "./memberVerificationState";

export function ProfileUpdateRequestCard({
  request,
  busy,
  onAction,
}: {
  request: ProfileUpdateReviewRequest;
  busy: boolean;
  onAction: (requestId: string, action: "approve_update" | "reject_update") => void;
}) {
  const row = request.profile;
  return (
    <article className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-[var(--ink)]">
              {row.displayName || row.whatsappDisplayName || row.mlbbNickname || "Member"}
            </h3>
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
              profile update pending
            </span>
          </div>
          <p className="mt-1 text-xs text-amber-900">
            {row.whatsappDisplayName || "-"} / {row.discordUsername || "Discord -"} /{" "}
            {row.mlbbNickname || "MLBB -"} / {row.mlbbIdMasked} / Server {row.mlbbServerId || "-"}
          </p>
          {row.plpUsername ? (
            <p className="mt-1 text-[11px] text-amber-800">Legacy username: {row.plpUsername}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <StatusAction
            label="Approve Update"
            disabled={busy}
            onClick={() => onAction(request.requestId, "approve_update")}
          />
          <StatusAction
            label="Reject Update"
            disabled={busy}
            onClick={() => onAction(request.requestId, "reject_update")}
          />
        </div>
      </div>

      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <DetailRow label="Submitted" value={formatVerificationTs(request.submittedAt)} />
        <DetailRow label="Changed fields" value={request.changedFields.join(", ") || "-"} />
        <DetailRow label="Member status" value={row.memberStatus.replace(/_/g, " ")} />
        <DetailRow label="Updated" value={formatVerificationTs(row.updatedAt)} />
      </div>

      <div className="mt-3 overflow-hidden rounded-lg border border-amber-200 bg-white/80">
        <div className="grid grid-cols-[0.8fr_1fr_1fr] gap-0 border-b border-amber-200 px-3 py-2 text-[10px] font-bold tracking-wider text-amber-900 uppercase">
          <span>Field</span>
          <span>Current</span>
          <span>Proposed</span>
        </div>
        {request.changedFields.map((field) => (
          <div
            key={field}
            className="grid grid-cols-[0.8fr_1fr_1fr] gap-0 border-b border-amber-100 px-3 py-2 text-xs last:border-b-0"
          >
            <span className="font-semibold text-amber-950">{field}</span>
            <span className="break-words text-amber-900">
              {formatUpdateValue(request.currentSnapshot[field])}
            </span>
            <span className="break-words font-semibold text-[var(--ink)]">
              {formatUpdateValue(request.proposedChanges[field])}
            </span>
          </div>
        ))}
      </div>
    </article>
  );
}

export function VerificationProfileCard({
  row,
  section,
  busy,
  canDeleteMember,
  onAction,
  onMembershipAction,
  onDeleteMember,
}: {
  row: VerificationProfile;
  section: SectionId;
  busy: boolean;
  canDeleteMember: boolean;
  onAction: (
    profileId: string,
    action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending",
    manualApprovalRow?: VerificationProfile,
  ) => void;
  onMembershipAction: (row: VerificationProfile, deactivated: boolean) => void;
  onDeleteMember: (row: VerificationProfile) => void;
}) {
  const actions = getActionsForSection(section, row);
  return (
    <article className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-[var(--ink)]">
              {row.displayName || row.mlbbNickname || "Member"}
            </h3>
            <VerificationStatusBadge
              status={row.memberStatus}
              blocked={row.moderationStatus === "blocked"}
            />
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {row.whatsappDisplayName || "-"} / {row.discordUsername || "Discord -"} /{" "}
            {row.mlbbNickname || "MLBB -"} / {row.mlbbIdMasked} / Server {row.mlbbServerId || "-"}
          </p>
          <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
            Bucket {formatBucketLabel(row.bucket)} / memberStatus {formatCurrentMemberStatus(row)}
          </p>
          {row.plpUsername ? (
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              Legacy username: {row.plpUsername}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <StatusAction
            label={row.membershipDeactivatedAt ? "Aktifkan Kembali" : "Nonaktifkan Member"}
            disabled={busy}
            onClick={() => onMembershipAction(row, !row.membershipDeactivatedAt)}
          />
          {canDeleteMember ? (
            <StatusAction
              label="Hapus Member"
              disabled={busy}
              onClick={() => onDeleteMember(row)}
            />
          ) : null}
          {actions.map((action) => (
            <StatusAction
              key={action.action}
              label={action.action === "approve" ? "Manual Approve" : action.label}
              disabled={busy || (action.action === "approve" && !row.canApprove)}
              disabledReason={
                action.action === "approve" && !row.canApprove ? describeNextAction(row) : undefined
              }
              onClick={() =>
                onAction(
                  row.profileId,
                  action.action,
                  action.action === "approve" ? row : undefined,
                )
              }
            />
          ))}
        </div>
      </div>

      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <DetailRow label="Bucket" value={formatBucketLabel(row.bucket)} />
        <DetailRow label="Approvable" value={row.canApprove ? "Ya" : "Tidak"} />
        <DetailRow label="Kenapa di bucket ini" value={describeBucketReason(row)} />
        <DetailRow label="Tindakan berikutnya" value={describeNextAction(row)} />
        <DetailRow label="Nomor WhatsApp Grup" value={row.whatsappDisplayName ?? "-"} />
        <DetailRow label="Display name" value={row.displayName ?? "-"} />
        <DetailRow label="Discord" value={row.discordUsername ?? "-"} />
        <DetailRow label="MLBB nickname" value={row.mlbbNickname ?? "-"} />
        <DetailRow label="MLBB ID" value={row.mlbbIdMasked} />
        <DetailRow label="Server ID" value={row.mlbbServerId ?? "-"} />
        <DetailRow
          label="Role / Rank"
          value={`${row.mainRole ?? "-"} / ${row.currentRank ?? "-"}`}
        />
        <DetailRow
          label="Domisili"
          value={`${row.cityOrRegency ?? "-"}, ${row.province ?? "-"}${
            row.district ? ` / ${row.district}` : ""
          }`}
        />
        <DetailRow label="Jam main" value={row.usualPlayTime ?? "-"} />
        <DetailRow label="Source" value={describeProfileSource(row)} />
        <DetailRow
          label="Status pernikahan"
          value={getMaritalStatusLabel(row.maritalStatus ?? undefined)}
        />
        <DetailRow
          label="Self-attestation"
          value={
            row.eligibilityAttestedAt
              ? formatVerificationTs(row.eligibilityAttestedAt)
              : "Belum ada"
          }
        />
        <DetailRow
          label="Anak"
          value={
            row.hasChildren === null ? "Belum diisi" : row.hasChildren ? "Ya" : "Belum / Tidak"
          }
        />
        <DetailRow
          label="Tahu dari"
          value={getDiscoverySourceLabel(row.discoverySource ?? undefined)}
        />
        <DetailRow label="Sudah join grup" value={row.alreadyJoinedCommunityGroup ?? "-"} />
        <DetailRow label="Referral" value={row.referralName ?? "-"} />
        <DetailRow label="Consent kultur" value={row.cultureConsent ? "Ya" : "Belum"} />
        <DetailRow
          label="Consent notifikasi"
          value={
            row.notificationConsentAt ? formatVerificationTs(row.notificationConsentAt) : "Belum"
          }
        />
        <DetailRow label="Submitted" value={formatVerificationTs(row.submittedAt)} />
        <DetailRow label="Updated" value={formatVerificationTs(row.updatedAt)} />
        <DetailRow label="Member status" value={formatCurrentMemberStatus(row)} />
        <DetailRow label="Approved" value={formatVerificationTs(row.approvedAt)} />
        <DetailRow label="Rejected" value={formatVerificationTs(row.rejectedAt)} />
        <DetailRow label="Banned" value={formatVerificationTs(row.bannedAt)} />
      </div>
      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <Note
          label="Missing required fields"
          value={row.missingRequiredFields.length > 0 ? row.missingRequiredFields.join(", ") : null}
        />
        <Note label="Alasan join" value={row.reasonToJoin} />
        <Note
          label="Review flags"
          value={row.communityFitFlags.length > 0 ? row.communityFitFlags.join(", ") : null}
        />
        <Note
          label="Catatan status"
          value={row.reasonLabel || row.needsReviewReason || row.rejectedReason || row.bannedReason}
        />
      </div>
    </article>
  );
}

function getActionsForSection(section: SectionId, row: VerificationProfile) {
  if (section === "update") {
    return [
      { label: "Needs Review", action: "needs_review" as const },
      { label: "Ban", action: "ban" as const },
    ];
  }
  if (section === "pending") {
    const actions: Array<{
      label: string;
      action: "approve" | "needs_review" | "reject" | "ban";
    }> = [
      { label: "Needs Review", action: "needs_review" as const },
      { label: "Reject", action: "reject" as const },
      { label: "Ban", action: "ban" as const },
    ];
    actions.unshift({ label: "Approve", action: "approve" as const });
    return actions;
  }
  if (section === "needs") {
    const actions: Array<{
      label: string;
      action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending";
    }> = [
      { label: "Reject", action: "reject" as const },
      { label: "Ban", action: "ban" as const },
    ];
    actions.unshift({ label: "Approve", action: "approve" as const });
    if (row.missingRequiredFields.length === 0) {
      actions.splice(1, 0, {
        label: "Restore Pending",
        action: "restore_pending" as const,
      });
    }
    return actions;
  }
  if (section === "verified") {
    return [
      { label: "Needs Review", action: "needs_review" as const },
      { label: "Ban", action: "ban" as const },
    ];
  }
  if (section === "rejected") {
    const actions: Array<{
      label: string;
      action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending";
    }> = [{ label: "Ban", action: "ban" as const }];
    if (row.missingRequiredFields.length === 0) {
      actions.unshift({ label: "Restore Pending", action: "restore_pending" as const });
    }
    return actions;
  }
  if (section === "banned" && row.memberStatus === "banned") {
    return [{ label: "Restore Pending", action: "restore_pending" as const }];
  }
  return [];
}

function StatusAction({
  label,
  disabled,
  disabledReason,
  onClick,
}: {
  label: string;
  disabled: boolean;
  disabledReason?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={disabledReason}
      onClick={onClick}
      className="soft-button-secondary px-2.5 py-1.5 text-[11px] disabled:opacity-50"
    >
      {disabled && !disabledReason ? "..." : label}
    </button>
  );
}

function VerificationStatusBadge({
  status,
  blocked,
}: {
  status: VerificationStatus;
  blocked: boolean;
}) {
  const cls =
    status === "verified_member"
      ? "bg-emerald-500/15 text-emerald-700"
      : status === "pending_review" || status === "needs_review"
        ? "bg-amber-500/15 text-amber-700"
        : status === "needs_update"
          ? "bg-sky-500/15 text-sky-700"
          : "bg-rose-500/15 text-rose-700";
  return (
    <span className={"rounded-full px-2 py-0.5 text-[10px] font-semibold " + cls}>
      {blocked ? "blocked / " : ""}
      {status.replace(/_/g, " ")}
    </span>
  );
}

function formatBucketLabel(status: VerificationStatus) {
  const labels: Record<VerificationStatus, string> = {
    needs_update: "Needs Update",
    pending_review: "Pending Review",
    needs_review: "Needs Review",
    verified_member: "Verified Members",
    rejected: "Rejected",
    banned: "Banned",
  };
  return labels[status];
}

function formatCurrentMemberStatus(row: VerificationProfile) {
  return row.currentMemberStatus ? row.currentMemberStatus.replace(/_/g, " ") : "none";
}

function describeBucketReason(row: VerificationProfile) {
  return row.reasonLabel || "Data verifikasi butuh tindak lanjut admin.";
}

function describeNextAction(row: VerificationProfile) {
  return row.nextAction || "Tinjau status member lalu lanjutkan tindakan admin yang sesuai.";
}

function describeProfileSource(row: VerificationProfile) {
  if (row.bucket !== "needs_update") return "Profile";
  return row.currentMemberStatus === null ? "Legacy / no memberStatus" : "Profile perlu update";
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] tracking-wider text-[var(--ink-muted)] uppercase">{label}</p>
      <p className="mt-0.5 font-medium text-[var(--ink)]">{value}</p>
    </div>
  );
}

function formatUpdateValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "-";
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "-";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

function Note({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-[var(--ink-secondary)]">
      <span className="font-semibold text-[var(--ink)]">{label}: </span>
      {value || "-"}
    </div>
  );
}

function formatVerificationTs(value: number | null): string {
  if (!value) return "-";
  return new Date(value).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
