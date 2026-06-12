// /jadwal — Tournament list. Moved here from the root index page so
// the Home tab can host community content (intro + sosmed + champion
// showcase). Members reach this list via the "Jadwal" bottom-nav tab
// or via the "Buka Jadwal" CTA on Home.
//
// Behaviour matches the previous Landing exactly: list rooms, filter
// tabs, smart default, status derivation. PortalGate still wraps so a
// maintenance toggle hides the list during admin-driven downtime.

import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { listRoomsWithCounts, type Room } from "@/lib/rooms";
import { getRoomEffectiveStatus, type EffectiveStatus } from "@/lib/roomTime";
import {
  deriveCardStatus,
  statusBadgeClasses,
  type RoomCardStatus,
} from "@/lib/room-card-status";
import {
  filterRoomsByTab,
  ROOM_FILTER_TABS,
  DEFAULT_ROOM_FILTER_TAB,
  pickInitialTab,
  type RoomFilterTab,
} from "@/lib/room-filter";
import { PortalGate } from "@/components/PortalGate";
import { RoomAddToCalendarButton } from "@/components/RoomAddToCalendarButton";
import { useSlowLoading } from "@/lib/use-slow-loading";

export const Route = createFileRoute("/jadwal")({
  head: () => ({
    meta: [
      { title: "Jadwal Turney — Pak Login Pak" },
      {
        name: "description",
        content:
          "Daftar tournament mabar Pak Login Pak. Pilih room buat split team, lihat bracket, atau cek progres mini league.",
      },
    ],
  }),
  component: JadwalPage,
});

const SORT_BAND: Record<RoomCardStatus["kind"], number> = {
  Open: 0,
  Penuh: 1,
  Berjalan: 2,
  Tutup: 3,
  Selesai: 4,
  Arsip: 5,
};

type RoomCardData = {
  room: Room;
  count: number;
  status: RoomCardStatus;
  effective: EffectiveStatus;
};

function JadwalPage() {
  return (
    <PortalGate route="homepage">
      <JadwalInner />
    </PortalGate>
  );
}

function JadwalInner() {
  const [rooms, setRooms] = useState<RoomCardData[] | null>(null);
  const [tab, setTab] = useState<RoomFilterTab>(DEFAULT_ROOM_FILTER_TAB);
  const [tabAutoPicked, setTabAutoPicked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const loading = rooms === null && !error;
  const slowLoading = useSlowLoading(loading);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const all = await listRoomsWithCounts();
        if (cancelled) return;
        const cards: RoomCardData[] = all.map((room) => {
          const count = room.validPlayerCount;
          const eff = getRoomEffectiveStatus(room, count, now);
          const status = deriveCardStatus(eff, room.status === "Archived");
          return { room, count, status, effective: eff };
        });
        setRooms(cards);
        if (!tabAutoPicked) {
          setTab(pickInitialTab(cards));
          setTabAutoPicked(true);
        }
      } catch (e) {
        console.error(e);
        if (!cancelled) setError("Gagal memuat daftar room.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const visible = useMemo(() => {
    if (!sorted) return null;
    return filterRoomsByTab(sorted, tab);
  }, [sorted, tab]);

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl py-6">
        <header className="mb-5">
          <p className="eyebrow">Tournament</p>
          <h1 className="hero-display-md mt-1">Jadwal Turney</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Pilih room mabar di bawah. Tiap mabar punya room sendiri biar
            data peserta gak bercampur antar sesi.
          </p>
        </header>

        <section>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--ink)]">
              Room Mabar
            </h2>
            {visible && (
              <span className="text-xs text-[var(--ink-muted)]">
                {visible.length} room
              </span>
            )}
          </div>

          {sorted && sorted.length > 0 && (
            <div
              role="tablist"
              aria-label="Filter room"
              className="mt-3 flex gap-2 overflow-x-auto pb-1"
            >
              {ROOM_FILTER_TABS.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={
                    "shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors " +
                    (tab === t
                      ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]"
                      : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--ink-muted)]")
                  }
                >
                  {t}
                </button>
              ))}
            </div>
          )}

          {loading && (
            slowLoading ? (
              <div className="soft-card-empty mt-5 text-sm">
                <p>Daftar room belum kebaca dari staging.</p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-3 text-xs font-semibold text-[var(--ink-secondary)] underline-offset-2 hover:underline"
                >
                  Refresh halaman
                </button>
              </div>
            ) : (
              <p className="mt-5 text-sm text-[var(--ink-muted)]">Memuat...</p>
            )
          )}
          {error && (
            <div className="soft-card-empty mt-5 text-sm">{error}</div>
          )}
          {sorted && sorted.length === 0 && (
            <div className="soft-card-empty mt-5 text-sm">
              Belum ada room mabar. Tunggu admin bikin sesi baru.
            </div>
          )}
          {sorted && sorted.length > 0 && visible && visible.length === 0 && (
            <div className="soft-card-empty mt-5 text-sm">
              <p>
                {tab === "Dibuka"
                  ? "Belum ada room yang sedang dibuka."
                  : tab === "Berjalan"
                    ? "Belum ada room yang sedang berjalan."
                    : tab === "Selesai"
                      ? "Belum ada room yang sudah selesai. Cek tab Arsip untuk room lama."
                      : tab === "Arsip"
                        ? "Belum ada room arsip."
                        : "Tidak ada room di filter ini."}
              </p>
              {tab !== "Semua" && (
                <button
                  type="button"
                  onClick={() => setTab("Semua")}
                  className="mt-3 text-xs font-semibold text-[var(--ink-secondary)] underline-offset-2 hover:underline"
                >
                  Lihat semua room →
                </button>
              )}
            </div>
          )}
          {visible && visible.length > 0 && (
            <ul className="soft-card-flat mt-5 divide-y divide-[var(--line)]">
              {visible.map((c) => (
                <li key={c.room.id}>
                  <RoomRow card={c} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

function RoomRow({ card }: { card: RoomCardData }) {
  const { room, count, status } = card;
  const slot = `${count}/${room.maxPlayers}`;
  return (
    <div className="flex items-center gap-2 px-4 py-4 transition-colors hover:bg-[var(--surface-frame)]">
      <Link
        to="/room/$roomCode"
        params={{ roomCode: room.roomCode }}
        className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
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
            Match {room.matchTime} WIB · Form tutup{" "}
            {room.registrationDeadline} WIB
            {" · "}
            {slot} terdaftar
          </div>
        </div>
        <span className="shrink-0 self-end text-xs font-semibold text-[var(--ink-secondary)] sm:self-auto">
          {status.cta} →
        </span>
      </Link>
      {room.matchAt && (
        // Wrapper stops click bubbling so popping the calendar dropdown
        // doesn't accidentally navigate to the room detail.
        <div
          onClick={(e) => e.stopPropagation()}
          className="shrink-0"
        >
          <RoomAddToCalendarButton
            roomId={room.id}
            variant="icon"
            event={{
              title: `PLP — ${room.title}`,
              startAt: new Date(room.matchAt).getTime(),
              description: "Tournament Pak Login Pak.",
              location: "Discord PLP",
            }}
          />
        </div>
      )}
    </div>
  );
}
