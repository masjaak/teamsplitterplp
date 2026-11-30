import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type RefObject } from "react";
import { useQuery as useConvexQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useQuery as useTanstackQuery, useQueryClient } from "@tanstack/react-query";
import { RoomAddToCalendarButton } from "@/components/RoomAddToCalendarButton";
import { roomCapacityLabel } from "@/lib/room-capacity";
import { rowToRoom, type ConvexRoomWithCountRow, type Room } from "@/lib/rooms";
import { formatRoomSchedule, getRoomEffectiveStatus, type EffectiveStatus } from "@/lib/roomTime";
import { deriveCardStatus, type RoomCardStatus } from "@/lib/room-card-status";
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
    // Test events stay reachable by direct link but never show in the member schedule.
    const cards: RoomCardData[] = rows
      .filter((row) => !row.isTestEvent && !row.deletedAt)
      .map((row) => {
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
      {visible && <p className="plp-m-room-count">{visible.length} room</p>}
      {loading && (
        <p className="plp-m-body-secondary" aria-busy="true">
          {slowLoading ? "Masih memuat daftar Room…" : "Memuat..."}
        </p>
      )}
      {sorted && sorted.length === 0 && (
        <p className="plp-m-body-secondary">Belum ada room mabar. Tunggu admin bikin sesi baru.</p>
      )}
      {sorted && sorted.length > 0 && visible && visible.length === 0 && (
        <div className="plp-m-intro">
          <p className="plp-m-body-secondary">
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
              className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
            >
              Lihat semua room
            </button>
          )}
        </div>
      )}
      {visible && visible.length > 0 && (
        <div className="plp-m-room-list">
          <FeaturedRoom card={visible[0]} />
          {visible.length > 1 && (
            <ul className="plp-m-room-rows">
              {visible.slice(1).map((card) => (
                <li key={card.room.id}>
                  <RoomRow card={card} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}

// Pen status chip (e.g. C4KOP7): subtle surface, 13/600 secondary.
function RoomStatusChip({ kind }: { kind: RoomCardStatus["kind"] }) {
  return (
    <span className="plp-m-chip" data-status={kind}>
      {kind}
    </span>
  );
}

function RoomCalendar({ room }: { room: Room }) {
  if (!room.matchAt) return null;
  return (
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
  );
}

// Pen "Room docket" TWtyi (narrow) / p8TaW (wide). The member's own registration
// block is omitted: the list query carries no per-member registration data.
function FeaturedRoom({ card }: { card: RoomCardData }) {
  const { room, count, status } = card;
  return (
    <article className="plp-m-room-docket">
      <div className="plp-m-room-docket-state">
        <span className="plp-m-body-secondary">Room mabar</span>
        <RoomStatusChip kind={status.kind} />
      </div>
      <h2 className="plp-m-room-docket-title">{room.title}</h2>
      <div className="plp-m-intro">
        <p className="plp-m-room-schedule">
          {room.matchAt
            ? formatRoomSchedule(room.matchAt, room.timezoneLabel)
            : `Match ${room.matchTime} WIB`}
        </p>
        <p className="plp-m-body-secondary">
          Pendaftaran ditutup{" "}
          {room.registrationDeadlineAt
            ? formatRoomSchedule(room.registrationDeadlineAt, room.timezoneLabel)
            : `${room.registrationDeadline} WIB`}
        </p>
      </div>
      <hr className="plp-m-rule" />
      <div className="plp-m-room-docket-action">
        <p className="plp-m-body-secondary">{roomCapacityLabel(room, count)}</p>
        <div className="plp-m-room-actions">
          <RoomCalendar room={room} />
          <Link to="/room/$roomCode" params={{ roomCode: room.roomCode }} className="plp-m-btn">
            {status.cta}
          </Link>
        </div>
      </div>
    </article>
  );
}

// Pen "Standard room" (iMxiv): ruled row, chip, 24px title, match + form lines, secondary action.
function RoomRow({ card }: { card: RoomCardData }) {
  const { room, count, status } = card;
  return (
    <article className="plp-m-room-row">
      <RoomStatusChip kind={status.kind} />
      <h2 className="plp-m-section-title">{room.title}</h2>
      <p className="plp-m-room-schedule">Match {room.matchTime} WIB</p>
      <p className="plp-m-body-secondary">
        Form tutup {room.registrationDeadline} WIB · {roomCapacityLabel(room, count)}
      </p>
      <div className="plp-m-room-actions">
        <Link
          to="/room/$roomCode"
          params={{ roomCode: room.roomCode }}
          className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
        >
          {status.cta}
        </Link>
        <RoomCalendar room={room} />
      </div>
    </article>
  );
}
