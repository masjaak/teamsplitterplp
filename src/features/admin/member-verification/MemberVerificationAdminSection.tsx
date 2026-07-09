import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import {
  getSectionRows,
  normalizeVerificationDashboard,
  resolveVerificationDashboardView,
  setLatestMemberVerificationDebugState,
  type RolloutReport,
  type SectionId,
  type VerificationDashboard,
  type VerificationProfile,
  type VerificationProfileUpdateRequest,
  type VerificationStatus,
} from "./memberVerificationState";

const SECTIONS: Array<{ id: SectionId; label: string; empty: string }> = [
  {
    id: "completion",
    label: "Needs Completion",
    empty: "Belum ada signed-in profile yang perlu melengkapi onboarding.",
  },
  {
    id: "pending",
    label: "Pending Review",
    empty: "Belum ada member baru yang menunggu review.",
  },
  {
    id: "updates",
    label: "Profile Updates",
    empty: "Belum ada update profile verified member yang menunggu review.",
  },
  {
    id: "needs",
    label: "Needs Review",
    empty: "Belum ada member yang butuh review ulang.",
  },
  {
    id: "verified",
    label: "Verified Members",
    empty: "Belum ada member verified.",
  },
  { id: "rejected", label: "Rejected", empty: "Belum ada member rejected." },
  { id: "banned", label: "Banned", empty: "Belum ada member banned." },
  { id: "legacy", label: "Legacy Rollout", empty: "" },
];

type MutationResult = { ok: true; profileId: string; memberStatus: VerificationStatus };
type UpdateMutationResult = {
  ok: true;
  requestId: string;
  profileId: string;
  status: "approved" | "rejected";
};

export function MemberVerificationAdminSection() {
  const adminToken = getAdminToken();
  const [search, setSearch] = useState("");
  const [section, setSection] = useState<SectionId>("pending");
  const [busyId, setBusyId] = useState<string | null>(null);
  const lastSuccessfulResultRef = useRef<VerificationDashboard | null>(null);
  const approve = useAdminMutation<{ profileId: string }, MutationResult>(
    anyApi.profiles.approveMemberVerificationProfile,
  );
  const markNeedsReview = useAdminMutation<{ profileId: string }, MutationResult>(
    anyApi.profiles.markMemberVerificationNeedsReview,
  );
  const reject = useAdminMutation<{ profileId: string }, MutationResult>(
    anyApi.profiles.rejectMemberVerificationProfile,
  );
  const ban = useAdminMutation<{ profileId: string }, MutationResult>(
    anyApi.profiles.banMemberVerificationProfile,
  );
  const restorePending = useAdminMutation<{ profileId: string }, MutationResult>(
    anyApi.profiles.restoreMemberVerificationPending,
  );
  const approveProfileUpdate = useAdminMutation<{ requestId: string }, UpdateMutationResult>(
    anyApi.profiles.approveProfileUpdateRequest,
  );
  const rejectProfileUpdate = useAdminMutation<
    { requestId: string; reason?: string },
    UpdateMutationResult
  >(anyApi.profiles.rejectProfileUpdateRequest);
  const bulkVerifyExisting = useAdminMutation<
    { dryRun: false },
    {
      ok: true;
      verifiedCount: number;
      skippedBlockedCount: number;
      skippedIncompleteCount: number;
      skippedAlreadyStatusedCount: number;
      remainingEligible: number;
    }
  >(anyApi.profiles.bulkVerifyExistingProfiles);

  const queryResult = useQuery(
    anyApi.profiles.listMemberVerificationProfiles,
    adminToken
      ? {
          adminToken,
          search: search.trim() || undefined,
          limit: 1000,
        }
      : "skip",
  ) as unknown;
  const normalizedQueryResult = useMemo(
    () => normalizeVerificationDashboard(queryResult),
    [queryResult],
  );
  useEffect(() => {
    if (normalizedQueryResult) {
      lastSuccessfulResultRef.current = normalizedQueryResult;
    }
  }, [normalizedQueryResult]);
  const view = resolveVerificationDashboardView({
    adminToken,
    queryResult,
    lastGoodDashboard: normalizedQueryResult ?? lastSuccessfulResultRef.current,
  });
  const result = view.dashboard;
  const activeRows = useMemo(() => getSectionRows(result, section), [result, section]);
  const activeMeta = SECTIONS.find((item) => item.id === section) ?? SECTIONS[0];

  useEffect(() => {
    const term = search.trim();
    if (!term || !result || activeRows.length > 0) return;
    const firstSectionWithResults = SECTIONS.find((item) => getSectionRows(result, item.id).length > 0);
    if (firstSectionWithResults && firstSectionWithResults.id !== section) {
      setSection(firstSectionWithResults.id);
    }
  }, [activeRows.length, result, search, section]);

  useEffect(() => {
    setLatestMemberVerificationDebugState({
      functionName: "profiles.listMemberVerificationProfiles",
      queryState: view.authLoading
        ? "auth-loading"
        : view.refetching
          ? "refetching"
          : view.initialLoading
            ? "query-loading"
            : "ready",
      hasDashboard: result !== null,
      counts: result?.counts ?? null,
      section,
      searchState: search.trim() ? "set" : "empty",
    });
  }, [result, search, section, view.authLoading, view.initialLoading, view.refetching]);

  async function runAction(
    profileId: string,
    action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending",
  ) {
    setBusyId(profileId);
    try {
      const config = actionConfig(action);
      const res = await config.run(profileId);
      if (res.ok === true && res.memberStatus === config.expectedStatus) {
        toast.success(config.success);
        return;
      }
      console.error("[Member Verification] Unexpected mutation result", res);
      toast.error(config.error);
    } catch (error) {
      console.error(`[Member Verification] ${action} failed`, error);
      toast.error(actionConfig(action).error);
    } finally {
      setBusyId(null);
    }
  }

  async function runUpdateAction(requestId: string, action: "approve_update" | "reject_update") {
    setBusyId(requestId);
    try {
      const reason =
        action === "reject_update"
          ? window.prompt("Alasan reject update profile? Kosongkan kalau tidak perlu.")?.trim() ||
            undefined
          : undefined;
      const res =
        action === "approve_update"
          ? await approveProfileUpdate({ requestId })
          : await rejectProfileUpdate({ requestId, reason });
      if (res.ok === true) {
        toast.success(
          action === "approve_update"
            ? "Update profile berhasil diapprove."
            : "Update profile berhasil direject.",
        );
        return;
      }
      toast.error("Gagal memproses update profile.");
    } catch (error) {
      console.error(`[Member Verification] ${action} failed`, error);
      toast.error("Gagal memproses update profile.");
    } finally {
      setBusyId(null);
    }
  }

  function actionConfig(action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending") {
    const configs = {
      approve: {
        expectedStatus: "verified_member" as const,
        success: "Member berhasil diapprove.",
        error: "Gagal approve member.",
        run: (profileId: string) => approve({ profileId }),
      },
      needs_review: {
        expectedStatus: "needs_review" as const,
        success: "Member dipindah ke needs review.",
        error: "Gagal ubah ke needs review.",
        run: (profileId: string) => markNeedsReview({ profileId }),
      },
      reject: {
        expectedStatus: "rejected" as const,
        success: "Member berhasil direject.",
        error: "Gagal reject member.",
        run: (profileId: string) => reject({ profileId }),
      },
      ban: {
        expectedStatus: "banned" as const,
        success: "Member berhasil diban.",
        error: "Gagal ban member.",
        run: (profileId: string) => ban({ profileId }),
      },
      restore_pending: {
        expectedStatus: "pending_review" as const,
        success: "Member dikembalikan ke pending review.",
        error: "Gagal restore member.",
        run: (profileId: string) => restorePending({ profileId }),
      },
    };
    return configs[action];
  }

  async function handleBulkVerifyExistingProfiles() {
    const report = result?.rolloutReport;
    if (!report || report.eligibleForBulkVerify <= 0) return;
    const confirmationText = "VERIFY EXISTING PLP MEMBERS";
    const typed = window.prompt(
      `Ketik "${confirmationText}" untuk bulk verify ${report.eligibleForBulkVerify} existing member valid. ` +
        "Blocked, incomplete, dan profile yang sudah punya memberStatus akan dilewati.",
    );
    if (typed !== confirmationText) {
      toast.error("Bulk verify dibatalkan: teks konfirmasi tidak cocok.");
      return;
    }
    setBusyId("__bulk_verify_existing__");
    try {
      const res = await bulkVerifyExisting({ dryRun: false });
      if (res.ok === true) {
        toast.success(
          `Verified ${res.verifiedCount} existing profiles. Skipped: ${res.skippedBlockedCount} blocked, ${res.skippedIncompleteCount} incomplete, ${res.skippedAlreadyStatusedCount} already statused.${
            res.remainingEligible > 0 ? ` ${res.remainingEligible} remaining.` : ""
          }`,
        );
      }
    } catch (error) {
      console.error("[Member Verification] bulk verify failed", error);
      toast.error(extractErrorMessage(error, "Gagal bulk verify profile existing."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--ink)]" />
            <h2 className="text-base font-bold text-[var(--ink)]">Verifikasi Member</h2>
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Kurasi onboarding member baru sebelum akses room dan fitur internal dibuka.
          </p>
        </div>
        {result ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            <Stat label="Needs Completion" value={result.counts.needsCompletion} tone="sky" />
            <Stat label="Pending" value={result.counts.pendingReview} tone="amber" />
            <Stat label="Profile Updates" value={result.counts.profileUpdates} tone="amber" />
            <Stat label="Needs Review" value={result.counts.needsReview} tone="sky" />
            <Stat label="Verified" value={result.counts.verified} tone="emerald" />
            <Stat label="Rejected" value={result.counts.rejected} tone="rose" />
            <Stat label="Banned" value={result.counts.banned} />
            <Stat label="Legacy" value={result.counts.legacyWithoutStatus} />
          </div>
        ) : null}
      </div>

      <label className="relative mt-4 block">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cari WA, nickname MLBB, ID MLBB, display name, kota..."
          className="soft-input w-full pl-10!"
        />
      </label>

      <div className="mt-4 flex flex-wrap gap-1.5 border-b border-[var(--line)] pb-1">
        {SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={
              "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors " +
              (section === item.id
                ? "bg-[var(--ink)] text-[var(--surface)]"
                : "text-[var(--ink-muted)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]")
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      {view.refetching ? (
        <p className="mt-4 text-xs font-semibold text-[var(--ink-muted)]">
          Memperbarui data verifikasi member...
        </p>
      ) : null}

      {view.initialLoading ? <VerificationLoadingState authLoading={view.authLoading} /> : null}

      {!view.initialLoading && result && section !== "legacy" && activeRows.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">{activeMeta.empty}</p>
      ) : null}

      {!view.initialLoading && result && section === "updates" && activeRows.length > 0 ? (
        <div className="mt-4 space-y-3">
          {(activeRows as VerificationProfileUpdateRequest[]).map((request) => (
            <ProfileUpdateRequestCard
              key={request.requestId}
              request={request}
              busy={busyId === request.requestId}
              onAction={runUpdateAction}
            />
          ))}
        </div>
      ) : null}

      {!view.initialLoading &&
      result &&
      section !== "legacy" &&
      section !== "updates" &&
      activeRows.length > 0 ? (
        <div className="mt-4 space-y-3">
          {(activeRows as VerificationProfile[]).map((row) => (
            <VerificationProfileCard
              key={row.profileId}
              row={row}
              section={section}
              busy={busyId === row.profileId}
              onAction={runAction}
            />
          ))}
        </div>
      ) : null}

      {!view.initialLoading && section === "legacy" && result ? (
        <LegacyRolloutPanel
          report={result.rolloutReport}
          diagnostics={result.diagnostics}
          legacyCount={result.counts.legacyWithoutStatus}
          busy={busyId === "__bulk_verify_existing__"}
          onBulkVerify={handleBulkVerifyExistingProfiles}
        />
      ) : null}
    </section>
  );
}

function ProfileUpdateRequestCard({
  request,
  busy,
  onAction,
}: {
  request: VerificationProfileUpdateRequest;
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
            WA {row.whatsappDisplayName || "-"} / {row.discordUsername || "Discord -"} /{" "}
            {row.mlbbNickname || "MLBB -"} / {row.mlbbIdMasked}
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

function VerificationProfileCard({
  row,
  section,
  busy,
  onAction,
}: {
  row: VerificationProfile;
  section: SectionId;
  busy: boolean;
  onAction: (
    profileId: string,
    action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending",
  ) => void;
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
            WA {row.whatsappDisplayName || "-"} / {row.discordUsername || "Discord -"} /{" "}
            {row.mlbbNickname || "MLBB -"} / {row.mlbbIdMasked}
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
          {actions.map((action) => (
            <StatusAction
              key={action.action}
              label={action.label}
              disabled={busy}
              onClick={() => onAction(row.profileId, action.action)}
            />
          ))}
        </div>
      </div>

      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <DetailRow label="Bucket" value={formatBucketLabel(row.bucket)} />
        <DetailRow label="Approvable" value={row.approvable ? "Ya" : "Tidak"} />
        <DetailRow label="WhatsApp" value={row.whatsappDisplayName ?? "-"} />
        <DetailRow label="Display name" value={row.displayName ?? "-"} />
        <DetailRow label="Discord" value={row.discordUsername ?? "-"} />
        <DetailRow label="MLBB nickname" value={row.mlbbNickname ?? "-"} />
        <DetailRow label="MLBB ID" value={row.mlbbIdMasked} />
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
        <DetailRow label="Sudah join grup" value={row.alreadyJoinedCommunityGroup ?? "-"} />
        <DetailRow label="Referral" value={row.referralName ?? "-"} />
        <DetailRow label="Consent kultur" value={row.cultureConsent ? "Ya" : "Belum"} />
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
          label="Catatan status"
          value={row.needsReviewReason || row.rejectedReason || row.bannedReason}
        />
      </div>
    </article>
  );
}

function getActionsForSection(section: SectionId, row: VerificationProfile) {
  if (section === "pending") {
    return [
      { label: "Approve", action: "approve" as const },
      { label: "Needs Review", action: "needs_review" as const },
      { label: "Reject", action: "reject" as const },
      { label: "Ban", action: "ban" as const },
    ];
  }
  if (section === "needs") {
    return [
      { label: "Approve", action: "approve" as const },
      { label: "Restore Pending", action: "restore_pending" as const },
      { label: "Reject", action: "reject" as const },
      { label: "Ban", action: "ban" as const },
    ];
  }
  if (section === "verified") {
    return [
      { label: "Needs Review", action: "needs_review" as const },
      { label: "Ban", action: "ban" as const },
    ];
  }
  if (section === "rejected") {
    return [
      { label: "Restore Pending", action: "restore_pending" as const },
      { label: "Ban", action: "ban" as const },
    ];
  }
  if (section === "banned" && row.memberStatus === "banned") {
    return [{ label: "Restore Pending", action: "restore_pending" as const }];
  }
  return [];
}

function VerificationLoadingState({ authLoading }: { authLoading: boolean }) {
  return (
    <div className="mt-4 space-y-3" aria-busy="true">
      <p className="text-sm text-[var(--ink-muted)]">
        {authLoading ? "Menunggu sesi admin..." : "Memuat data verifikasi member..."}
      </p>
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
        <div className="h-4 w-48 animate-pulse rounded bg-[var(--line)]" />
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="h-3 animate-pulse rounded bg-[var(--line)]" />
          <div className="h-3 animate-pulse rounded bg-[var(--line)]" />
          <div className="h-3 animate-pulse rounded bg-[var(--line)]" />
          <div className="h-3 animate-pulse rounded bg-[var(--line)]" />
        </div>
      </div>
    </div>
  );
}

function LegacyRolloutPanel({
  report,
  diagnostics,
  legacyCount,
  busy,
  onBulkVerify,
}: {
  report: RolloutReport | null;
  diagnostics: VerificationDashboard["diagnostics"];
  legacyCount: number;
  busy: boolean;
  onBulkVerify: () => void;
}) {
  if (!report) {
    return (
      <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-muted)]">
        Rollout report belum tersedia.
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <p className="font-bold">Production memberStatus rollout panel</p>
          <p className="mt-1 leading-relaxed">
            {report.profilesWithoutMemberStatus > 0
              ? `${report.profilesWithoutMemberStatus} profile belum punya memberStatus. Jangan aktifkan strict gate sebelum eligible existing member diverifikasi.`
              : "Semua profile sudah punya memberStatus atau tidak ada legacy row yang perlu dimigrasi."}
          </p>
        </div>
        <button
          type="button"
          onClick={onBulkVerify}
          disabled={busy || report.eligibleForBulkVerify <= 0}
          className="soft-button-secondary bg-white text-xs disabled:opacity-50"
        >
          {busy ? "Verifying..." : "Bulk Verify Existing Valid Members"}
        </button>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        <RolloutStat label="Total profiles" value={report.totalProfiles} />
        <RolloutStat label="With memberStatus" value={report.profilesWithMemberStatus} />
        <RolloutStat label="Without memberStatus" value={report.profilesWithoutMemberStatus} />
        <RolloutStat label="Legacy bucket" value={legacyCount} />
        <RolloutStat label="Eligible bulk verify" value={report.eligibleForBulkVerify} />
        <RolloutStat label="Skipped blocked" value={report.excludedBlocked} />
        <RolloutStat label="Skipped incomplete" value={report.excludedIncomplete} />
        <RolloutStat label="Already statused" value={report.profilesWithMemberStatus} />
        <RolloutStat label="Already verified" value={report.alreadyVerified} />
      </div>
      <div className="mt-3 grid gap-1.5 text-[11px] text-amber-900 sm:grid-cols-2">
        <p>
          Rejected/banned/needs review: <strong>{report.alreadyRejectedBannedNeedsReview}</strong>
        </p>
        <p>
          Legacy fallback active: <strong>{report.legacyFallbackActive ? "yes" : "no"}</strong>
        </p>
      </div>
      {report.profilesWithoutMemberStatus > 0 ? (
        <p className="mt-3 rounded-lg border border-amber-300 bg-white/70 px-3 py-2 font-semibold">
          Warning: profiles without memberStatus still exist. The bulk action requires typing VERIFY
          EXISTING PLP MEMBERS and will not run automatically.
        </p>
      ) : null}
      {diagnostics ? <VerificationDiagnosticsPanel diagnostics={diagnostics} /> : null}
    </div>
  );
}

function VerificationDiagnosticsPanel({
  diagnostics,
}: {
  diagnostics: NonNullable<VerificationDashboard["diagnostics"]>;
}) {
  return (
    <div className="mt-4 rounded-lg border border-amber-200 bg-white/80 p-3">
      <p className="font-bold">Diagnostics</p>
      <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
        <RolloutStat label="Signed-in source count" value={diagnostics.totalSignedUsers} />
        <RolloutStat label="Total profiles" value={diagnostics.totalProfiles} />
        <RolloutStat label="Bucket sum" value={diagnostics.bucketSum} />
        <RolloutStat label="Overlap warnings" value={diagnostics.overlapCount} />
        <RolloutStat label="Signed + profile" value={diagnostics.signedUsersWithProfile} />
        <RolloutStat label="Signed no profile" value={diagnostics.signedUsersWithoutProfile} />
        <RolloutStat label="Profiles not signed" value={diagnostics.profilesNotInSignedUsers} />
        <RolloutStat label="Duplicate buckets" value={diagnostics.duplicateProfileBucketCount} />
      </div>
      <div className="mt-3 space-y-1 text-[11px] leading-relaxed text-amber-900">
        <p>Dashboard Signed-in Users: {diagnostics.sources.dashboardSignedInUsers}</p>
        <p>Dashboard Landing Review Pending: {diagnostics.sources.dashboardPendingApproval}</p>
        <p>Member Verification: {diagnostics.sources.memberVerification}</p>
      </div>
    </div>
  );
}

function StatusAction({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="soft-button-secondary px-2.5 py-1.5 text-[11px] disabled:opacity-50"
    >
      {disabled ? "..." : label}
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
        : status === "needs_completion" || status === "legacy_without_status"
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
  return status.replace(/_/g, " ");
}

function formatCurrentMemberStatus(row: VerificationProfile) {
  return row.currentMemberStatus ? row.currentMemberStatus.replace(/_/g, " ") : "none";
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "emerald" | "amber" | "sky" | "rose";
}) {
  const toneClass =
    tone === "emerald"
      ? "text-emerald-600"
      : tone === "amber"
        ? "text-amber-600"
        : tone === "sky"
          ? "text-sky-600"
          : tone === "rose"
            ? "text-rose-600"
            : "text-[var(--ink)]";
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2">
      <p className="text-[10px] tracking-wider text-[var(--ink-muted)] uppercase">{label}</p>
      <p className={"text-lg font-bold " + toneClass}>{value}</p>
    </div>
  );
}

function RolloutStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-white/70 px-3 py-2">
      <p className="text-[10px] tracking-wider text-amber-800 uppercase">{label}</p>
      <p className="mt-0.5 text-base font-bold text-amber-950">{value}</p>
    </div>
  );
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
