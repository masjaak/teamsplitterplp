import type { Dispatch, SetStateAction } from "react";
import { ArrowDown, ArrowUp, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Stage, TournamentData } from "../../model/types";
import { participantName, move } from "./model";
import { formatKillDiff } from "@/lib/kill-diff";

export function TournamentQualifierReview({
  data,
  stage,
  advancement,
  busy,
  seedingMethod,
  manualQualifiers,
  setManualQualifiers,
  manualSeedOrder,
  setManualSeedOrder,
  onPreview,
  onConfirm,
}: {
  data: TournamentData;
  stage: Stage;
  advancement: any;
  busy: boolean;
  seedingMethod: string;
  manualQualifiers: Set<string>;
  setManualQualifiers: Dispatch<SetStateAction<Set<string>>>;
  manualSeedOrder: string[];
  setManualSeedOrder: Dispatch<SetStateAction<string[]>>;
  onPreview: () => void;
  onConfirm: () => void;
}) {
  function toggleQualifier(participantId: string) {
    const next = new Set(manualQualifiers);
    if (next.has(participantId)) next.delete(participantId);
    else next.add(participantId);
    setManualQualifiers(next);
    setManualSeedOrder((current) =>
      next.has(participantId)
        ? current.includes(participantId)
          ? current
          : [...current, participantId]
        : current.filter((id) => id !== participantId),
    );
  }

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-semibold">Qualifier Preview</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Standings dihitung server-side. Tie unresolved tidak diteruskan otomatis.
          </p>
        </div>
        <Button variant="outline" onClick={onPreview} disabled={busy}>
          Hitung Qualifier
        </Button>
      </div>
      {advancement && (
        <div className="mt-4">
          <p className="mb-3 rounded-xl bg-[var(--surface-frame)] p-3 text-sm font-semibold">
            {advancement.requiredQualifierCount} Team Qualified ·{" "}
            {advancement.qualifierSlotsByGroup?.some((entry: any) => entry.group)
              ? advancement.qualifierSlotsByGroup
                  .filter((entry: any) => entry.group)
                  .map((entry: any) => `Group ${entry.group} Top ${entry.slots}`)
                  .join(" · ")
              : stage.config.advancement?.mode === "per_group"
                ? `Top ${stage.config.advancement.topN} per group`
                : `Top ${stage.config.advancement?.topN} overall`}
          </p>
          {advancement.killRecapIssues?.length > 0 && (
            <p
              role="alert"
              className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
            >
              Stage 2 tertahan: rekap Kill Diff{" "}
              {advancement.killRecapIssues
                .map(
                  (issue: any) =>
                    `Group ${issue.group} ${issue.reason === "stale" ? "perlu diverifikasi ulang karena skor resmi berubah" : "belum diisi"}`,
                )
                .join("; ")}
              . Isi lewat Bracket Match → Standings → Kill Diff, lalu Hitung Qualifier lagi.
            </p>
          )}
          {advancement.unresolvedParticipantIds.length > 0 && (
            <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              Posisi masih seri setelah Poin → H2H → Kill Diff:{" "}
              {advancement.standings
                .filter((row: any) =>
                  advancement.unresolvedParticipantIds.includes(row.participantId),
                )
                .map(
                  (row: any) =>
                    `${row.group ? `Group ${row.group} ` : ""}#${row.rank} ${row.displayName}`,
                )
                .join(", ")}
              . Periksa Kill Diff atau pilih tepat {advancement.requiredQualifierCount} qualifier
              secara manual.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr>
                  {[
                    "",
                    "Rank",
                    "Participant",
                    "Group",
                    "P",
                    "W",
                    "L",
                    "Points",
                    "Game Diff",
                    "Kill Diff",
                  ].map((head) => (
                    <th key={head} className="border-b border-[var(--line)] px-3 py-2">
                      {head}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {advancement.standings.map((row: any) => (
                  <tr key={`${row.group}-${row.participantId}`}>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={manualQualifiers.has(row.participantId)}
                        disabled={busy}
                        onChange={() => toggleQualifier(row.participantId)}
                      />
                    </td>
                    <td className="px-3 py-2">{row.rank}</td>
                    <td className="px-3 py-2 font-semibold">{row.displayName}</td>
                    <td className="px-3 py-2">{row.group ?? "—"}</td>
                    <td className="px-3 py-2">{row.played}</td>
                    <td className="px-3 py-2">{row.wins}</td>
                    <td className="px-3 py-2">{row.losses}</td>
                    <td className="px-3 py-2">{row.points}</td>
                    <td className="px-3 py-2">{row.scoreDiff}</td>
                    <td className="px-3 py-2">{row.killsFor === undefined ? "—" : formatKillDiff(row.killDiff)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {seedingMethod === "manual" && (
            <div className="mt-4 rounded-xl border border-[var(--line)] p-3">
              <p className="text-sm font-semibold">Urutan seed manual</p>
              <div className="mt-3 space-y-2">
                {manualSeedOrder.map((participantId, index) => (
                  <div
                    key={participantId}
                    className="flex items-center justify-between gap-3 rounded-lg bg-[var(--surface-subtle)] px-3 py-2 text-sm"
                  >
                    <span>
                      {index + 1}. {participantName(data, participantId)}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={index === 0}
                        onClick={() => setManualSeedOrder(move(manualSeedOrder, index, index - 1))}
                        aria-label={`Naikkan seed ${participantName(data, participantId)}`}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={index === manualSeedOrder.length - 1}
                        onClick={() => setManualSeedOrder(move(manualSeedOrder, index, index + 1))}
                        aria-label={`Turunkan seed ${participantName(data, participantId)}`}
                      >
                        <ArrowDown />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="mt-4 flex justify-end">
            <Button
              onClick={onConfirm}
              disabled={busy || advancement.killRecapIssues?.length > 0}
            >
              <Check /> Confirm Advancement
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
