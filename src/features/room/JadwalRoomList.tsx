import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type RefObject } from "react";
import { useQuery as useConvexQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useQuery as useTanstackQuery, useQueryClient } from "@tanstack/react-query";
import { RoomAddToCalendarButton } from "@/components/RoomAddToCalendarButton";
import { rowToRoom, type ConvexRoomWithCountRow, type Room } from "@/lib/rooms";
import { getRoomEffectiveStatus, type EffectiveStatus } from "@/lib/roomTime";
import { deriveCardStatus, statusBadgeClasses, type RoomCardStatus } from "@/lib/room-card-status";
import {
  DEFAULT_ROOM_FILTER_TAB,
  filterRoomsByTab,
  pickInitialTab,
  type RoomFilterTab,
} from "@/lib/room-filter";
import { useSlowLoading } from "@/lib/use-slow-loading";
import {
  listSupabaseDevRooms,
  subscribeToSupabaseDevRooms,
  isSupabaseDevRoomsEnabled,
} from "@/lib/plp-supabase-public-rooms";

const SORT_BAND: Record<RoomCardStatus["kind"], number> = {
  Open: 0,
  Penuh: 1,
  Berjalan: 2,
  Tutup: 3,
  Selesai: 4,
  Arsip: 5,
};
const SUPABASE_ROOM_QUERY_KEY = ["plp", "staging", "supabase-dev", "publicRooms"] as const;

const supabaseEnv = {
  VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as string | undefined,
  VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
  VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
  VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
    string | undefined,
};

type RoomCardData = {
  room: Room;
  count: number;
  status: RoomCardStatus;
  effective: EffectiveStatus;
};

export function JadwalRoomList({ tab, setTab, tabAutoPicked }: JadwalRoomListProps) {
  if (isSupabaseDevRoomsEnabled(supabaseEnv)) {
    return <SupabaseDevRoomList tab={tab} setTab={setTab} tabAutoPicked={tabAutoPicked} />;
  }
  return <ConvexRoomList tab={tab} setTab={setTab} tabAutoPicked={tabAutoPicked} />;
}

type JadwalRoomListProps = {
  tab: RoomFilterTab;
  setTab: (tab: RoomFilterTab) => void;
  tabAutoPicked: RefObject<boolean>;
};

function ConvexRoomList({ tab, setTab, tabAutoPicked }: JadwalRoomListProps) {
  const rows = useConvexQuery(anyApi.rooms.listRoomsWithCounts, {}) as
    ConvexRoomWithCountRow[] | undefined;
  return (
    <RoomListContent
      tab={tab}
      setTab={setTab}
      tabAutoPicked={tabAutoPicked}
      rows={rows}
      loading={rows === undefined}
    />
  );
}

function SupabaseDevRoomList({ tab, setTab, tabAutoPicked }: JadwalRoomListProps) {
  const queryClient = useQueryClient();
  const supabaseRooms = useTanstackQuery({
    queryKey: SUPABASE_ROOM_QUERY_KEY,
    queryFn: () => listSupabaseDevRooms(supabaseEnv),
    retry: false,
    staleTime: 30_000,
  });
  useEffect(() => {
    return subscribeToSupabaseDevRooms(supabaseEnv, () => {
      void queryClient.invalidateQueries({ queryKey: SUPABASE_ROOM_QUERY_KEY });
    });
  }, [queryClient]);

  // Keep staging Supabase failures visible; never fall back to another backend.
  if (supabaseRooms.isError) throw supabaseRooms.error;
  return (
    <RoomListContent
      tab={tab}
      setTab={setTab}
      tabAutoPicked={tabAutoPicked}
      rows={supabaseRooms.data as ConvexRoomWithCountRow[] | undefined}
      loading={supabaseRooms.isPending}
    />
  );
}

function RoomListContent({
  tab,
  setTab,
  tabAutoPicked,
  rows,
  loading,
}: JadwalRoomListProps & { rows: ConvexRoomWithCountRow[] | undefined; loading: boolean }) {
  const [now, setNow] = useState(() => new Date());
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
  }, [setTab, sorted, tabAutoPicked]);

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
