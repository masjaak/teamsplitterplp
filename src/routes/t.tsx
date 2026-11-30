import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Crown, Trophy } from "@phosphor-icons/react/ssr";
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

// Room status is shown as text in the metadata line (no colour-only pills).
const STATUS_LABEL: Record<string, string> = {
  Open: "Registrasi buka",
  Closed: "Registrasi tutup",
  Finished: "Selesai",
  Archived: "Arsip",
};

function TournamentPortal() {
  const roomRows = useQuery(anyApi.rooms.listRooms, {}) as ConvexRoomRow[] | null | undefined;
  const bracketRows = useQuery(anyApi.brackets.listBrackets, {}) as BracketRow[] | null | undefined;

  const rooms: Room[] = useMemo(
    () =>
      roomRows ? roomRows.filter((row) => !row.isTestEvent && !row.deletedAt).map(rowToRoom) : [],
    [roomRows],
  );
  const bracketByRoom = useMemo(() => {
    const m = new Map<string, BracketRow>();
    for (const b of bracketRows ?? []) m.set(b.roomCode, b);
    return m;
  }, [bracketRows]);

  // Sort: live (Open) first, then Closed/Finished by recency, Archived last.
  const sorted = useMemo(() => {
    const band = (s: string) => (s === "Open" ? 0 : s === "Closed" ? 1 : s === "Finished" ? 2 : 3);
    return [...rooms].sort((a, b) => band(a.status) - band(b.status) || b.createdAt - a.createdAt);
  }, [rooms]);

  const loading = roomRows === undefined;

  // Frameless member route — V01.3 extension: intro + plain list rows.
  return (
    <main className="plp-m-page plp-m-tournament">
      <section className="plp-m-intro">
        <h1 className="plp-m-page-title">Tournaments</h1>
        <p className="plp-m-body-secondary">
          Semua turnamen mabar komunitas. Pilih untuk lihat bracket, roster, dan hasil.
        </p>
      </section>

      {loading ? (
        <div className="plp-m-skeleton" aria-busy="true">
          <span className="sr-only">Memuat turnamen...</span>
        </div>
      ) : sorted.length === 0 ? (
        <p className="plp-m-body-secondary">Belum ada turnamen.</p>
      ) : (
        <ul className="plp-m-list">
          {sorted.map((room) => {
            const bracket = bracketByRoom.get(room.roomCode);
            const matchDate = room.matchAt
              ? new Date(room.matchAt).toLocaleDateString("id-ID", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  timeZone: "Asia/Jakarta",
                })
              : `${room.matchTime} WIB`;
            return (
              <li key={room.id}>
                <Link
                  to="/room/$roomCode"
                  params={{ roomCode: room.roomCode }}
                  className="plp-m-list-row plp-m-list-row--link plp-m-portal-row"
                >
                  <span className="plp-m-list-meta">
                    {STATUS_LABEL[room.status] ?? room.status}
                    {bracket
                      ? ` · ${tournamentFormatShortLabel(getTournamentFormat(bracket))}`
                      : ""}{" "}
                    · Match {matchDate}
                  </span>
                  <span className="plp-m-subheading">{room.title}</span>
                  <span className="plp-m-portal-outcome">
                    {bracket?.status === "Finished" && bracket.championTeamName ? (
                      <>
                        <Crown size={20} weight="fill" aria-hidden /> Juara:{" "}
                        {bracket.championTeamName}
                      </>
                    ) : bracket ? (
                      <>
                        <Trophy size={20} aria-hidden /> Lihat bracket
                      </>
                    ) : (
                      "Buka room"
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
