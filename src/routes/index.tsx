import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { listRooms, type Room } from "@/lib/rooms";
import { countValidPlayersByRoom } from "@/lib/players";
import { getRoomEffectiveStatus, type EffectiveStatus } from "@/lib/roomTime";
import {
  deriveCardStatus,
  statusBadgeClasses,
  type RoomCardStatus,
} from "@/lib/room-card-status";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Pak Login Pak Team Splitter" },
      {
        name: "description",
        content:
          "Tool mabar Pak Login Pak untuk split team, atur mini league, input hasil match, dan copy pengumuman ke WhatsApp.",
      },
    ],
  }),
  component: Landing,
});

// ---------------------------------------------------------------------------
// Sort priority — Open first, then Penuh / Berjalan / Tutup, Arsip last.
// Within a band, newer rooms first.
// ---------------------------------------------------------------------------

const SORT_BAND: Record<RoomCardStatus["kind"], number> = {
  Open: 0,
  Penuh: 1,
  Berjalan: 2,
  Tutup: 3,
  Arsip: 4,
};

// ---------------------------------------------------------------------------

type RoomCardData = {
  room: Room;
  count: number;
  status: RoomCardStatus;
  effective: EffectiveStatus;
};

function Landing() {
  const [rooms, setRooms] = useState<RoomCardData[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  // Re-derive effective status every minute so a room transitions from
  // Open → Tutup at the deadline without needing a refresh.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const all = await listRooms();
        const counts = await Promise.all(
          all.map((r) => countValidPlayersByRoom(r.roomCode).catch(() => 0)),
        );
        if (cancelled) return;
        const cards: RoomCardData[] = all.map((room, i) => {
          const eff = getRoomEffectiveStatus(room, counts[i], now);
          const status = deriveCardStatus(eff, room.status === "Archived");
          return { room, count: counts[i], status, effective: eff };
        });
        setRooms(cards);
      } catch (e) {
        console.error(e);
        if (!cancelled) setError("Gagal memuat daftar room.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // intentionally omit `now` — re-running listRooms every minute is wasteful;
    // we only re-derive status on the existing data via the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-derive card status from the same room data when the clock ticks.
  // Cheap: pure function over already-fetched rooms.
  useEffect(() => {
    setRooms((prev) =>
      prev
        ? prev.map((c) => {
            const eff = getRoomEffectiveStatus(c.room, c.count, now);
            const status = deriveCardStatus(
              eff,
              c.room.status === "Archived",
            );
            return { ...c, status, effective: eff };
          })
        : prev,
    );
  }, [now]);

  const sorted = useMemo(() => {
    if (!rooms) return null;
    return [...rooms].sort((a, b) => {
      const band = SORT_BAND[a.status.kind] - SORT_BAND[b.status.kind];
      if (band !== 0) return band;
      return b.room.createdAt - a.room.createdAt;
    });
  }, [rooms]);

  return (
    <main className="page-shell">
      <div className="page-frame mx-auto max-w-[680px]">
        <header className="text-center">
          <p className="eyebrow">Mobile Legends Community Tool</p>
          <h1 className="hero-display mt-3">
            <span className="hero-display-line">Pak Login Pak</span>
            <span className="hero-display-line">Team Splitter</span>
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[var(--ink-secondary)]">
            Pilih room mabar di bawah. Setiap mabar punya room sendiri biar
            data peserta tidak bercampur antar sesi.
          </p>
        </header>

        <section className="mt-7">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-[var(--ink)]">
              Room Mabar
            </h2>
            {sorted && (
              <span className="text-xs text-[var(--ink-muted)]">
                {sorted.length} room
              </span>
            )}
          </div>

          {sorted === null && !error && (
            <p className="mt-5 text-sm text-[var(--ink-muted)]">Memuat...</p>
          )}
          {error && (
            <div className="soft-card-empty mt-5 text-sm">{error}</div>
          )}
          {sorted && sorted.length === 0 && (
            <div className="soft-card-empty mt-5 text-sm">
              Belum ada room mabar. Tunggu admin bikin sesi baru.
            </div>
          )}
          {sorted && sorted.length > 0 && (
            <ul className="soft-card-flat mt-5 divide-y divide-[var(--line)]">
              {sorted.map((c) => (
                <li key={c.room.id}>
                  <RoomRow card={c} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="mt-7 text-center text-xs text-[var(--ink-muted)]">
          Pak Login Pak — komunitas mabar Mobile Legends.
        </p>
      </div>
    </main>
  );
}

function RoomRow({ card }: { card: RoomCardData }) {
  const { room, count, status } = card;
  const slot = `${count}/${room.maxPlayers}`;
  return (
    <Link
      to="/room/$roomCode"
      params={{ roomCode: room.roomCode }}
      className="flex flex-col gap-2 px-4 py-4 transition-colors hover:bg-[var(--surface-frame)] sm:flex-row sm:items-center sm:justify-between sm:gap-4"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className={
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider " +
              statusBadgeClasses(status.kind)
            }
          >
            {status.kind}
          </span>
        </div>
        <div className="mt-1 truncate text-sm font-semibold text-[var(--ink)]">
          {room.title}
        </div>
        <div className="mt-1 text-xs text-[var(--ink-muted)]">
          Match {room.matchTime} WIB · Form tutup {room.registrationDeadline} WIB
          {" · "}
          {slot} terdaftar
        </div>
      </div>
      <span className="shrink-0 self-end text-xs font-semibold text-[var(--ink-secondary)] sm:self-auto">
        {status.cta} →
      </span>
    </Link>
  );
}
