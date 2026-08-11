import { formatRankWithStars } from "@/lib/rank-stars";
import type React from "react";
import { CompetitiveApplyPanel } from "@/features/admin/competitive/CompetitiveApplyPanel";
import type {
  BalancedCompetitiveTeamGeneration,
  CompetitiveApplyPreview,
} from "@/features/admin/competitive/types";

export function CompetitiveTeamPanel({
  teamCount,
  teamSize,
  includeFlex,
  includeWaitlist,
  savedSelectionCount,
  catalogCount,
  generation,
  applyPreview,
  disabled,
  saving,
  applying,
  onTeamCountChange,
  onTeamSizeChange,
  onIncludeFlexChange,
  onIncludeWaitlistChange,
  onGenerate,
  onReset,
  onApply,
}: {
  teamCount: number;
  teamSize: number;
  includeFlex: boolean;
  includeWaitlist: boolean;
  savedSelectionCount: number;
  catalogCount: number;
  generation: BalancedCompetitiveTeamGeneration | null | undefined;
  applyPreview: CompetitiveApplyPreview | undefined;
  disabled: boolean;
  saving: boolean;
  applying: boolean;
  onTeamCountChange: (value: number) => void;
  onTeamSizeChange: (value: number) => void;
  onIncludeFlexChange: (value: boolean) => void;
  onIncludeWaitlistChange: (value: boolean) => void;
  onGenerate: () => void;
  onReset: () => void;
  onApply: () => void;
}) {
  const hasSavedSelection = savedSelectionCount > 0;
  const catalogReady = catalogCount >= teamCount;
  const generateDisabled = disabled || saving || applying || !hasSavedSelection || !catalogReady;
  const helperText = !hasSavedSelection
    ? "Jalankan Simpan / Jalankan Seleksi dulu sebelum generate team kompetitif."
    : `${savedSelectionCount.toLocaleString("id-ID")} pemain seleksi tersimpan siap digenerate.`;

  return (
    <section className="mb-6">
      <div className="mb-3 grid gap-3 xl:grid-cols-[minmax(280px,1fr)_auto] xl:items-start">
        <div className="max-w-xl">
          <h2 className="text-lg font-semibold text-[var(--ink)] lg:whitespace-nowrap">
            Generate Team Kompetitif
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Bagi pemain Selected ke team yang lebih rata.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Preview dulu, belum mengubah bracket.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-4 xl:flex xl:items-end xl:justify-end">
          <label className="text-xs font-semibold text-muted-foreground">
            Team count
            <input
              type="number"
              min={1}
              max={32}
              value={teamCount}
              onChange={(e) => onTeamCountChange(Math.max(1, Number(e.target.value) || 1))}
              className="soft-input mt-1 h-10 w-24 px-3 py-2 text-sm"
              disabled={disabled}
            />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">
            Team size
            <input
              type="number"
              min={1}
              max={10}
              value={teamSize}
              onChange={(e) => onTeamSizeChange(Math.max(1, Number(e.target.value) || 5))}
              className="soft-input mt-1 h-10 w-24 px-3 py-2 text-sm"
              disabled={disabled}
            />
          </label>
          <label className="flex h-10 items-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-muted-foreground">
            <input
              type="checkbox"
              checked={includeFlex}
              onChange={(e) => onIncludeFlexChange(e.target.checked)}
              disabled={disabled}
            />
            Flex fill
          </label>
          <label className="flex h-10 items-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-muted-foreground">
            <input
              type="checkbox"
              checked={includeWaitlist}
              onChange={(e) => onIncludeWaitlistChange(e.target.checked)}
              disabled={disabled}
            />
            Waitlist
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-4 sm:justify-end xl:col-span-1 xl:items-center xl:justify-end">
            <button
              type="button"
              onClick={onGenerate}
              disabled={generateDisabled}
              className="soft-button-primary inline-flex !min-h-10 w-full min-w-fit items-center justify-center whitespace-normal !px-5 !py-2 text-center text-sm disabled:cursor-not-allowed disabled:opacity-50 sm:!w-auto"
            >
              {saving ? "Generate..." : "Generate Team"}
            </button>
            <button
              type="button"
              onClick={onReset}
              disabled={disabled || saving || applying || !generation}
              className="btn-secondary inline-flex min-h-9 w-full min-w-fit items-center justify-center whitespace-normal !px-3 !py-2 text-center text-xs text-destructive disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              Reset Team Kompetitif
            </button>
          </div>
        </div>
      </div>

      <div
        className={`mb-3 rounded-[12px] border p-3 text-sm ${
          hasSavedSelection
            ? "border-emerald-300/60 bg-emerald-50 text-emerald-900"
            : "border-amber-300/60 bg-amber-50 text-amber-900"
        }`}
      >
        {helperText}
      </div>

      <div className="mb-3 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-xs text-muted-foreground">
        {savedSelectionCount} pemain Selected · {teamCount} team · {catalogCount}/{teamCount} identity
        siap
        {!catalogReady
          ? ` · Tournament membutuhkan ${teamCount} identitas tim, tetapi hanya ${catalogCount} identitas aktif yang tersedia.`
          : ""}
      </div>

      <div className="mb-3 rounded-[12px] border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-900">
        Team Kompetitif masih preview. Tekan apply untuk mengganti Hasil Split Team utama.
      </div>

      {generation === undefined ? (
        <div className="soft-card p-4">
          <div className="space-y-3">
            <div className="h-3 w-52 animate-pulse rounded bg-[var(--surface-frame)]" />
            <div className="h-3 w-80 max-w-full animate-pulse rounded bg-[var(--surface-frame)]" />
          </div>
        </div>
      ) : !generation ? (
        <CompetitiveEmptyCard>Belum ada hasil team kompetitif tersimpan.</CompetitiveEmptyCard>
      ) : (
        <div className="space-y-3">
          <CompetitiveApplyPanel
            generation={generation}
            applyPreview={applyPreview}
            disabled={disabled}
            saving={saving}
            applying={applying}
            onApply={onApply}
          />
          {generation.warnings.length > 0 ? (
            <div className="rounded-[12px] border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-900">
              <div className="font-semibold">Warnings</div>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {generation.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="grid gap-3 lg:grid-cols-2">
            {generation.teams.map((team) => (
              <div
                key={team.teamIndex}
                className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--ink)]">{team.teamName}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Total score {team.totalScore.toLocaleString("id-ID")} · gap{" "}
                      {team.scoreGapFromAverage.toLocaleString("id-ID")}
                    </p>
                  </div>
                  <span className="rounded-full border border-[var(--line)] px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                    {team.roleCoverage.length}/5 role
                  </span>
                </div>
                <ol className="mt-3 space-y-2">
                  {team.players.map((player) => (
                    <li
                      key={player.playerId}
                      className="flex min-w-0 items-start justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-[var(--ink)]">{player.nickname}</span>
                        <span className="text-muted-foreground"> · {player.name}</span>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {player.assignedCompetitiveRole} ·{" "}
                          {formatRankWithStars(player.rank, player.rankStars)}
                          {player.fallbackUsed ? " · via role cadangan" : ""}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {player.rankScore.toLocaleString("id-ID")}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function CompetitiveEmptyCard({ children }: { children: React.ReactNode }) {
  return <div className="soft-card p-5 text-center text-sm text-muted-foreground">{children}</div>;
}
