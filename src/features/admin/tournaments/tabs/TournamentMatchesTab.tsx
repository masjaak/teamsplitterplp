import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { extractErrorMessage } from "@/lib/errors";
import { epochToLocalInput, localInputToEpoch, formatEpochSchedule } from "@/lib/match-schedule";
import {
  correctTournamentMatchResult,
  setTournamentMatchSchedule,
  updateTournamentMatchResult,
} from "@/lib/tournaments";
import { formatKillDiff } from "@/lib/kill-diff";
import { formatTournamentLabel as label } from "../model/labels";
import type { Participant, Stage, TournamentData, TournamentMatch } from "../model/types";

function StandingsTable({ rows }: { rows: TournamentData["standings"] }) {
  if (rows.length === 0) return null;
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[620px] text-left text-sm">
        <thead>
          <tr>
            {[
              "Rank",
              "Participant",
              "Group",
              "P",
              "W",
              "L",
              "Points",
              "Game Diff",
              "Kill Diff",
            ].map((heading) => (
              <th key={heading} className="border-b border-[var(--line)] px-3 py-2 text-xs">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.group}-${row.participantId}`}>
              <td className="px-3 py-2">{row.rank}</td>
              <td className="px-3 py-2 font-semibold">{row.displayName}</td>
              <td className="px-3 py-2">{row.group ?? "—"}</td>
              <td className="px-3 py-2">{row.played}</td>
              <td className="px-3 py-2">{row.wins}</td>
              <td className="px-3 py-2">{row.losses}</td>
              <td className="px-3 py-2">{row.points}</td>
              <td className="px-3 py-2">{row.scoreDiff}</td>
              <td className="px-3 py-2">{formatKillDiff(row.killDiff ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TournamentMatchesTab({ data }: { data: TournamentData }) {
  const participants = new Map(
    data.participants.map((participant) => [participant._id, participant]),
  );
  return (
    <div className="space-y-5">
      {data.stages.map((stage) => {
        const matches = data.matches
          .filter((match) => match.stageId === stage._id)
          .sort((a, b) => a.round - b.round || a.matchNumber - b.matchNumber);
        const standings = data.standings.filter((row) => row.stageId === stage._id);
        const groupNames = [
          ...new Set(
            [...matches.map((match) => match.group), ...standings.map((row) => row.group)].filter(
              (group): group is string => Boolean(group),
            ),
          ),
        ].sort();
        const rrGroups: Array<string | undefined> =
          groupNames.length > 0 ? groupNames : [undefined];
        return (
          <section
            key={stage._id}
            className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs text-[var(--ink-muted)]">Stage {stage.order}</p>
                <h2 className="font-semibold">{stage.name}</h2>
              </div>
              <Badge variant="outline">{label(stage.status)}</Badge>
            </div>
            {stage.type !== "round_robin" && <StandingsTable rows={standings} />}
            {matches.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--ink-muted)]">
                Belum ada production match. Buka Format & Bracket untuk preview dan menerapkan.
              </p>
            ) : stage.type === "round_robin" ? (
              <div className="mt-4 space-y-4">
                {matches.length > 100 && (
                  <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                    {stage.participantIds?.length ?? data.participants.length} team akan
                    menghasilkan {matches.length} pertandingan pada Single Round Robin.
                  </p>
                )}
                {rrGroups.map((group) => {
                  const groupMatches = group
                    ? matches.filter((match) => match.group === group)
                    : matches.filter((match) => !match.group);
                  const groupStandings = group
                    ? standings.filter((row) => row.group === group)
                    : standings.filter((row) => !row.group);
                  const groupRounds = [...new Set(groupMatches.map((match) => match.round))];
                  return (
                    <section
                      key={group ?? "overall"}
                      className="rounded-xl bg-[var(--surface-frame)] p-3"
                    >
                      <h3 className="text-sm font-semibold">
                        {group ? `Group ${group}` : "Round Robin"}
                      </h3>
                      <StandingsTable rows={groupStandings} />
                      <div className="mt-4 space-y-3">
                        {groupRounds.map((round) => (
                          <section
                            key={round}
                            className="rounded-xl border border-[var(--line)] p-3"
                          >
                            <h4 className="text-sm font-semibold">Round {round}</h4>
                            <div className="mt-3 grid gap-3 lg:grid-cols-2">
                              {groupMatches
                                .filter((match) => match.round === round)
                                .map((match) => (
                                  <MatchCard
                                    key={match._id}
                                    match={match}
                                    participants={participants}
                                    stageType={stage.type}
                                    timezoneLabel={data.room.timezoneLabel}
                                    tournamentId={data.tournament._id}
                                  />
                                ))}
                            </div>
                          </section>
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {matches.map((match) => (
                  <MatchCard
                    key={match._id}
                    match={match}
                    participants={participants}
                    stageType={stage.type}
                    timezoneLabel={data.room.timezoneLabel}
                    tournamentId={data.tournament._id}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function MatchCard({
  match,
  participants,
  stageType,
  timezoneLabel,
  tournamentId,
}: {
  match: TournamentMatch;
  participants: Map<string, Participant>;
  stageType: Stage["type"];
  timezoneLabel?: string;
  tournamentId: string;
}) {
  const [scoreA, setScoreA] = useState(match.scoreA ?? 0);
  const [scoreB, setScoreB] = useState(match.scoreB ?? 0);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState("");
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);
  const [scheduleInput, setScheduleInput] = useState(
    epochToLocalInput(match.scheduledAt, timezoneLabel),
  );
  const isFinished = match.status === "finished";

  useEffect(() => {
    if (!editing) {
      setScoreA(match.scoreA ?? 0);
      setScoreB(match.scoreB ?? 0);
    }
  }, [editing, match.scoreA, match.scoreB]);

  async function saveSchedule() {
    if (busy) return;
    setBusy(true);
    try {
      const epoch = scheduleInput ? localInputToEpoch(scheduleInput, timezoneLabel) : null;
      if (epoch !== null && epoch < Date.now()) {
        if (!window.confirm("Waktu yang dipilih sudah lewat. Tetapkan jadwal ini?")) {
          setBusy(false);
          return;
        }
      }
      await setTournamentMatchSchedule({
        tournamentId,
        matchId: match._id,
        scheduledAt: epoch,
        expectedScheduleRevision: match.scheduleRevision ?? 0,
      });
      setShowScheduleEditor(false);
      toast.success("Jadwal match disimpan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menyimpan jadwal match."));
    } finally {
      setBusy(false);
    }
  }

  async function clearSchedule() {
    if (busy) return;
    if (!window.confirm("Hapus jadwal match ini?")) return;
    setBusy(true);
    try {
      await setTournamentMatchSchedule({
        tournamentId,
        matchId: match._id,
        scheduledAt: null,
        expectedScheduleRevision: match.scheduleRevision ?? 0,
      });
      setShowScheduleEditor(false);
      toast.success("Jadwal match dihapus.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menghapus jadwal match."));
    } finally {
      setBusy(false);
    }
  }

  function cancelEdit() {
    setScoreA(match.scoreA ?? 0);
    setScoreB(match.scoreB ?? 0);
    setReason("");
    setEditing(false);
  }

  async function saveInitialResult() {
    if (busy) return;
    setBusy(true);
    try {
      await updateTournamentMatchResult(
        match._id,
        scoreA,
        scoreB,
        undefined,
        match.resultRevision ?? 0,
      );
      toast.success("Hasil match disimpan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menyimpan hasil match."));
    } finally {
      setBusy(false);
    }
  }

  async function saveCorrection() {
    if (busy) return;
    if (!reason.trim()) {
      toast.error("Alasan koreksi wajib diisi.");
      return;
    }
    const oldWinner = match.winnerParticipantId;
    const newWinner = scoreA > scoreB ? match.participantAId : match.participantBId;
    const impact =
      stageType === "round_robin"
        ? newWinner !== oldWinner
          ? "Pemenang, klasemen, dan qualifier sementara akan dihitung ulang."
          : "Klasemen dan qualifier sementara akan dihitung ulang."
        : newWinner !== oldWinner
          ? "Pemenang dan pertandingan lanjutan akan berubah."
          : "";
    if (
      !window.confirm(
        `Ubah hasil pertandingan?\n\nHasil ${match.scoreA ?? 0}–${match.scoreB ?? 0} akan diubah menjadi ${scoreA}–${scoreB}.${impact ? `\n${impact}` : ""}`,
      )
    )
      return;
    setBusy(true);
    try {
      await correctTournamentMatchResult(match._id, scoreA, scoreB, {
        reason: reason.trim(),
        expectedResultRevision: match.resultRevision ?? 0,
      });
      setReason("");
      setEditing(false);
      toast.success("Hasil pertandingan diperbarui.");
    } catch (error) {
      cancelEdit();
      toast.error(extractErrorMessage(error, "Gagal memperbarui hasil pertandingan."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="rounded-xl border border-[var(--line)] p-4">
      <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
        <span>
          {match.group ? `Group ${match.group} · ` : ""}
          {match.bracketSection ? `${label(match.bracketSection)} · ` : ""}R{match.round} M
          {match.matchNumber}
        </span>
        <Badge variant="outline">{label(match.status)}</Badge>
      </div>
      {match.scheduledAt && !showScheduleEditor && (
        <div className="mt-2 flex items-center gap-2 text-xs">
          <span className="font-medium">
            {formatEpochSchedule(match.scheduledAt, timezoneLabel)}
          </span>
          {!isFinished && (
            <>
              <button
                type="button"
                className="text-[var(--accent)] hover:underline"
                onClick={() => {
                  setScheduleInput(epochToLocalInput(match.scheduledAt, timezoneLabel));
                  setShowScheduleEditor(true);
                }}
              >
                Ubah Jadwal
              </button>
              <span className="text-[var(--ink-muted)]">·</span>
              <button
                type="button"
                className="text-red-500 hover:underline"
                onClick={clearSchedule}
                disabled={busy}
              >
                Hapus Jadwal
              </button>
            </>
          )}
        </div>
      )}
      {!match.scheduledAt && !showScheduleEditor && !isFinished && (
        <button
          type="button"
          className="mt-2 text-xs text-[var(--accent)] hover:underline"
          onClick={() => {
            setScheduleInput(epochToLocalInput(match.scheduledAt, timezoneLabel));
            setShowScheduleEditor(true);
          }}
        >
          Atur Jadwal
        </button>
      )}
      {showScheduleEditor && (
        <div className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--surface-frame)] p-3 space-y-2">
          <Label className="text-xs">Jadwal Match ({timezoneLabel})</Label>
          <div className="flex items-center gap-2">
            <Input
              type="datetime-local"
              value={scheduleInput}
              onChange={(event) => setScheduleInput(event.target.value)}
              className="flex-1"
            />
            <Button size="sm" onClick={saveSchedule} disabled={busy}>
              {busy ? "Menyimpan…" : "Simpan"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setShowScheduleEditor(false);
                setScheduleInput(epochToLocalInput(match.scheduledAt, timezoneLabel));
              }}
              disabled={busy}
            >
              Batal
            </Button>
          </div>
        </div>
      )}
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_64px] items-center gap-2">
        <span className="truncate font-semibold">
          {participants.get(match.participantAId ?? "")?.displayName ?? "TBD / BYE"}
        </span>
        <Input
          type="number"
          min={0}
          value={scoreA}
          onChange={(event) => setScoreA(Number(event.target.value))}
          disabled={busy || (isFinished ? !editing : !match.scoreCapability.canEditScore)}
          aria-label="Score participant A"
        />
        <span className="truncate font-semibold">
          {participants.get(match.participantBId ?? "")?.displayName ?? "TBD / BYE"}
        </span>
        <Input
          type="number"
          min={0}
          value={scoreB}
          onChange={(event) => setScoreB(Number(event.target.value))}
          disabled={busy || (isFinished ? !editing : !match.scoreCapability.canEditScore)}
          aria-label="Score participant B"
        />
      </div>
      {!isFinished && !match.scoreCapability.canEditScore && (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          {match.scoreCapability.reason ?? "Mulai tournament terlebih dahulu untuk mengisi score."}
        </p>
      )}
      {isFinished && stageType === "round_robin" && (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          {match.killDiffA === undefined
            ? "Kill Diff belum diisi. Isi lewat Bracket Match → Koreksi hasil / Kill Diff."
            : `Kill Diff ${formatKillDiff(match.killDiffA)} / ${formatKillDiff(match.killDiffB)} · ubah lewat Bracket Match.`}
        </p>
      )}
      {isFinished && editing && (
        <Input
          className="mt-3"
          aria-label="Alasan koreksi"
          placeholder="Alasan koreksi (wajib)"
          value={reason}
          maxLength={240}
          onChange={(event) => setReason(event.target.value)}
          disabled={busy}
        />
      )}
      {isFinished && editing && (
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row">
          <Button
            size="sm"
            variant="outline"
            className="sm:flex-1"
            onClick={cancelEdit}
            disabled={busy}
          >
            Batal
          </Button>
          <Button
            size="sm"
            className="sm:flex-1"
            onClick={saveCorrection}
            disabled={busy || !match.scoreCapability.canCorrectScore}
          >
            {busy ? "Menyimpan Perubahan…" : "Simpan Perubahan"}
          </Button>
        </div>
      )}
      {isFinished && !editing && match.scoreCapability.canCorrectScore && (
        <Button
          size="sm"
          variant="outline"
          className="mt-4 w-full"
          onClick={() => setEditing(true)}
          disabled={busy}
        >
          Edit Hasil
        </Button>
      )}
      {!isFinished && match.scoreCapability.canEditScore && (
        <Button size="sm" className="mt-4 w-full" onClick={saveInitialResult} disabled={busy}>
          {busy ? "Menyimpan…" : "Simpan Hasil"}
        </Button>
      )}
    </article>
  );
}
