import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { extractErrorMessage } from "@/lib/errors";
import { ManualMatchSchedule } from "./ManualMatchSchedule";
import { MatchdaySchedule } from "./MatchdaySchedule";
import {
  applyTournamentSchedule,
  previewTournamentSchedule,
  type TournamentSchedulePreview,
} from "@/lib/tournaments";
import { formatEpochSchedule, isoToLocalInput } from "@/lib/match-schedule";
import type { SchedulePlanConfig } from "../../../../convex/tournament_schedule_planner";
import type { SchedulePanelData } from "./schedule-types";

function defaultConfig(data: SchedulePanelData): SchedulePlanConfig {
  const timezone =
    data.room?.timezoneLabel === "WITA" || data.room?.timezoneLabel === "WIT"
      ? data.room.timezoneLabel
      : "WIB";
  const eventLocal = isoToLocalInput(data.room?.matchAt, timezone);
  return {
    startDate:
      eventLocal.slice(0, 10) || new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
    timezone,
    dailyStart: "20:00",
    dailyEnd: "00:00",
    slotIntervalMinutes: 60,
    bo1Minutes: 60,
    bo3Minutes: 120,
    bo5Minutes: 180,
    parallelCapacity: 1,
    restBufferMinutes: 30,
  };
}

export function TournamentSchedulePanel({
  data,
  stageId,
}: {
  data: SchedulePanelData;
  stageId: string;
}) {
  const savedConfig = data.stages?.find((stage) => stage._id === stageId)?.schedulePlanningConfig;
  const persisted = useMemo(() => {
    try {
      const config = savedConfig
        ? (JSON.parse(savedConfig) as SchedulePlanConfig)
        : defaultConfig(data);
      // Replacement consent belongs to this preview, not the saved planning policy.
      delete config.replaceMatchIds;
      return { config, error: null };
    } catch {
      return {
        config: undefined,
        error: "Konfigurasi schedule stage rusak. Perbaiki konfigurasi sebelum menjadwalkan match.",
      };
    }
  }, [data.tournament._id, stageId, savedConfig, data.room?.timezoneLabel, data.room?.matchAt]);
  const [config, setConfig] = useState<SchedulePlanConfig | undefined>(persisted.config);
  const [preview, setPreview] = useState<TournamentSchedulePreview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matchSearch, setMatchSearch] = useState("");
  const [matchPage, setMatchPage] = useState(0);
  const [previewPage, setPreviewPage] = useState(0);
  useEffect(() => {
    setConfig(persisted.config);
    setPreview(null);
    setConfirmed(false);
    setError(null);
  }, [persisted]);
  const timezone = persisted.config?.timezone ?? data.room?.timezoneLabel ?? "WIB";
  const matches = (data.matches ?? []).filter((match) => match.stageId === stageId);
  const filteredMatches = matches.filter((match) =>
    `${match.matchKey} ${match.matchNumber}`
      .toLowerCase()
      .includes(matchSearch.trim().toLowerCase()),
  );
  const visibleMatches = filteredMatches.slice(matchPage * 30, (matchPage + 1) * 30);
  const editable = !["completed", "archived"].includes(data.tournament.status);
  const update = (patch: Partial<SchedulePlanConfig>) => {
    setConfig((current) => (current ? { ...current, ...patch } : current));
    setPreview(null);
    setConfirmed(false);
  };
  async function makePreview() {
    if (!config) return;
    setBusy(true);
    setError(null);
    setConfirmed(false);
    setPreviewPage(0);
    try {
      setPreview(
        await previewTournamentSchedule({
          tournamentId: data.tournament._id,
          stageId,
          expectedRevision: data.tournament.revision,
          config,
        }),
      );
    } catch (failure) {
      setError(extractErrorMessage(failure, "Preview jadwal gagal dimuat."));
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!preview || !confirmed || preview.conflicts.length) return;
    setBusy(true);
    setError(null);
    try {
      const applied = await applyTournamentSchedule({
        tournamentId: data.tournament._id,
        stageId,
        expectedRevision: preview.expectedRevision,
        config: preview.config,
        fingerprint: preview.fingerprint,
        confirm: true,
      });
      setPreview(null);
      setConfirmed(false);
      setConfig((current) => (current ? { ...current, replaceMatchIds: undefined } : current));
      toast.success("Jadwal stage disimpan.");
      if ((applied as { broadcastClearedCount?: number } | undefined)?.broadcastClearedCount)
        toast.warning(
          "Pilihan siaran pada match yang dipindah dihapus. Pilih ulang siaran per sesi.",
        );
    } catch (failure) {
      setError(extractErrorMessage(failure, "Jadwal berubah. Buat preview baru."));
    } finally {
      setBusy(false);
    }
  }
  if (!matches.length) return null;
  if (!config)
    return (
      <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
        {persisted.error}
      </p>
    );
  return (
    <section
      aria-label="Jadwal pertandingan"
      className="mt-5 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Jadwal pertandingan</h3>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Jadwalkan stage, lalu atur waktu tiap match jika diperlukan.
          </p>
        </div>
        <Badge variant="outline">{timezone}</Badge>
      </div>
      {editable && (
        <details className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
          <summary className="cursor-pointer text-sm font-semibold">Perencanaan otomatis</summary>
          <p className="mt-2 text-xs text-[var(--ink-muted)]">
            Jadwal yang sudah ada dipertahankan. Pilih match di bawah hanya jika waktunya memang
            akan diganti.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Tanggal mulai">
              <Input
                type="date"
                value={config.startDate}
                onChange={(event) => update({ startDate: event.target.value })}
              />
            </Field>
            <Field label="Zona waktu">
              <SoftSelect
                value={config.timezone}
                onValueChange={(timezone) =>
                  update({ timezone: timezone as SchedulePlanConfig["timezone"] })
                }
              >
                <SoftSelectItem value="WIB">WIB</SoftSelectItem>
                <SoftSelectItem value="WITA">WITA</SoftSelectItem>
                <SoftSelectItem value="WIT">WIT</SoftSelectItem>
              </SoftSelect>
            </Field>
            <Field label="Match paralel">
              <Input
                type="number"
                min={1}
                max={40}
                value={config.parallelCapacity}
                onChange={(event) => update({ parallelCapacity: Number(event.target.value) })}
              />
            </Field>
            <Field label="Mulai harian">
              <Input
                type="time"
                value={config.dailyStart}
                onChange={(event) => update({ dailyStart: event.target.value })}
              />
            </Field>
            <Field label="Selesai harian">
              <Input
                type="time"
                value={config.dailyEnd}
                onChange={(event) => update({ dailyEnd: event.target.value })}
              />
            </Field>
            <Field label="Interval slot (menit)">
              <Input
                type="number"
                min={1}
                value={config.slotIntervalMinutes}
                onChange={(event) => update({ slotIntervalMinutes: Number(event.target.value) })}
              />
            </Field>
            <Field label="Perkiraan BO1 (menit)">
              <Input
                type="number"
                min={1}
                value={config.bo1Minutes}
                onChange={(event) => update({ bo1Minutes: Number(event.target.value) })}
              />
            </Field>
            <Field label="Perkiraan BO3 (menit)">
              <Input
                type="number"
                min={1}
                value={config.bo3Minutes}
                onChange={(event) => update({ bo3Minutes: Number(event.target.value) })}
              />
            </Field>
            <Field label="Perkiraan BO5 (menit)">
              <Input
                type="number"
                min={1}
                value={config.bo5Minutes}
                onChange={(event) => update({ bo5Minutes: Number(event.target.value) })}
              />
            </Field>
            <Field label="Istirahat minimum (menit)">
              <Input
                type="number"
                min={0}
                value={config.restBufferMinutes}
                onChange={(event) => update({ restBufferMinutes: Number(event.target.value) })}
              />
            </Field>
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-xs">
            {["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"].map((day, index) => (
              <label key={day} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={(config.allowedWeekdays ?? [0, 1, 2, 3, 4, 5, 6]).includes(index)}
                  onChange={(event) => {
                    const days = config.allowedWeekdays ?? [0, 1, 2, 3, 4, 5, 6];
                    update({
                      allowedWeekdays: event.target.checked
                        ? [...days, index].sort()
                        : days.filter((value) => value !== index),
                    });
                  }}
                />
                {day}
              </label>
            ))}
          </div>
          <label className="mt-3 flex gap-2 text-xs">
            <input
              type="checkbox"
              checked={config.roundsOnSeparateDays ?? false}
              onChange={(event) => update({ roundsOnSeparateDays: event.target.checked })}
            />
            <span>Rencanakan round berikutnya pada hari berbeda</span>
          </label>
          <Button
            className="mt-4"
            variant="outline"
            onClick={() => void makePreview()}
            disabled={busy}
          >
            {busy ? "Memproses…" : "Preview jadwal"}
          </Button>
        </details>
      )}
      {preview && (
        <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
          <h4 className="text-sm font-semibold">Preview · {preview.changeCount} perubahan</h4>
          {preview.conflicts.map((conflict: string) => (
            <p role="alert" key={conflict} className="mt-2 text-xs text-[var(--danger)]">
              {conflict}
            </p>
          ))}
          {preview.warnings.map((warning: string) => (
            <p key={warning} className="mt-1 text-xs text-[var(--ink-muted)]">
              {warning}
            </p>
          ))}
          <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-[var(--line)]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr>
                  <th className="p-2">Match</th>
                  <th className="p-2">Waktu</th>
                  <th className="p-2">Sumber</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.slice(previewPage * 50, (previewPage + 1) * 50).map((row) => (
                  <tr key={row.matchId} className="border-t border-[var(--line)]">
                    <td className="p-2">
                      {row.matchKey}
                      {row.conditional ? " · Reset" : ""}
                    </td>
                    <td className="p-2">
                      {formatEpochSchedule(row.scheduledAt, preview.config.timezone) ||
                        "Tanpa jadwal"}
                    </td>
                    <td className="p-2">
                      {row.source === "preserved"
                        ? "Dipertahankan"
                        : row.source === "excluded"
                          ? "Dilewati"
                          : "Otomatis"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-xs">
            <span>
              Halaman {previewPage + 1} dari {Math.ceil(preview.rows.length / 50)}
            </span>
            <span className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={previewPage === 0}
                onClick={() => setPreviewPage((page) => page - 1)}
              >
                Sebelumnya
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={(previewPage + 1) * 50 >= preview.rows.length}
                onClick={() => setPreviewPage((page) => page + 1)}
              >
                Berikutnya
              </Button>
            </span>
          </div>
          <label className="mt-3 flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-0.5 accent-[var(--action)]"
            />
            <span>Saya sudah memeriksa preview dan menyetujui perubahan waktu yang tercantum.</span>
          </label>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setPreview(null)} disabled={busy}>
              Batal
            </Button>
            <Button
              onClick={() => void apply()}
              disabled={
                busy || !confirmed || preview.conflicts.length > 0 || preview.changeCount === 0
              }
            >
              Terapkan jadwal
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      <MatchdaySchedule
        tournamentId={data.tournament._id}
        matches={matches}
        participants={data.participants}
        timezone={timezone}
        editable={editable}
        onChanged={() => undefined}
      />
      <details className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
        <summary className="cursor-pointer text-sm font-semibold">
          Edit waktu per match · {matches.length}
        </summary>
        <Input
          className="mt-3"
          aria-label="Cari match untuk edit jadwal"
          placeholder="Cari nomor atau kode match"
          value={matchSearch}
          onChange={(event) => {
            setMatchSearch(event.target.value);
            setMatchPage(0);
          }}
        />
        <div className="mt-3 space-y-3">
          {visibleMatches.map((match) => (
            <ManualMatchSchedule
              key={match._id}
              match={match}
              tournamentId={data.tournament._id}
              timezone={timezone}
              editable={editable}
              selectedForReplacement={config.replaceMatchIds?.includes(match._id) ?? false}
              onReplacementChange={(selected) =>
                update({
                  replaceMatchIds: selected
                    ? [...(config.replaceMatchIds ?? []), match._id]
                    : (config.replaceMatchIds ?? []).filter((id) => id !== match._id),
                })
              }
              onSaved={() => {
                setPreview(null);
                setConfirmed(false);
              }}
            />
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          <span>
            {filteredMatches.length} match · halaman {matchPage + 1}
          </span>
          <span className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={matchPage === 0}
              onClick={() => setMatchPage((page) => page - 1)}
            >
              Sebelumnya
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={(matchPage + 1) * 30 >= filteredMatches.length}
              onClick={() => setMatchPage((page) => page + 1)}
            >
              Berikutnya
            </Button>
          </span>
        </div>
      </details>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-xs font-medium">
      <span>{label}</span>
      {children}
    </label>
  );
}
