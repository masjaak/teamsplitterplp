import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { extractErrorMessage } from "@/lib/errors";
import { setTournamentMatchBroadcast } from "@/lib/tournaments";
import { epochToLocalInput, formatEpochSchedule } from "@/lib/match-schedule";
import type { ScheduleMatchView } from "./schedule-types";

type Session = { at: number; matches: ScheduleMatchView[] };

/** Chronological projection of the canonical matches: matchday → session (same start time). */
function groupByMatchday(matches: ScheduleMatchView[], timezone: string) {
  const sessions = new Map<number, Session>();
  for (const match of matches) {
    if (match.scheduledAt === undefined) continue;
    const session = sessions.get(match.scheduledAt) ?? { at: match.scheduledAt, matches: [] };
    session.matches.push(match);
    sessions.set(match.scheduledAt, session);
  }
  const days = new Map<string, Session[]>();
  for (const session of [...sessions.values()].sort((a, b) => a.at - b.at)) {
    session.matches.sort((a, b) => (a.matchNumber ?? 0) - (b.matchNumber ?? 0));
    const day = epochToLocalInput(session.at, timezone).slice(0, 10);
    days.set(day, [...(days.get(day) ?? []), session]);
  }
  return [...days.values()];
}

export function MatchdaySchedule({
  tournamentId,
  matches,
  participants = [],
  timezone,
  editable,
  onChanged,
}: {
  tournamentId: string;
  matches: ScheduleMatchView[];
  participants?: Array<{ _id: string; displayName: string }>;
  timezone: string;
  editable: boolean;
  onChanged: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  // Optimistic overlay until the reactive query delivers the saved flag.
  const [override, setOverride] = useState<Record<string, boolean>>({});
  const saved = matches
    .map((match) => `${match._id}:${match.isBroadcast ?? ""}:${match.scheduledAt}`)
    .join();
  useEffect(() => setOverride({}), [saved]); // server state wins as soon as it arrives
  const name = (id?: string) => participants.find((p) => p._id === id)?.displayName ?? "TBD";
  const live = (match: ScheduleMatchView) => override[match._id] ?? match.isBroadcast ?? false;
  const matchdays = groupByMatchday(matches, timezone);
  if (!matchdays.length) return null;

  async function toggle(match: ScheduleMatchView, session: Session) {
    const next = !live(match);
    setBusyId(match._id);
    try {
      await setTournamentMatchBroadcast({ tournamentId, matchId: match._id, isBroadcast: next });
      setOverride((current) => ({
        ...current,
        ...Object.fromEntries(session.matches.map((other) => [other._id, false])),
        [match._id]: next,
      }));
      onChanged();
    } catch (failure) {
      toast.error(extractErrorMessage(failure, "Pilihan siaran gagal disimpan."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mt-4 space-y-4" aria-label="Jadwal per matchday">
      {matchdays.map((sessions, dayIndex) => (
        <section key={sessions[0].at} className="rounded-xl border border-[var(--line)] p-3">
          <h4 className="text-sm font-bold tracking-wide">
            MATCHDAY {String(dayIndex + 1).padStart(2, "0")}
          </h4>
          <p className="text-xs text-[var(--ink-muted)]">
            {formatEpochSchedule(sessions[0].at, timezone).split(" · ")[0]}
          </p>
          {sessions.map((session, sessionIndex) => {
            const hasLive = session.matches.some(live);
            return (
              <div
                key={session.at}
                role="group"
                aria-label={`Sesi ${sessionIndex + 1}`}
                className="mt-3 rounded-lg bg-[var(--surface-frame)] p-3"
              >
                <p className="text-sm font-semibold">
                  Sesi {sessionIndex + 1} —{" "}
                  {formatEpochSchedule(session.at, timezone).split(" · ")[1]}
                </p>
                <ul className="mt-2 space-y-2">
                  {session.matches.map((match) => (
                    <li key={match._id} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold">{match.matchKey}</span>
                      {match.group && <Badge variant="outline">Grup {match.group}</Badge>}
                      <span className="min-w-0 flex-1">
                        {name(match.participantAId)} vs {name(match.participantBId)}
                      </span>
                      <Badge variant={live(match) ? "default" : "outline"}>
                        {live(match) ? "Live" : hasLive ? "Off-stream" : "Siaran belum ditentukan"}
                      </Badge>
                      {editable && ["scheduled", "conditional"].includes(match.status) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-11"
                          disabled={busyId !== null}
                          aria-label={`${live(match) ? "Hapus siaran" : "Jadikan siaran"} ${match.matchKey}`}
                          onClick={() => void toggle(match, session)}
                        >
                          {live(match) ? "Hapus siaran" : "Jadikan siaran"}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
