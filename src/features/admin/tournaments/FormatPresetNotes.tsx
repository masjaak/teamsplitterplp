import { Button } from "@/components/ui/button";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { Field } from "./TournamentWizardFields";

function BestOfField(props: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <Field label={props.label}>
      <SoftSelect value={props.value} onValueChange={props.onChange}>
        <SoftSelectItem value="1">BO1</SoftSelectItem>
        <SoftSelectItem value="3">BO3</SoftSelectItem>
        <SoftSelectItem value="5">BO5</SoftSelectItem>
      </SoftSelect>
    </Field>
  );
}

export function SquadClashPresetCard(props: {
  onApply: () => void;
  squadMode: boolean;
  onSquadMode: (value: boolean) => void;
  maxSubstitutes: number;
  onMaxSubstitutes: (value: number) => void;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-[var(--line)] p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>
          <span className="font-semibold">Squad Clash</span>
          <span className="block text-xs text-[var(--ink-muted)]">
            8 squad · 2 group · Top 2 lolos · Group BO1 · Semifinal BO3 · Final BO5
          </span>
        </span>
        <Button type="button" variant="outline" size="sm" onClick={props.onApply}>
          Pakai preset
        </Button>
      </div>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={props.squadMode}
          onChange={(event) => props.onSquadMode(event.target.checked)}
        />
        <span>
          <span className="font-semibold">Pendaftaran per squad (5v5)</span>
          <span className="block text-xs text-[var(--ink-muted)]">
            Kapten mendaftarkan nama, logo, 5 pemain + maks 2 cadangan. Admin approve sampai
            kapasitas.
          </span>
        </span>
      </label>
      {props.squadMode && (
        <label className="flex items-center gap-2">
          <span>Maks pemain cadangan</span>
          <input
            type="number"
            min={0}
            max={5}
            value={props.maxSubstitutes}
            onChange={(event) => props.onMaxSubstitutes(Number(event.target.value))}
            className="w-16 rounded-lg border border-[var(--line)] px-2 py-1"
          />
        </label>
      )}
    </div>
  );
}

export function GroupPlayoffNote() {
  return (
    <div className="rounded-xl border border-[var(--action)]/25 bg-[var(--surface-frame)] p-3 text-sm">
      <p className="font-semibold">Group A dan B, Top 2 tiap group lolos</p>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Round Robin di dalam group. Semifinal silang: A1 vs B2 dan B1 vs A2. Seri poin diselesaikan
        head-to-head; jika masih seri, admin memilih qualifier.
      </p>
    </div>
  );
}

export function BestOfFields(props: {
  hasPlayoffStage: boolean;
  values: [string, string, string];
  setters: [(value: string) => void, (value: string) => void, (value: string) => void];
}) {
  const [bestOf, playoffBestOf, finalBestOf] = props.values;
  const [setBestOf, setPlayoffBestOf, setFinalBestOf] = props.setters;
  return (
    <>
      <BestOfField
        label={props.hasPlayoffStage ? "Best of group stage" : "Best of match"}
        value={bestOf}
        onChange={setBestOf}
      />
      {props.hasPlayoffStage && (
        <BestOfField label="Best of playoff" value={playoffBestOf} onChange={setPlayoffBestOf} />
      )}
      <BestOfField label="Best of final" value={finalBestOf} onChange={setFinalBestOf} />
    </>
  );
}
