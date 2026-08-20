export type HealthIssue = {
  severity: "critical" | "warning";
  message: string;
  stage?: string;
  action: string;
};

export type RepairAction = "none" | "blocked" | "skipped" | "repair";

export type RepairReport = {
  stageId: string;
  repairAction: RepairAction;
};

export type RecoveryStage = {
  _id: string;
  order: number;
  name: string;
  status: string;
};

export type RecoveryHealth = {
  status: string;
  issues: HealthIssue[];
};

type Props = {
  health?: RecoveryHealth | null;
  stages: RecoveryStage[];
  reports?: Record<string, RepairReport>;
  busy?: boolean;
  onRunHealth: () => void;
  onStageDryRun: (stageId: string) => void;
  onStageRepair: (stageId: string) => void;
};

export function repairableStageIds(stages: RecoveryStage[]): string[] {
  return stages.filter((stage) => stage.order > 1).map((stage) => stage._id);
}

export function isRepairReady(action: RepairAction): boolean {
  return action === "repair";
}

export function repairActionLabel(action: RepairAction): string {
  switch (action) {
    case "repair":
      return "Repair aman untuk dijalankan";
    case "blocked":
      return "Ada hasil selesai — repair otomatis tidak aman";
    case "skipped":
      return "Stage tidak prematur — tidak perlu repair";
    default:
      return "Belum dicek";
  }
}

export function TournamentRecoveryPanel({
  health,
  stages,
  reports = {},
  busy = false,
  onRunHealth,
  onStageDryRun,
  onStageRepair,
}: Props) {
  void onRunHealth;
  const repairable = repairableStageIds(stages);
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
      <div className="tournament-recovery space-y-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-semibold">Recovery &amp; Safety</h2>
          <button
            type="button"
            className="rounded-xl border border-[var(--line)] px-3 py-2 text-sm"
            onClick={onRunHealth}
            disabled={busy}
          >
            Muat Health Check
          </button>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-medium uppercase tracking-wide text-[var(--ink-muted)]">
            Health check
          </p>
          {health === null || health === undefined ? (
            <p className="health-loading text-sm text-[var(--ink-muted)]">Memuat health check…</p>
          ) : health.issues.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)]">Tidak ada isu terdeteksi.</p>
          ) : (
            <ul className="space-y-2">
              {health.issues.map((issue, index) => (
                <li
                  key={index}
                  className={`rounded-xl border p-3 ${
                    issue.severity === "critical" ? "border-destructive/30" : "border-[var(--line)]"
                  }`}
                >
                  <p
                    className={`text-xs font-semibold uppercase ${
                      issue.severity === "critical" ? "text-destructive" : "text-[var(--ink-muted)]"
                    }`}
                  >
                    <span className={`severity-${issue.severity}`}>{issue.severity}</span>
                  </p>
                  <p className="mt-1 text-sm">{issue.message}</p>
                  {issue.action && (
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">{issue.action}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-3">
          <p className="text-xs font-medium uppercase tracking-wide text-[var(--ink-muted)]">
            Repair stage lanjutan
          </p>
          {repairable.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)]">
              Tidak ada stage lanjutan yang dapat direpair.
            </p>
          ) : (
            <ul className="space-y-2">
              {stages
                .filter((stage) => repairable.includes(stage._id))
                .map((stage) => {
                  const report = reports[stage._id];
                  return (
                    <li
                      key={stage._id}
                      data-stage-id={stage._id}
                      className="flex flex-col gap-2 rounded-xl border border-[var(--line)] p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="font-medium">{stage.name}</p>
                        <p className="text-xs text-[var(--ink-muted)]">
                          {stage.status}
                          {report ? ` · ${repairActionLabel(report.repairAction)}` : ""}
                        </p>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <button
                          type="button"
                          className="dry-run-btn rounded-xl border border-[var(--line)] px-3 py-2 text-sm"
                          onClick={() => onStageDryRun(stage._id)}
                          disabled={busy}
                        >
                          Cek Repair
                        </button>
                        {report && isRepairReady(report.repairAction) && (
                          <button
                            type="button"
                            className="repair-btn rounded-xl bg-[var(--ink)] px-3 py-2 text-sm text-[var(--surface)]"
                            onClick={() => onStageRepair(stage._id)}
                            disabled={busy}
                          >
                            Jalankan Repair
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
