import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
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
  const [dirty, setDirty] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmPast, setConfirmPast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualPreview, setManualPreview] = useState<
    (ManualSchedulePreview & { context: string }) | null
  >(null);
  useEffect(() => {
    if (!dirty) setLocal(epochToLocalInput(match.scheduledAt, timezone));
    setConfirmPast(false);
    setManualPreview(null);
  }, [match.scheduledAt, match.scheduleRevision, timezone, dirty]);
  const allowed = editable && ["scheduled", "conditional"].includes(match.status);
  useEffect(() => {
    if (!allowed) setOpen(false);
  }, [allowed]);
  const requested = localInputToEpoch(local, timezone);
  const context = JSON.stringify([
    tournamentId,
    match._id,
    match.scheduleRevision ?? 0,
    timezone,
    requested,
  ]);
  const latestContext = useRef(context);
  latestContext.current = context;
  const previewMatchesDraft =
    manualPreview?.context === context &&
    manualPreview.scheduledAt === requested &&
    manualPreview.scheduleRevision === (match.scheduleRevision ?? 0);
  const isPast = requested !== null && requested < Date.now();
  async function previewTime() {
    if (local && requested === null) {
      setError("Tanggal/waktu tidak valid.");
      return;
    }
    setBusy(true);
    setError(null);
    setManualPreview(null);
    try {
      const preview = await previewTournamentMatchSchedule({
        tournamentId,
        matchId: match._id,
        scheduledAt: requested,
        expectedScheduleRevision: match.scheduleRevision ?? 0,
      });
      if (latestContext.current === context) setManualPreview({ ...preview, context });
      else
        setError("Jadwal berubah. Draft dipertahankan; buat Preview waktu baru sebelum menyimpan.");
    } catch (failure) {
      setError(extractErrorMessage(failure, "Preview perubahan gagal."));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!manualPreview || !previewMatchesDraft || manualPreview.conflicts.length) return;
    if (local && requested === null) {
      setError("Tanggal/waktu tidak valid.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await setTournamentMatchSchedule({
        tournamentId,
        matchId: match._id,
        scheduledAt: manualPreview.scheduledAt,
        expectedScheduleRevision: manualPreview.scheduleRevision,
        confirmPast,
        reason: reason.trim() || undefined,
      });
      setDirty(false);
      onSaved();
      setOpen(false);
      toast.success(`Jadwal ${match.matchKey} disimpan.`);
      if ((saved as { broadcastCleared?: boolean } | undefined)?.broadcastCleared)
        toast.warning(
          `Pilihan siaran ${match.matchKey} dihapus karena sesi berubah. Pilih ulang siaran.`,
        );
    } catch (failure) {
      setManualPreview(null);
      setError(
        extractErrorMessage(
          failure,
          "Jadwal gagal disimpan. Buat preview baru untuk mencoba lagi.",
        ),
      );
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
          <label className="mt-2 flex items-start gap-2 text-xs text-[var(--ink-muted)]">
            <input
              type="checkbox"
              checked={selectedForReplacement}
              onChange={(event) => onReplacementChange(event.target.checked)}
            />
            <span>Izinkan planner mengganti jadwal match ini pada preview berikutnya</span>
          </label>
          <Sheet
            open={open}
            onOpenChange={(next) => {
              if (!busy) setOpen(next);
            }}
          >
            <SheetTrigger asChild>
              <Button
                className="mt-3 min-h-12 rounded-[14px]"
                variant="outline"
                aria-label={`Ubah jadwal ${match.matchKey}`}
              >
                Ubah jadwal
              </Button>
            </SheetTrigger>
            <SheetContent
              side="right"
              aria-busy={busy}
              className="flex w-full max-w-[100vw] flex-col gap-5 overflow-y-auto p-4 sm:p-6 border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] sm:max-w-[440px]"
            >
              <SheetHeader className="text-left">
                <SheetTitle className="text-[26px] font-bold leading-[1.45]">
                  Ubah jadwal
                </SheetTitle>
                <SheetDescription>
                  {match.matchKey} · BO{match.bestOf} · {timezone}
                </SheetDescription>
              </SheetHeader>
              <Button
                className="min-h-12 rounded-[14px]"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                Tutup editor
              </Button>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm">
                <p className="font-semibold">Jadwal saat ini</p>
                <p>{formatEpochSchedule(match.scheduledAt, timezone) || "Tanpa jadwal"}</p>
              </div>
              <label className="flex flex-col gap-2 text-sm">
                <span>Waktu pertandingan · {timezone}</span>
                <Input
                  aria-label={`Waktu ${match.matchKey}`}
                  type="datetime-local"
                  value={local}
                  onChange={(event) => {
                    setDirty(true);
                    setLocal(event.target.value);
                    setManualPreview(null);
                    setConfirmPast(false);
                  }}
                  disabled={busy}
                />
              </label>
              <label className="flex flex-col gap-2 text-sm">
                <span>Alasan perubahan (opsional)</span>
                <Input
                  aria-label={`Alasan ${match.matchKey}`}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  maxLength={200}
                  disabled={busy}
                />
              </label>
              <Button
                className="min-h-12 rounded-[14px]"
                variant="outline"
                onClick={() => void previewTime()}
                disabled={busy}
              >
                Preview waktu
              </Button>
              {manualPreview && (
                <div className="rounded-xl border border-[var(--line)] p-4 text-sm">
                  <p className="font-semibold">
                    Waktu baru:{" "}
                    {formatEpochSchedule(manualPreview.scheduledAt, timezone) || "Tanpa jadwal"}
                  </p>
                  {manualPreview.conflicts.map((conflict: string) => (
                    <p role="alert" key={conflict} className="mt-2 text-[var(--danger)]">
                      {conflict}
                    </p>
                  ))}
                  {manualPreview.warnings.map((warning: string) => (
                    <p key={warning} className="mt-2 text-[var(--ink-muted)]">
                      {warning}
                    </p>
                  ))}
                  <Button
                    className="mt-3 min-h-12 w-full rounded-[14px]"
                    onClick={() => void save()}
                    disabled={
                      busy ||
                      !previewMatchesDraft ||
                      manualPreview.conflicts.length > 0 ||
                      (isPast && !confirmPast)
                    }
                  >
                    {busy ? "Menyimpan…" : "Simpan waktu"}
                  </Button>
                </div>
              )}
              {isPast && (
                <label className="flex gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={confirmPast}
                    disabled={busy}
                    onChange={(event) => setConfirmPast(event.target.checked)}
                  />
                  <span>Konfirmasi waktu yang sudah lewat</span>
                </label>
              )}
              {error && (
                <p role="alert" className="text-sm text-[var(--danger)]">
                  {error}
                </p>
              )}
              <p className="text-sm text-[var(--ink-muted)]">
                Jadwal yang sudah terbit langsung diperbarui untuk member setelah disimpan.
              </p>
            </SheetContent>
          </Sheet>
        </>
      )}
    </div>
  );
}
