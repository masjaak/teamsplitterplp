import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { logAdminAction } from "@/lib/audit-log";
import { resetMatchResult, setMatchMvp, updateMatchResult, type BracketMatchRow } from "@/lib/brackets";
import { extractErrorMessage } from "@/lib/errors";
import { getMvpCandidates } from "@/lib/mvp-candidates";
import type { Player } from "@/lib/players";

export function BracketMatchCard({
  match,
  players,
  onChanged,
  onResultChanged,
  roomId,
  actorLabel,
}: {
  match: BracketMatchRow;
  players: Player[];
  onChanged: () => void;
  /** Fires after a match RESULT changes (Save / Reset). Used by the
   *  parent to re-run autoSchedule when scheduleMode === "auto" so
   *  downstream matches' times stay in sync as winners advance. */
  onResultChanged?: () => void;
  roomId: string;
  actorLabel: string;
}) {
  const [scoreA, setScoreA] = useState(match.teamAScore?.toString() ?? "");
  const [scoreB, setScoreB] = useState(match.teamBScore?.toString() ?? "");
  const [winner, setWinner] = useState(match.winnerTeamName ?? "");
  const [mvp, setMvp] = useState(match.mvpPlayerId ?? "");
  const [saving, setSaving] = useState(false);

  // Resync from props only when switching to a DIFFERENT match
  // (match._id change). Field-level deps (teamAScore, etc.) are
  // intentionally NOT in the dep list — they would wipe an
  // in-progress admin edit the moment another admin saved a
  // different match (reactive cross-tab updates).
  useEffect(() => {
    setScoreA(match.teamAScore?.toString() ?? "");
    setScoreB(match.teamBScore?.toString() ?? "");
    setWinner(match.winnerTeamName ?? "");
    setMvp(match.mvpPlayerId ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match._id]);

  // MVP candidates filtered to teamA + teamB members, excluding
  // Cadangan / Batal / No-show / Mark-Invalid players. Pure helper
  // (`getMvpCandidates`) covered by 8 specs.
  const mvpCandidates = useMemo(() => getMvpCandidates(match, players), [match, players]);

  if (match.status === "Bye") {
    return (
      <div className="rounded-lg border border-border bg-secondary/30 p-3 text-sm">
        <div className="text-xs uppercase tracking-wide text-muted-foreground">
          Match {match.matchNumber}
        </div>
        <div className="mt-1 font-medium">
          {match.byeTeamName} mendapat BYE dan otomatis lanjut.
        </div>
      </div>
    );
  }

  async function save() {
    if (!winner) {
      toast.error("Pilih pemenang dulu.");
      return;
    }
    const a = Number(scoreA);
    const b = Number(scoreB);
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      toast.error("Skor harus angka.");
      return;
    }
    setSaving(true);
    try {
      await updateMatchResult({
        matchId: match._id,
        teamAScore: a,
        teamBScore: b,
        winnerTeamName: winner,
      });
      void logAdminAction({
        roomId,
        action: "match.result",
        actorLabel,
        targetType: "match",
        targetId: match._id,
        targetLabel: `Match ${match.matchNumber}: ${match.teamAName} ${a} - ${b} ${match.teamBName} (W: ${winner})`,
      });
      toast.success("Hasil disimpan.");
      onChanged();
      onResultChanged?.();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal simpan."));
    } finally {
      setSaving(false);
    }
  }

  async function reset() {
    setSaving(true);
    try {
      await resetMatchResult(match._id);
      void logAdminAction({
        roomId,
        action: "match.reset",
        actorLabel,
        targetType: "match",
        targetId: match._id,
        targetLabel: `Match ${match.matchNumber}`,
      });
      toast.success("Hasil di-reset.");
      onChanged();
      onResultChanged?.();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal reset."));
    } finally {
      setSaving(false);
    }
  }

  const isFinished = match.status === "Finished";

  return (
    <div
      id={`editor-match-${match._id}`}
      className="rounded-lg border border-border bg-card p-3 scroll-mt-4"
    >
      <div className="text-xs uppercase tracking-wide text-muted-foreground">
        Match {match.matchNumber}
      </div>
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
        <span className="font-medium truncate">{match.teamAName}</span>
        <span className="text-xs text-muted-foreground">vs</span>
        <span className="font-medium truncate text-right">{match.teamBName}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <input
          type="number"
          min={0}
          inputMode="numeric"
          className="soft-input"
          placeholder="Skor A"
          value={scoreA}
          onChange={(e) => setScoreA(e.target.value)}
        />
        <input
          type="number"
          min={0}
          inputMode="numeric"
          className="soft-input"
          placeholder="Skor B"
          value={scoreB}
          onChange={(e) => setScoreB(e.target.value)}
        />
      </div>
      <div className="mt-2">
        <SoftSelect
          value={winner || undefined}
          onValueChange={(v) => setWinner(v)}
          placeholder="Pilih pemenang"
        >
          {match.teamAName && (
            <SoftSelectItem value={match.teamAName}>{match.teamAName}</SoftSelectItem>
          )}
          {match.teamBName && (
            <SoftSelectItem value={match.teamBName}>{match.teamBName}</SoftSelectItem>
          )}
        </SoftSelect>
      </div>
      {/* MVP (opsional) — saved immediately on change so admin can
       * pick / change / clear independently of the score Save flow.
       * Disabled when no candidates exist (no Cadangan-only or empty
       * teams). Native <select> here keeps the picker tight; the
       * winner above stays SoftSelect to match the existing style.
       */}
      <div className="mt-2">
        <label className="text-xs text-muted-foreground">MVP (opsional)</label>
        <SoftSelect
          size="md"
          className="mt-1 w-full"
          value={mvp || undefined}
          disabled={saving || mvpCandidates.length === 0}
          placeholder="Belum dipilih"
          onValueChange={async (v) => {
            // Sentinel '__clear__' ⇢ clear (Radix Select disallows
            // an item with value="").
            const next = v === "__clear__" ? "" : v;
            setMvp(next);
            setSaving(true);
            try {
              await setMatchMvp(match._id, next || null);
              const mvpPlayer = next ? players.find((p) => p.id === next) : null;
              void logAdminAction({
                roomId,
                action: next ? "match.mvp_set" : "match.mvp_clear",
                actorLabel,
                targetType: "match",
                targetId: match._id,
                targetLabel: next
                  ? `Match ${match.matchNumber} MVP: ${mvpPlayer?.nickname ?? next}`
                  : `Match ${match.matchNumber}`,
              });
              toast.success(next ? "MVP disimpan." : "MVP dihapus.");
              onChanged();
            } catch (err) {
              toast.error(extractErrorMessage(err, "Gagal simpan MVP."));
              // Roll back local state on failure.
              setMvp(match.mvpPlayerId ?? "");
            } finally {
              setSaving(false);
            }
          }}
        >
          <SoftSelectItem value="__clear__">Belum dipilih</SoftSelectItem>
          {mvpCandidates.map((p) => (
            <SoftSelectItem key={p.id} value={p.id}>
              {p.nickname || p.name} · {p.team_name}
            </SoftSelectItem>
          ))}
        </SoftSelect>
      </div>
      <div className="mt-2 flex justify-end gap-2">
        <button
          type="button"
          onClick={reset}
          disabled={saving || !isFinished}
          className="rounded-md border border-border bg-card px-2.5 py-1 text-xs hover:bg-secondary disabled:opacity-50"
        >
          Reset
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-50"
        >
          {saving ? "Menyimpan..." : "Save Result"}
        </button>
      </div>
    </div>
  );
}
