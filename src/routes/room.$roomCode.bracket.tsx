import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { getRoomByCode, type Room } from "@/lib/rooms";
import {
  getBracketBoard,
  groupByRound,
  roundLabel,
  type BracketRow,
  type BracketMatchRow,
} from "@/lib/brackets";

export const Route = createFileRoute("/room/$roomCode/bracket")({
  head: () => ({
    meta: [
      { title: "Bracket Mabar — Pak Login Pak" },
      { name: "description", content: "Bracket dan jadwal match mabar." },
    ],
  }),
  component: PublicBracket,
});

const REFRESH_INTERVAL_MS = 30_000;

function PublicBracket() {
  const { roomCode } = Route.useParams();
  const [room, setRoom] = useState<Room | null>(null);
  const [bracket, setBracket] = useState<BracketRow | null>(null);
  const [matches, setMatches] = useState<BracketMatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  async function reload() {
    try {
      const [r, board] = await Promise.all([
        getRoomByCode(roomCode),
        getBracketBoard(roomCode),
      ]);
      if (!r) {
        setMissing(true);
        return;
      }
      setMissing(false);
      setRoom(r);
      setBracket(board.bracket);
      setMatches(board.matches);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    reload();
    const t = setInterval(reload, REFRESH_INTERVAL_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode]);

  const grouped = useMemo(() => groupByRound(matches), [matches]);
  const totalRounds =
    matches.length === 0 ? 0 : Math.max(...grouped.keys());

  return (
    <main className="min-h-screen px-4 py-10">
      <div className="mx-auto w-full max-w-2xl">
        {loading ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Memuat bracket...
          </div>
        ) : missing || !room ? (
          <div className="rounded-xl border border-border bg-card p-5 text-sm">
            Room mabar tidak ditemukan.
          </div>
        ) : (
          <>
            <header className="mb-6">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                ROOM {room.roomCode.toUpperCase()}
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">
                {room.title}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Bracket mabar — papan jadwal &amp; hasil.
              </p>
            </header>

            {!bracket || matches.length === 0 ? (
              <div className="rounded-xl border border-border bg-card p-5 text-sm">
                Bracket belum dibuat admin.
              </div>
            ) : (
              <div className="space-y-4">
                {bracket.status === "Finished" && bracket.championTeamName && (
                  <div className="rounded-xl border border-border bg-secondary/40 p-4">
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Juara
                    </div>
                    <div className="mt-1 text-lg font-semibold">
                      {bracket.championTeamName}
                    </div>
                  </div>
                )}

                {[...grouped.keys()]
                  .sort((a, b) => a - b)
                  .map((round) => (
                    <div
                      key={round}
                      className="rounded-xl border border-border bg-card p-4"
                    >
                      <h2 className="mb-3 text-base font-semibold">
                        {roundLabel(round, totalRounds)}
                      </h2>
                      <ul className="space-y-2 text-sm">
                        {(grouped.get(round) ?? []).map((m) => (
                          <li
                            key={m._id}
                            className="flex flex-col gap-1 rounded-md border border-border p-2"
                          >
                            {m.status === "Bye" ? (
                              <div>
                                <span className="text-xs text-muted-foreground">
                                  Match {m.matchNumber}:
                                </span>{" "}
                                <span className="font-medium">
                                  {m.byeTeamName}
                                </span>{" "}
                                <span className="text-xs text-muted-foreground">
                                  mendapat BYE
                                </span>
                              </div>
                            ) : m.status === "Finished" && m.winnerTeamName ? (
                              <>
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="truncate">
                                    {m.teamAName}
                                  </span>
                                  <span className="text-xs text-muted-foreground">
                                    {m.teamAScore ?? 0} - {m.teamBScore ?? 0}
                                  </span>
                                  <span className="truncate text-right">
                                    {m.teamBName}
                                  </span>
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  Pemenang:{" "}
                                  <span className="text-foreground font-medium">
                                    {m.winnerTeamName}
                                  </span>
                                </div>
                              </>
                            ) : (
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="truncate">
                                  {m.teamAName ?? "—"}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  vs
                                </span>
                                <span className="truncate text-right">
                                  {m.teamBName ?? "—"}
                                </span>
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </div>
            )}

            <p className="mt-6 text-center text-xs text-muted-foreground">
              Pak Login Pak — komunitas mabar Mobile Legends.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
