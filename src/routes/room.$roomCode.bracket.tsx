import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { rowToRoom, type ConvexRoomRow, type Room } from "@/lib/rooms";
import {
  groupByRound,
  roundLabel,
  type BracketRow,
  type BracketMatchRow,
} from "@/lib/brackets";
import { computeBracketPublicDisplay } from "@/lib/bracket-public-display";

export const Route = createFileRoute("/room/$roomCode/bracket")({
  head: () => ({
    meta: [
      { title: "Bracket Mabar — Pak Login Pak" },
      { name: "description", content: "Bracket dan jadwal match mabar." },
    ],
  }),
  component: PublicBracket,
});

// Removed 30s polling — public bracket page now subscribes via
// Convex `useQuery` and updates the moment any admin mutation lands.

function PublicBracket() {
  const { roomCode } = Route.useParams();

  const queryArgs = roomCode ? { roomCode } : "skip";
  const roomRow = useQuery(
    anyApi.rooms.getRoomByCode,
    queryArgs as { roomCode: string },
  ) as ConvexRoomRow | null | undefined;
  const board = useQuery(
    anyApi.brackets.getBracketBoard,
    queryArgs as { roomCode: string },
  ) as
    | { bracket: BracketRow | null; matches: BracketMatchRow[] }
    | undefined;

  const room: Room | null = roomRow ? rowToRoom(roomRow) : null;
  const missing = roomRow === null;
  const loading = roomRow === undefined || board === undefined;
  const bracket = board?.bracket ?? null;
  const matches = board?.matches ?? [];

  const grouped = useMemo(() => groupByRound(matches), [matches]);
  const totalRounds =
    matches.length === 0 ? 0 : Math.max(...grouped.keys());
  const publicDisplay = useMemo(
    () => computeBracketPublicDisplay(bracket, matches),
    [bracket, matches],
  );
  const isDraftPublic = publicDisplay.kind === "draft";

  return (
    <main className="page-shell">
      <div className="page-frame mx-auto w-full max-w-2xl md:max-w-3xl lg:max-w-5xl xl:max-w-[1120px]">
        {loading ? (
          <div className="soft-card border-dashed p-6 text-center text-sm text-muted-foreground">
            Memuat bracket...
          </div>
        ) : missing || !room ? (
          <div className="soft-card p-5 text-sm">
            Room mabar tidak ditemukan.
          </div>
        ) : (
          <>
            <header className="mb-6">
              <p className="text-xs uppercase tracking-wide text-[var(--ink-muted)]">
                ROOM {room.roomCode.toUpperCase()}
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ink)]">
                {room.title}
              </h1>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Bracket mabar — papan jadwal &amp; hasil.
              </p>
            </header>

            {!bracket || matches.length === 0 ? (
              <div className="soft-card p-5 text-sm">
                Bracket belum dibuat admin.
              </div>
            ) : (
              <div className="space-y-4">
                {isDraftPublic && publicDisplay.kind === "draft" && (
                  <div className="soft-card border-dashed bg-[var(--surface-frame)] p-3 text-xs text-[var(--ink-secondary)]">
                    <div className="mb-0.5 inline-flex items-center rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                      Belum dimulai
                    </div>
                    <div className="mt-1">{publicDisplay.message}</div>
                  </div>
                )}
                {bracket.status === "Finished" && bracket.championTeamName && (
                  <div className="soft-card bg-secondary/40 p-4">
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
                      className="soft-card p-4"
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

            <p className="mt-6 text-center text-xs text-[var(--ink-muted)]">
              Pak Login Pak — komunitas mabar Mobile Legends.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
