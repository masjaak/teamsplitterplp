import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Crown, Trophy } from "lucide-react";
import { rowToRoom, type ConvexRoomRow, type Room } from "@/lib/rooms";
import type { BracketRow } from "@/lib/brackets";
import { getTournamentFormat, tournamentFormatShortLabel } from "@/lib/tournament-format";

export const Route = createFileRoute("/t")({
  head: () => ({
    meta: [
      { title: "Tournaments — Pak Login Pak" },
      { name: "description", content: "Daftar turnamen mabar komunitas Pak Login Pak." },
    ],
  }),
  component: TournamentPortal,
});

const STATUS_TONE: Record<string, string> = {
  Open: "bg-emerald-500/15 text-emerald-700",
  Closed: "bg-amber-500/15 text-amber-700",
  Finished: "bg-violet-500/15 text-violet-700",
  Archived: "bg-black/[0.06] text-[var(--ink-muted)]",
};

function TournamentPortal() {
  const roomRows = useQuery(anyApi.rooms.listRooms, {}) as ConvexRoomRow[] | null | undefined;
  const bracketRows = useQuery(anyApi.brackets.listBrackets, {}) as BracketRow[] | null | undefined;

  const rooms: Room[] = useMemo(() => (roomRows ? roomRows.map(rowToRoom) : []), [roomRows]);
  const bracketByRoom = useMemo(() => {
    const m = new Map<string, BracketRow>();
    for (const b of bracketRows ?? []) m.set(b.roomCode, b);
    return m;
  }, [bracketRows]);

  // Sort: live (Open) first, then Closed/Finished by recency, Archived last.
  const sorted = useMemo(() => {
    const band = (s: string) =>
      s === "Open" ? 0 : s === "Closed" ? 1 : s === "Finished" ? 2 : 3;
    return [...rooms].sort(
      (a, b) => band(a.status) - band(b.status) || b.createdAt - a.createdAt,
    );
  }, [rooms]);

  const loading = roomRows === undefined;

  return (
    <main className="page-shell">
      <div className="page-frame mx-auto max-w-3xl">
        <header>
          <p className="eyebrow">Pak Login Pak</p>
          <h1 className="hero-display-md mt-2">Tournaments</h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-[var(--ink-secondary)]">
            Semua turnamen mabar komunitas. Klik untuk lihat bracket, roster, dan hasil.
          </p>
        </header>

        {loading ? (
          <div className="mt-8 text-sm text-[var(--ink-muted)]">Memuat turnamen...</div>
        ) : sorted.length === 0 ? (
          <div className="soft-card-empty mt-8 text-sm">Belum ada turnamen.</div>
        ) : (
          <div className="mt-8 space-y-3">
            {sorted.map((room) => {
              const bracket = bracketByRoom.get(room.roomCode);
              const tone = STATUS_TONE[room.status] ?? STATUS_TONE.Archived;
              return (
                <Link
                  key={room.id}
                  to="/room/$roomCode"
                  params={{ roomCode: room.roomCode }}
                  className="soft-card flex flex-col gap-2 transition-colors hover:bg-[var(--surface-frame)] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-base font-semibold text-[var(--ink)]">
                        {room.title}
                      </span>
                      <span
                        className={
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase " + tone
                        }
                      >
                        {room.status}
                      </span>
                      {bracket && (
                        <span className="rounded-full border border-[var(--line-strong)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--ink-secondary)]">
                          {tournamentFormatShortLabel(getTournamentFormat(bracket))}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">
                      Match{" "}
                      {room.matchAt
                        ? new Date(room.matchAt).toLocaleDateString("en-GB", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            timeZone: "Asia/Jakarta",
                          })
                        : `${room.matchTime} WIB`}
                    </p>
                  </div>
                  <div className="shrink-0 text-sm">
                    {bracket?.status === "Finished" && bracket.championTeamName ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                        <Crown className="h-4 w-4" /> {bracket.championTeamName}
                      </span>
                    ) : bracket ? (
                      <span className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)]">
                        <Trophy className="h-4 w-4 text-[var(--ink-muted)]" /> Lihat bracket →
                      </span>
                    ) : (
                      <span className="text-[var(--ink-muted)]">Buka room →</span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
