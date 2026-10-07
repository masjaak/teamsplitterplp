import { useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { toast } from "sonner";
import {
  TournamentRecoveryPanel,
  type HealthIssue,
  type RepairReport,
} from "../TournamentRecoveryPanel";
import { formatTournamentLabel } from "../model/labels";
import type { TournamentData } from "../model/types";
import { extractErrorMessage } from "@/lib/errors";
import { getTournamentHealth, repairTournamentStage } from "@/lib/tournaments";

export function TournamentActivityTab({
  data,
  adminToken,
}: {
  data: TournamentData;
  adminToken: string;
}) {
  const health = useQuery(anyApi.tournaments.healthCheck, {
    adminToken,
    tournamentId: data.tournament._id,
  }) as { status: string; issues: HealthIssue[] } | undefined;
  const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState<Record<string, RepairReport>>({});

  async function runHealth() {
    setBusy(true);
    try {
      await getTournamentHealth(data.tournament._id);
    } finally {
      setBusy(false);
    }
  }

  async function runStageDryRun(stageId: string) {
    setBusy(true);
    try {
      const report = (await repairTournamentStage(
        data.tournament._id,
        stageId,
        true,
      )) as RepairReport;
      setReports((current) => ({ ...current, [stageId]: report }));
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal cek repair stage."));
    } finally {
      setBusy(false);
    }
  }

  async function runStageRepair(stageId: string) {
    if (
      !window.confirm(
        "Repair menghapus match premature pada stage ini dan mengembalikannya ke status configured. Lanjutkan?",
      )
    )
      return;
    setBusy(true);
    try {
      const report = (await repairTournamentStage(
        data.tournament._id,
        stageId,
        false,
      )) as RepairReport;
      setReports((current) => ({ ...current, [stageId]: report }));
      toast.success("Repair stage selesai. Generate ulang bracket setelah kualifikasi tersedia.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal repair stage."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <TournamentRecoveryPanel
        health={health}
        stages={data.stages.map((stage) => ({
          _id: stage._id,
          order: stage.order,
          name: stage.name,
          status: stage.status,
        }))}
        reports={reports}
        busy={busy}
        onRunHealth={() => void runHealth()}
        onStageDryRun={(stageId) => void runStageDryRun(stageId)}
        onStageRepair={(stageId) => void runStageRepair(stageId)}
      />
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <h2 className="font-semibold">Admin Activity</h2>
        <div className="mt-4 space-y-3">
          {data.activity.map((entry) => (
            <article key={entry._id} className="rounded-xl border border-[var(--line)] p-4">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <p className="font-semibold">{entry.actorLabel}</p>
                <time className="text-xs text-[var(--ink-muted)]">
                  {new Date(entry.createdAt).toLocaleString("id-ID")}
                </time>
              </div>
              <p className="mt-2 text-sm">
                {formatTournamentLabel(entry.action.replace("tournament.", ""))}
              </p>
              {(entry.before || entry.after) && (
                <p className="mt-2 break-words text-xs text-[var(--ink-muted)]">
                  {entry.before ?? "—"} → {entry.after ?? "—"}
                </p>
              )}
            </article>
          ))}
          {data.activity.length === 0 && (
            <p className="text-sm text-[var(--ink-muted)]">
              Belum ada activity untuk tournament ini.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
