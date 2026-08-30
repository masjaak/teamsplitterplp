// /jadwal — Tournament list. Moved here from the root index page so
// the Home tab can host community content (intro + sosmed + champion
// showcase). Members reach this list via the "Jadwal" bottom-nav tab
// or via the "Buka Jadwal" CTA on Home.
//
// Behaviour matches the previous Landing exactly: list rooms, filter
// tabs, smart default, status derivation. This is a public read route
// and must not wait for the global portal/profile/auth gate.

import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { rowToRoom, type ConvexRoomWithCountRow, type Room } from "@/lib/rooms";
import { getRoomEffectiveStatus, type EffectiveStatus } from "@/lib/roomTime";
import { deriveCardStatus, statusBadgeClasses, type RoomCardStatus } from "@/lib/room-card-status";
import {
  filterRoomsByTab,
  ROOM_FILTER_TABS,
  DEFAULT_ROOM_FILTER_TAB,
  pickInitialTab,
  type RoomFilterTab,
} from "@/lib/room-filter";
import { RoomAddToCalendarButton } from "@/components/RoomAddToCalendarButton";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";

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
  const [tab, setTab] = useState<RoomFilterTab>(DEFAULT_ROOM_FILTER_TAB);
  const tabAutoPicked = useRef(false);

  return (
    <main className="page-shell calm schedule-v2">
      <div className="page-frame schedule-v2-frame mx-auto max-w-[1240px] py-6">
        <header className="schedule-v2-intro mb-8">
          <div>
            <p className="eyebrow">Tournament / live board</p>
            <h1 className="hero-display-md mt-1">Jadwal Turney</h1>
          </div>
          <p className="max-w-xl text-sm text-[var(--ink-secondary)]">
            Pilih room mabar di bawah. Tiap mabar punya room sendiri biar data peserta gak bercampur
            antar sesi.
          </p>
        </header>

        <section className="schedule-v2-board">
          <div className="schedule-v2-board-heading">
            <div>
              <p className="eyebrow">Ruang bermain</p>
              <h2 className="text-xl font-semibold text-[var(--ink)]">Room Mabar</h2>
            </div>
            <span className="schedule-v2-board-note">Pilih satu room untuk melihat detail</span>
          </div>
          <div
            role="tablist"
            aria-label="Filter room"
            className="mt-3 flex gap-2 overflow-x-auto pb-1"
          >
            {ROOM_FILTER_TABS.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={tab === item}
                onClick={() => setTab(item)}
                className={
                  "inline-flex min-h-10 shrink-0 items-center rounded-full border px-3 py-2 text-xs font-semibold transition-colors " +
                  (tab === item
                    ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]"
                    : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--ink-muted)]")
                }
              >
                {item}
              </button>
            ))}
          </div>

          <RouteErrorBoundary
            fallback={(retry) => (
              <div className="soft-card-empty mt-5 text-sm">
                <p className="font-semibold text-[var(--ink)]">
                  Daftar Room belum berhasil dimuat.
                </p>
                <p className="mt-1 text-[var(--ink-secondary)]">Periksa koneksi lalu coba lagi.</p>
                <button
                  type="button"
                  onClick={retry}
                  className="soft-button-secondary mt-3 text-xs"
                >
                  Coba Lagi
                </button>
              </div>
            )}
          >
            <RoomListQuery tab={tab} setTab={setTab} tabAutoPicked={tabAutoPicked} />
          </RouteErrorBoundary>
        </section>
      </div>
    </main>
  );
}

function RoomListQuery({
  tab,
  setTab,
  tabAutoPicked,
}: {
  tab: RoomFilterTab;
  setTab: (tab: RoomFilterTab) => void;
  tabAutoPicked: RefObject<boolean>;
}) {
  const rows = useQuery(anyApi.rooms.listRoomsWithCounts, {}) as
    | ConvexRoomWithCountRow[]
    | undefined;
  const [now, setNow] = useState(() => new Date());
  // Convex retains the previous value during subscription updates, so only
  // the first undefined result owns the initial loading state. Query errors
  // throw to the existing route boundary instead of masquerading as empty.
  const loading = rows === undefined;
  const slowLoading = useSlowLoading(loading);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const sorted = useMemo(() => {
    if (!rows) return null;
    const cards: RoomCardData[] = rows.map((row) => {
      const room = rowToRoom(row);
      const count = row.validPlayerCount ?? 0;
      const effective = getRoomEffectiveStatus(room, count, now);
      return {
        room,
        count,
        effective,
        status: deriveCardStatus(effective, room.status === "Archived"),
      };
    });
    return cards.sort((a, b) => {
      const band = SORT_BAND[a.status.kind] - SORT_BAND[b.status.kind];
      if (band !== 0) return band;
      return b.room.createdAt - a.room.createdAt || a.room.roomCode.localeCompare(b.room.roomCode);
    });
  }, [rows, now]);

  useEffect(() => {
    if (!sorted || tabAutoPicked.current) return;
    setTab(pickInitialTab(sorted));
    tabAutoPicked.current = true;
  }, [sorted]);

  const visible = useMemo(() => {
    if (!sorted) return null;
    return filterRoomsByTab(sorted, tab);
  }, [sorted, tab]);

  return (
    <>
      {visible && (
        <p className="schedule-v2-count mt-3 text-xs text-[var(--ink-muted)]">
          {visible.length} room
        </p>
      )}
      {loading && (
        <p className="mt-5 text-sm text-[var(--ink-muted)]">
          {slowLoading ? "Masih memuat daftar Room…" : "Memuat..."}
        </p>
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
        <>
          <article className="schedule-v2-featured-room mt-5">
            <div className="schedule-v2-featured-label">Featured room</div>
            <RoomRow card={visible[0]} featured />
          </article>
          {visible.length > 1 && (
            <ul className="schedule-v2-room-list mt-6 divide-y divide-[var(--line)]">
              {visible.slice(1).map((card) => (
                <li key={card.room.id}>
                  <RoomRow card={card} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

function RoomRow({ card, featured = false }: { card: RoomCardData; featured?: boolean }) {
  const { room, count, status } = card;
  const slot = `${count}/${room.maxPlayers}`;
  return (
    <div
      className={`schedule-v2-room-row flex items-center gap-2 px-4 py-4 transition-colors hover:bg-[var(--surface-frame)] ${featured ? "schedule-v2-room-row-featured" : ""}`}
    >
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
          <div className="mt-1 truncate text-sm font-semibold text-[var(--ink)]">{room.title}</div>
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
      {room.matchAt && (
        // Wrapper stops click bubbling so popping the calendar dropdown
        // doesn't accidentally navigate to the room detail.
        <div onClick={(e) => e.stopPropagation()} className="shrink-0">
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
