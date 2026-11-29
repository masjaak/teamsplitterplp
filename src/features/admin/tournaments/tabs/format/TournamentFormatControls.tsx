import type { Dispatch, SetStateAction } from "react";
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { TournamentField } from "../../components/TournamentField";
import { move } from "./model";

const PRESETS = [
  ["single_elimination", "Single Elimination"],
  ["double_elimination", "Double Elimination"],
  ["round_robin", "Round Robin"],
  ["round_robin_to_single", "Round Robin → Single Elimination"],
  ["round_robin_to_double", "Round Robin → Double Elimination"],
  ["group_to_single", "Group Stage → Single Elimination"],
  ["group_to_double", "Group Stage → Double Elimination"],
  ["custom", "Custom Stages"],
] as const;

type FormatDraft = {
  preset: string;
  setPreset: (value: string) => void;
  groupCount: number;
  setGroupCount: (value: number) => void;
  topN: number;
  setTopN: (value: number) => void;
  setAdvancementMode: (value: "overall" | "per_group") => void;
  bestOf: number;
  setBestOf: (value: number) => void;
  seedingMethod: string;
  setSeedingMethod: (value: string) => void;
  thirdPlace: boolean;
  setThirdPlace: (value: boolean) => void;
  finalBestOf: number;
  setFinalBestOf: (value: number) => void;
  playoffBestOf: number;
  setPlayoffBestOf: (value: number) => void;
  finalStageSize: number;
  setFinalStageSize: (value: number) => void;
  customTypes: string[];
  setCustomTypes: Dispatch<SetStateAction<string[]>>;
};

type FormatSummary = {
  balancedGroups: boolean;
  derivedGroupCount: number;
  effectiveAdvancementMode: "overall" | "per_group";
  draftHasAdvancement: boolean;
  finalStageOptions: number[];
  effectiveFinalStageSize: number;
  selectedCount: number;
  groupSizes: number[];
  expectedRoundRobinMatches: number;
  expectedQualifierCount: number;
  expectedPlayoffByes: number;
  maxTeamsPerGroup: number;
  formatDirty: boolean;
  canPreview: boolean;
};

export function TournamentFormatControls({
  draft,
  summary,
  groupCount,
  busy,
  locked,
  onPreview,
  onSave,
}: {
  draft: FormatDraft;
  summary: FormatSummary;
  groupCount: number;
  busy: boolean;
  locked: boolean;
  onPreview: () => void;
  onSave: () => void;
}) {
  const {
    preset,
    setPreset,
    setGroupCount,
    topN,
    setTopN,
    setAdvancementMode,
    bestOf,
    setBestOf,
    seedingMethod,
    setSeedingMethod,
    thirdPlace,
    setThirdPlace,
    finalBestOf,
    setFinalBestOf,
    playoffBestOf,
    setPlayoffBestOf,
    setFinalStageSize,
    customTypes,
    setCustomTypes,
  } = draft;
  const {
    balancedGroups,
    derivedGroupCount,
    effectiveAdvancementMode,
    draftHasAdvancement,
    finalStageOptions,
    effectiveFinalStageSize,
    selectedCount,
    groupSizes,
    expectedRoundRobinMatches,
    expectedQualifierCount,
    expectedPlayoffByes,
    maxTeamsPerGroup,
    formatDirty,
    canPreview,
  } = summary;

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
      {locked && (
        <div className="mb-4 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-sm">
          <p className="font-semibold text-[var(--warning)]">
            Struktur dikunci karena pertandingan sudah berjalan.
          </p>
          <p className="mt-1 text-[var(--ink-muted)]">
            Format, jumlah group, top N, dan seeding tidak bisa diubah setelah match berjalan atau
            memiliki hasil.
          </p>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-4">
        <TournamentField label="Format Preset" className="lg:col-span-2">
          <SoftSelect value={preset} onValueChange={setPreset} disabled={locked}>
            {PRESETS.map(([value, text]) => (
              <SoftSelectItem key={value} value={value}>
                {text}
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </TournamentField>
        <TournamentField label={balancedGroups ? "Group count (derived)" : "Group count"}>
          <Input
            type="number"
            min={1}
            value={derivedGroupCount}
            readOnly={balancedGroups}
            aria-readonly={balancedGroups}
            disabled={locked}
            className={
              balancedGroups ? "bg-[var(--surface-frame)] text-[var(--ink-secondary)]" : undefined
            }
            onChange={(event) => {
              const next = Number(event.target.value);
              setGroupCount(next);
              setAdvancementMode(next > 1 ? "per_group" : "overall");
            }}
          />
        </TournamentField>
        <TournamentField label="Top N">
          <Input
            type="number"
            min={1}
            value={topN}
            disabled={locked}
            onChange={(event) => setTopN(Number(event.target.value))}
          />
        </TournamentField>
        <TournamentField label="Qualification mode">
          <SoftSelect
            value={effectiveAdvancementMode}
            onValueChange={(value) => setAdvancementMode(value as "overall" | "per_group")}
            disabled={locked || balancedGroups}
          >
            <SoftSelectItem value="per_group">Top N per group</SoftSelectItem>
            <SoftSelectItem value="overall" disabled={derivedGroupCount > 1}>
              Top N overall{derivedGroupCount > 1 ? " (1 group only)" : ""}
            </SoftSelectItem>
          </SoftSelect>
        </TournamentField>
        {draftHasAdvancement && finalStageOptions.length > 0 && (
          <TournamentField label="Ukuran Final Stage">
            <SoftSelect
              value={String(effectiveFinalStageSize)}
              onValueChange={(value) => setFinalStageSize(Number(value))}
              disabled={locked}
            >
              {finalStageOptions.map((size) => (
                <SoftSelectItem key={size} value={String(size)}>
                  Top {size}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </TournamentField>
        )}
        <TournamentField label="Best-of">
          <Input
            type="number"
            min={1}
            step={2}
            value={bestOf}
            disabled={locked}
            onChange={(event) => setBestOf(Number(event.target.value))}
          />
        </TournamentField>
        {preset.includes("_to_") && (
          <TournamentField label="Playoff best-of">
            <Input
              type="number"
              min={1}
              max={5}
              step={2}
              value={playoffBestOf}
              disabled={locked}
              onChange={(event) => setPlayoffBestOf(Number(event.target.value))}
            />
          </TournamentField>
        )}
        <TournamentField label="Final best-of">
          <Input
            type="number"
            min={1}
            step={2}
            value={finalBestOf}
            disabled={locked}
            onChange={(event) => setFinalBestOf(Number(event.target.value))}
          />
        </TournamentField>
        <TournamentField label="Seeding qualifier">
          <SoftSelect value={seedingMethod} onValueChange={setSeedingMethod} disabled={locked}>
            <SoftSelectItem value="standings">Standings order</SoftSelectItem>
            <SoftSelectItem value="snake">Snake seeding</SoftSelectItem>
            <SoftSelectItem value="manual">Manual adjustment</SoftSelectItem>
          </SoftSelect>
        </TournamentField>
        <label className="flex min-h-11 items-center gap-3 rounded-xl border border-input px-3 text-sm">
          <input
            type="checkbox"
            checked={thirdPlace}
            disabled={locked}
            onChange={(event) => setThirdPlace(event.target.checked)}
          />
          Third-place match (Single Elimination)
        </label>
      </div>

      <div className="mt-4 rounded-xl bg-[var(--surface-frame)] p-4 text-sm">
        <p className="font-semibold">Format consequence</p>
        <p className="mt-1 text-[var(--ink-muted)]">
          {selectedCount} team · {derivedGroupCount} grup · {groupSizes.join("/")} team/grup ·{" "}
          {expectedRoundRobinMatches} pertandingan Round Robin ·{" "}
          {effectiveFinalStageSize
            ? `Final Stage Top ${effectiveFinalStageSize}`
            : effectiveAdvancementMode === "per_group"
              ? `Top ${topN}/grup`
              : `Top ${topN} overall`}{" "}
          → {expectedQualifierCount} team playoff · {expectedPlayoffByes} BYE
        </p>
        {balancedGroups && selectedCount >= 2 && (
          <p className="mt-2 text-[var(--ink-muted)]">
            Distribusi otomatis seimbang, maksimal {maxTeamsPerGroup} team per group. Group dan
            fixture Round Robin berdiri sendiri.
          </p>
        )}
        {!balancedGroups && groupCount === 1 && selectedCount >= 16 && (
          <p className="mt-2 text-amber-700">
            {selectedCount} team dalam 1 grup akan menghasilkan {expectedRoundRobinMatches}{" "}
            pertandingan Round Robin.
          </p>
        )}
        {!balancedGroups && selectedCount >= 8 && groupCount === 1 && (
          <p className="mt-2 text-[var(--ink-muted)]">
            Rekomendasi: {Math.max(2, Math.ceil(selectedCount / 4))} grup × sekitar 4 team. Ini
            hanya rekomendasi; admin tetap dapat memilih konfigurasi lain.
          </p>
        )}
      </div>

      {preset === "custom" && (
        <div className="mt-5 space-y-3 border-t border-[var(--line)] pt-5">
          {customTypes.map((type, index) => (
            <div
              key={`${type}-${index}`}
              className="flex flex-col gap-2 rounded-xl border border-[var(--line)] p-3 sm:flex-row sm:items-center"
            >
              <span className="text-sm font-semibold">{index + 1}.</span>
              <SoftSelect
                value={type}
                disabled={locked}
                onValueChange={(newValue) =>
                  setCustomTypes((current) =>
                    current.map((item, itemIndex) => (itemIndex === index ? newValue : item)),
                  )
                }
              >
                <SoftSelectItem value="round_robin">Round Robin</SoftSelectItem>
                <SoftSelectItem value="single_elimination">Single Elimination</SoftSelectItem>
                <SoftSelectItem value="double_elimination">Double Elimination</SoftSelectItem>
              </SoftSelect>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={index === 0 || locked}
                  onClick={() => setCustomTypes(move(customTypes, index, index - 1))}
                >
                  <ArrowUp />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={index === customTypes.length - 1 || locked}
                  onClick={() => setCustomTypes(move(customTypes, index, index + 1))}
                >
                  <ArrowDown />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={customTypes.length === 1 || locked}
                  onClick={() =>
                    setCustomTypes(customTypes.filter((_, itemIndex) => itemIndex !== index))
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
          ))}
          <Button
            variant="outline"
            disabled={customTypes.length >= 4 || locked}
            onClick={() => setCustomTypes([...customTypes, "single_elimination"])}
          >
            <Plus /> Tambah Stage
          </Button>
        </div>
      )}

      <div
        data-ui-role="format-actions"
        className="mt-5 flex flex-col gap-2 border-t border-[var(--line)] pt-5 sm:flex-row sm:items-center sm:justify-end"
      >
        {!formatDirty && (
          <p className="self-center text-sm text-[var(--ink-muted)]">Format tersimpan</p>
        )}
        <Button
          data-ui-role="format-preview-action"
          variant="outline"
          className="w-full sm:w-auto"
          onClick={onPreview}
          disabled={busy || !canPreview}
        >
          Preview Format
        </Button>
        <Button
          data-ui-role="format-save-action"
          className="w-full sm:w-auto"
          onClick={onSave}
          disabled={busy || locked || !formatDirty}
        >
          <Save /> Simpan Format
        </Button>
      </div>
    </section>
  );
}
