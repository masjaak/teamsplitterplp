import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extractErrorMessage } from "@/lib/errors";
import {
  previewTournamentMatchSchedule,
  setTournamentMatchSchedule,
  type ManualSchedulePreview,
} from "@/lib/tournaments";
import type { ScheduleMatchView } from "./schedule-types";
import { epochToLocalInput, formatEpochSchedule, localInputToEpoch } from "@/lib/match-schedule";

export function ManualMatchSchedule({
  match,
  tournamentId,
  timezone,
  editable,
  selectedForReplacement,
  onReplacementChange,
  onSaved,
}: {
  match: ScheduleMatchView;
  tournamentId: string;
  timezone: string;
  editable: boolean;
  selectedForReplacement: boolean;
  onReplacementChange: (selected: boolean) => void;
  onSaved: () => void;
}) {
  const [local, setLocal] = useState(() => epochToLocalInput(match.scheduledAt, timezone));
  const [reason, setReason] = useState("");
  const [confirmPast, setConfirmPast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setLocal(epochToLocalInput(match.scheduledAt, timezone));
    setConfirmPast(false);
  }, [match.scheduledAt, match.scheduleRevision, timezone]);
  const [manualPreview, setManualPreview] = useState<ManualSchedulePreview | null>(null);
  useEffect(() => {
    setManualPreview(null);
  }, [local, match.scheduleRevision]);
  const allowed = editable && ["scheduled", "conditional"].includes(match.status);
  const requested = localInputToEpoch(local, timezone);
  const isPast = requested !== null && requested < Date.now();
  async function previewTime() {
    if (local && requested === null) {
      setError("Tanggal/waktu tidak valid.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setManualPreview(
        await previewTournamentMatchSchedule({
          tournamentId,
          matchId: match._id,
          scheduledAt: requested,
          expectedScheduleRevision: match.scheduleRevision ?? 0,
        }),
      );
    } catch (failure) {
      setError(extractErrorMessage(failure, "Preview perubahan gagal."));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!manualPreview || manualPreview.conflicts.length) return;
    if (local && requested === null) {
      setError("Tanggal/waktu tidak valid.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setTournamentMatchSchedule({
        tournamentId,
        matchId: match._id,
        scheduledAt: manualPreview.scheduledAt,
        expectedScheduleRevision: manualPreview.scheduleRevision,
        confirmPast,
        reason: reason.trim() || undefined,
      });
      onSaved();
      toast.success(`Jadwal ${match.matchKey} disimpan.`);
    } catch (failure) {
      setError(extractErrorMessage(failure, "Jadwal gagal disimpan."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">
          {match.matchKey} · BO{match.bestOf}
        </p>
        <Badge variant="outline">
          {match.scheduleSource === "manual"
            ? "Manual"
            : match.scheduleSource === "auto"
              ? "Otomatis"
              : match.scheduledAt
                ? "Jadwal lama"
                : "Belum dijadwalkan"}
        </Badge>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        {formatEpochSchedule(match.scheduledAt, timezone) || "Tanpa jadwal"}
        {match.status === "conditional" ? " · Reset menunggu hasil GF1" : ""}
      </p>
      {allowed && (
        <>
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <Input
              aria-label={`Waktu ${match.matchKey}`}
              type="datetime-local"
              value={local}
              onChange={(event) => setLocal(event.target.value)}
            />
            <Input
              aria-label={`Alasan ${match.matchKey}`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={200}
              placeholder="Alasan perubahan (opsional)"
            />
            <Button variant="outline" onClick={() => void previewTime()} disabled={busy}>
              Preview waktu
            </Button>
          </div>
          {manualPreview && (
            <div className="mt-3 rounded-lg border border-[var(--line)] p-3 text-xs">
              <p className="font-semibold">
                Waktu baru:{" "}
                {formatEpochSchedule(manualPreview.scheduledAt, timezone) || "Tanpa jadwal"}
              </p>
              {manualPreview.conflicts.map((conflict: string) => (
                <p role="alert" key={conflict} className="mt-1 text-[var(--danger)]">
                  {conflict}
                </p>
              ))}
              {manualPreview.warnings.map((warning: string) => (
                <p key={warning} className="mt-1 text-[var(--ink-muted)]">
                  {warning}
                </p>
              ))}
              <Button
                className="mt-2"
                size="sm"
                onClick={() => void save()}
                disabled={busy || manualPreview.conflicts.length > 0 || (isPast && !confirmPast)}
              >
                {busy ? "Menyimpan…" : "Simpan waktu"}
              </Button>
            </div>
          )}
          {isPast && (
            <label className="mt-2 flex gap-2 text-xs">
              <input
                type="checkbox"
                checked={confirmPast}
                onChange={(event) => setConfirmPast(event.target.checked)}
              />
              <span>Konfirmasi waktu yang sudah lewat</span>
            </label>
          )}
          <label className="mt-2 flex items-start gap-2 text-xs text-[var(--ink-muted)]">
            <input
              type="checkbox"
              checked={selectedForReplacement}
              onChange={(event) => onReplacementChange(event.target.checked)}
            />
            <span>Izinkan planner mengganti jadwal match ini pada preview berikutnya</span>
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-[var(--danger)]">
          {error}
        </p>
      )}
    </div>
  );
}
