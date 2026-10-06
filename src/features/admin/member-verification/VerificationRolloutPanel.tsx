import type { RolloutReport, VerificationDashboard } from "./memberVerificationState";

export function LegacyRolloutPanel({
  report,
  diagnostics,
  needsUpdateCount,
  busy,
  onBulkVerify,
}: {
  report: RolloutReport | null;
  diagnostics: VerificationDashboard["diagnostics"];
  needsUpdateCount: number;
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
          <p className="font-bold">Legacy rollout diagnostics</p>
          <p className="mt-1 leading-relaxed">
            {report.profilesWithoutMemberStatus > 0
              ? `${report.profilesWithoutMemberStatus} profile belum punya memberStatus. Default path sekarang minta member update form terbaru dulu sebelum masuk Pending Review.`
              : "Semua profile sudah punya memberStatus atau tidak ada legacy row yang perlu ditindaklanjuti."}
          </p>
        </div>
        <button
          type="button"
          onClick={onBulkVerify}
          disabled={busy || report.eligibleForBulkVerify <= 0}
          className="soft-button-secondary bg-white text-xs disabled:opacity-50"
        >
          {busy ? "Verifying..." : "Advanced: Bulk Verify Existing Members"}
        </button>
      </div>
      <p className="mt-3 rounded-lg border border-amber-300 bg-white/70 px-3 py-2 font-semibold">
        Gunakan hanya kalau admin yakin data lama sudah valid dan tidak perlu update ulang.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        <RolloutStat label="Total profiles" value={report.totalProfiles} />
        <RolloutStat label="With memberStatus" value={report.profilesWithMemberStatus} />
        <RolloutStat label="Without memberStatus" value={report.profilesWithoutMemberStatus} />
        <RolloutStat label="Needs Update bucket" value={needsUpdateCount} />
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
          Warning: the bulk action still requires typing VERIFY EXISTING PLP MEMBERS and will never
          run automatically.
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

function RolloutStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-white/70 px-3 py-2">
      <p className="text-[10px] tracking-wider text-amber-800 uppercase">{label}</p>
      <p className="mt-0.5 text-base font-bold text-amber-950">{value}</p>
    </div>
  );
}
