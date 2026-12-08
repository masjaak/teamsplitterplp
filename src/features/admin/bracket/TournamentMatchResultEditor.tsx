import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { KillDiffEditor } from "./KillDiffEditor";
import type { ResultEditorMatch } from "./useTournamentMatchResult";
import { useTournamentMatchResult } from "./useTournamentMatchResult";

export type TournamentMatchResultHistoryEntry = {
  id?: string;
  _id?: string;
  action: string;
  actorLabel: string;
  after?: string;
  createdAt: number;
  matchId?: string;
  matchKey?: string;
  reason?: string;
  scoreA?: number;
  scoreB?: number;
};

type Props = {
  match: ResultEditorMatch;
  names: { a: string; b: string };
  history?: TournamentMatchResultHistoryEntry[];
  timezoneLabel?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function readResult(entry: TournamentMatchResultHistoryEntry) {
  if (
    (entry.matchId || entry.matchKey) &&
    Number.isInteger(entry.scoreA) &&
    Number.isInteger(entry.scoreB)
  ) {
    return {
      matchId: entry.matchId,
      matchKey: entry.matchKey,
      scoreA: entry.scoreA!,
      scoreB: entry.scoreB!,
    };
  }
  if (!entry.after) return null;
  try {
    const after = JSON.parse(entry.after) as {
      matchKey?: unknown;
      scoreA?: unknown;
      scoreB?: unknown;
    };
    return typeof after.matchKey === "string" &&
      Number.isInteger(after.scoreA) &&
      Number.isInteger(after.scoreB)
      ? { matchKey: after.matchKey, scoreA: after.scoreA as number, scoreB: after.scoreB as number }
      : null;
  } catch {
    return null;
  }
}

function timezoneOf(label?: string) {
  if (label === "WITA") return "Asia/Makassar";
  if (label === "WIT") return "Asia/Jayapura";
  return "Asia/Jakarta";
}

function formatHistoryTime(value: number, timezoneLabel?: string) {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timezoneOf(timezoneLabel),
    }).format(value);
  } catch {
    return new Date(value).toLocaleString("id-ID");
  }
}

export function TournamentMatchResultEditor({
  match,
  names,
  history = [],
  timezoneLabel,
  open,
  onOpenChange,
}: Props) {
  const result = useTournamentMatchResult(match, () => onOpenChange(false));
  const recentResults = history
    .filter((entry) =>
      ["tournament.match.result", "tournament.match.correct"].includes(entry.action),
    )
    .flatMap((entry) => {
      const values = readResult(entry);
      return values?.matchId === match._id || values?.matchKey === match.matchKey
        ? [{ entry, ...values }]
        : [];
    })
    .slice(0, 5);
  const a = Number(result.scoreA);
  const b = Number(result.scoreB);
  const winnerChanged =
    result.validation.valid &&
    (result.validation.scoreA > result.validation.scoreB
      ? match.participantAId
      : match.participantBId) !== match.winnerParticipantId;
  const startsEarly = typeof match.scheduledAt === "number" && match.scheduledAt > Date.now();

  if (result.isResetUnavailable) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle>
              {match.status === "not_required"
                ? "Grand Final Reset tidak diperlukan"
                : "Grand Final Reset"}
            </DialogTitle>
            <DialogDescription>
              {match.status === "not_required"
                ? "Tournament selesai tanpa pertandingan reset."
                : "Hasil pertandingan baru dapat dicatat setelah reset diaktifkan."}
            </DialogDescription>
          </DialogHeader>
          <p
            role="status"
            className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-secondary)]"
          >
            {match.status === "not_required"
              ? "Grand Final Reset tidak diperlukan."
              : "Grand Final Reset belum aktif."}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle>{result.isCorrection ? "Koreksi Hasil" : "Hasil Pertandingan"}</DialogTitle>
          <DialogDescription>
            R{match.round} · Match {match.matchNumber} · BO{match.bestOf}
            {timezoneLabel ? ` · ${timezoneLabel}` : ""}
          </DialogDescription>
        </DialogHeader>

        {result.isCorrection && (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              Hasil tersimpan saat ini
            </p>
            <p className="mt-1 font-semibold text-[var(--ink)]">
              Hasil saat ini: {names.a} {match.scoreA ?? "—"}–{match.scoreB ?? "—"} {names.b}
            </p>
          </div>
        )}

        {!result.confirming ? (
          <div className="space-y-4">
            {result.canSubmit ? (
              <div className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-x-3 gap-y-2">
                <label
                  htmlFor="result-score-a"
                  className="truncate text-sm font-semibold text-[var(--ink)]"
                >
                  {names.a}
                </label>
                <Input
                  id="result-score-a"
                  aria-label={`Skor ${names.a}`}
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  value={result.scoreA}
                  onChange={(event) => result.setScoreA(event.target.value)}
                  disabled={result.busy}
                />
                <label
                  htmlFor="result-score-b"
                  className="truncate text-sm font-semibold text-[var(--ink)]"
                >
                  {names.b}
                </label>
                <Input
                  id="result-score-b"
                  aria-label={`Skor ${names.b}`}
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  value={result.scoreB}
                  onChange={(event) => result.setScoreB(event.target.value)}
                  disabled={result.busy}
                />
              </div>
            ) : (
              <p
                role="status"
                className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-sm text-[var(--ink-secondary)]"
              >
                {match.scoreCapability?.reason ?? "Hasil pertandingan belum dapat diubah."}
              </p>
            )}

            {result.isCorrection && result.canSubmit && (
              <div className="space-y-1.5">
                <label
                  htmlFor="result-correction-reason"
                  className="text-sm font-medium text-[var(--ink)]"
                >
                  Alasan koreksi
                </label>
                <Input
                  id="result-correction-reason"
                  aria-label="Alasan koreksi"
                  value={result.reason}
                  onChange={(event) => result.setReason(event.target.value)}
                  placeholder="Contoh: scorecard wasit telah diverifikasi"
                  maxLength={240}
                  disabled={result.busy}
                />
              </div>
            )}

            {result.error && (
              <p role="alert" className="text-sm text-[var(--danger)]">
                {result.error}
              </p>
            )}

            {result.canSubmit && (
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={result.busy}
                >
                  Batal
                </Button>
                <Button onClick={result.review} disabled={result.busy}>
                  {result.busy
                    ? "Memeriksa…"
                    : result.isCorrection
                      ? "Tinjau koreksi"
                      : "Tinjau hasil"}
                </Button>
              </DialogFooter>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div
              role="status"
              className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm"
            >
              <p className="font-semibold text-[var(--ink)]">
                Konfirmasi hasil {names.a} {a}–{b} {names.b}?
              </p>
              {startsEarly && !result.isCorrection && (
                <p className="mt-2 text-[var(--warning)]">
                  Jadwal masih di masa depan. Konfirmasi ini akan mencatat hasil lebih awal.
                </p>
              )}
              {result.isCorrection && winnerChanged && !result.impact && (
                <p className="mt-2 text-[var(--warning)]">
                  Pemenang berubah. Slot lanjutan akan diperbarui jika belum memiliki hasil.
                </p>
              )}
              {result.impact?.resetImpact === "activate" && (
                <div className="mt-2 space-y-1 text-[var(--warning)]">
                  <p>Grand Final Reset akan diaktifkan.</p>
                  <p>Grand Final 1 tetap tersimpan dan jadwal reset tetap dipertahankan.</p>
                </div>
              )}
              {result.impact?.resetImpact === "not_required" && (
                <p className="mt-2 text-[var(--ink-secondary)]">
                  Grand Final Reset akan ditandai tidak diperlukan.
                </p>
              )}
              {result.impact?.scheduledAt && (
                <p className="mt-2 text-[var(--ink-muted)]">
                  Jadwal reset: {formatHistoryTime(result.impact.scheduledAt, timezoneLabel)}{" "}
                  {result.impact.scheduleSource === "manual" ? "· Manual" : ""}
                </p>
              )}
              {result.impact?.warning && (
                <p className="mt-2 text-xs text-[var(--ink-muted)]">{result.impact.warning}</p>
              )}
            </div>
            {result.error && (
              <p role="alert" className="text-sm text-[var(--danger)]">
                {result.error}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={result.returnToEdit} disabled={result.busy}>
                Kembali
              </Button>
              <Button onClick={result.confirm} disabled={result.busy}>
                {result.busy
                  ? "Menyimpan…"
                  : result.isCorrection
                    ? "Konfirmasi koreksi"
                    : "Konfirmasi hasil"}
              </Button>
            </DialogFooter>
          </div>
        )}

        {match.status === "finished" &&
          match.bracketSection === "round_robin" &&
          !result.confirming && <KillDiffEditor match={match} names={names} />}

        <section aria-label="Riwayat hasil terakhir" className="border-t border-[var(--line)] pt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            Riwayat hasil terakhir
          </h3>
          {recentResults.length > 0 ? (
            <ol className="mt-2 max-h-36 space-y-2 overflow-y-auto text-xs">
              {recentResults.map(
                ({ entry, scoreA: historyScoreA, scoreB: historyScoreB }, index) => (
                  <li
                    key={entry.id ?? entry._id ?? `${entry.createdAt}-${index}`}
                    className="flex items-start justify-between gap-3 rounded-lg bg-[var(--surface-frame)] px-3 py-2"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold text-[var(--ink)]">
                        {historyScoreA}–{historyScoreB} · {entry.actorLabel}
                      </span>
                      <span className="block text-[var(--ink-muted)]">
                        {entry.action === "tournament.match.correct"
                          ? "Koreksi hasil"
                          : "Hasil pertandingan"}
                      </span>
                      {entry.reason && (
                        <span className="block text-[var(--ink-muted)]">
                          Alasan: {entry.reason}
                        </span>
                      )}
                    </span>
                    <time
                      className="shrink-0 text-[var(--ink-muted)]"
                      dateTime={new Date(entry.createdAt).toISOString()}
                    >
                      {formatHistoryTime(entry.createdAt, timezoneLabel)}
                    </time>
                  </li>
                ),
              )}
            </ol>
          ) : (
            <p className="mt-2 text-xs text-[var(--ink-muted)]">
              Belum ada riwayat hasil yang tersedia.
            </p>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
