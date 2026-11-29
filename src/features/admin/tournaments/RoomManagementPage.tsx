import { Link } from "@tanstack/react-router";
import { roomNeedsAttention } from "./TournamentListModel";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { AdminCapabilityGate } from "@/features/admin/shared/shell/AdminCapabilityGate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RoomEditSection, RoomSection, RoomStatusCard } from "@/features/admin/rooms/RoomSection";
import { getAdminToken } from "@/lib/admin-auth";
import { joinModeStatusLabel, rowToRoom, type ConvexRoomWithCountRow } from "@/lib/rooms";
import { getRoomEffectiveStatus } from "@/lib/roomTime";
import { findLinkedTournament } from "@/lib/tournament-room-binding";

type TournamentLink = {
  _id: string;
  roomId: string;
  name: string;
  status: string;
};

type PlayerRegistration = {
  registeredTeamName?: string;
  participationMode?: string;
};

export function RoomManagementPage({
  selectedRoomKey,
  fromLegacy,
  onSelectRoom,
}: {
  selectedRoomKey?: string;
  fromLegacy: boolean;
  onSelectRoom: (room: string) => void;
}) {
  const [adminToken, setAdminToken] = useState<string | null>(() =>
    typeof window === "undefined" ? null : getAdminToken(),
  );
  useEffect(() => {
    const sync = () => setAdminToken(getAdminToken());
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);

  if (!adminToken) {
    return (
      <AdminLoginGate
        pageTitle="Room Pendaftaran"
        onUnlock={() => setAdminToken(getAdminToken())}
      />
    );
  }

  return (
    <AdminCapabilityGate capability="tournament_management">
      <RoomManagementContent
        adminToken={adminToken}
        selectedRoomKey={selectedRoomKey}
        fromLegacy={fromLegacy}
        onSelectRoom={onSelectRoom}
      />
    </AdminCapabilityGate>
  );
}

function RoomManagementContent({
  adminToken,
  selectedRoomKey,
  fromLegacy,
  onSelectRoom,
}: {
  adminToken: string;
  selectedRoomKey?: string;
  fromLegacy: boolean;
  onSelectRoom: (room: string) => void;
}) {
  const roomRows = useQuery(anyApi.rooms.listRoomsWithCounts, {}) as
    ConvexRoomWithCountRow[] | undefined;
  const tournamentRows = useQuery(anyApi.tournaments.list, { adminToken }) as
    TournamentLink[] | undefined;
  const rooms = useMemo(() => (roomRows ?? []).map(rowToRoom), [roomRows]);
  const selectedRoom = useMemo(() => {
    if (selectedRoomKey) {
      return (
        rooms.find((room) => room.roomCode === selectedRoomKey || room.id === selectedRoomKey) ??
        null
      );
    }
    return rooms.find((room) => room.status !== "Archived") ?? rooms[0] ?? null;
  }, [rooms, selectedRoomKey]);
  const playerRows = useQuery(
    anyApi.players.listPlayersByRoom,
    selectedRoom ? { roomCode: selectedRoom.roomCode } : "skip",
  ) as PlayerRegistration[] | undefined;
  const linkedTournament = selectedRoom
    ? findLinkedTournament(tournamentRows, selectedRoom.id)
    : undefined;
  const validCount = selectedRoom
    ? (roomRows?.find((row) => row._id === selectedRoom.id)?.validPlayerCount ?? 0)
    : 0;
  const teamRegistrationCount = (playerRows ?? []).filter(
    (player) =>
      (player.registeredTeamName ?? "").trim() !== "" || player.participationMode === "party",
  ).length;
  const roomState = selectedRoom
    ? getRoomEffectiveStatus(selectedRoom, validCount, new Date())
    : null;

  return (
    <AdminShell
      currentPath="/admin/tournaments"
      selectedRoomCode={selectedRoom?.roomCode}
      title="Room Pendaftaran"
      subtitle="Kelola pendaftaran per room tanpa mengubah lifecycle tournament."
    >
      <div className="space-y-5">
        <nav aria-label="Breadcrumb" className="text-sm text-[var(--ink-muted)]">
          <Link to="/admin/tournaments" className="hover:text-[var(--ink)]">
            Tournament Management
          </Link>{" "}
          / Room Pendaftaran{selectedRoom ? ` / ${selectedRoom.roomCode}` : ""}
        </nav>

        <nav
          aria-label="Tournament Management sections"
          data-ui-role="tournament-section-nav"
          className="flex flex-wrap gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-2"
        >
          <Button asChild variant="ghost">
            <Link to="/admin/tournaments">Turnamen</Link>
          </Button>
          <Button asChild variant="default" data-ui-state="active" aria-current="page">
            <Link to="/admin/tournaments/rooms">Room Pendaftaran</Link>
          </Button>
        </nav>

        {fromLegacy && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            Anda membuka URL legacy. Pengelolaan room sekarang tersedia di Tournament Management →
            Room Pendaftaran.
          </p>
        )}

        {selectedRoomKey && roomRows && !selectedRoom && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm">
            Room <code>{selectedRoomKey}</code> tidak ditemukan. Pilih room yang tersedia di bawah.
          </p>
        )}

        {roomRows && (
          <section aria-labelledby="room-list-title" className="space-y-3">
            <div>
              <h2 id="room-list-title" className="font-semibold">
                Daftar Room Pendaftaran
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                Tournament dan room dihubungkan dengan ID exact, bukan kemiripan nama.
              </p>
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              {roomRows.map((roomRow) => {
                const room = rowToRoom(roomRow);
                const tournament = findLinkedTournament(tournamentRows, room.id);
                const state = getRoomEffectiveStatus(
                  room,
                  roomRow.validPlayerCount ?? 0,
                  new Date(),
                );
                return (
                  <article
                    key={room.id}
                    className="flex h-full flex-col rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate font-semibold">{room.title}</h3>
                        <p className="mt-1 text-xs text-[var(--ink-muted)]">
                          Room <code>{room.roomCode}</code> ·{" "}
                          {tournament?.name ?? "Unlinked Tournament"}
                        </p>
                      </div>
                      <Badge variant="outline">{room.status}</Badge>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <dt className="text-[var(--ink-muted)]">Registration</dt>
                        <dd className="mt-1 font-semibold">
                          {state.effectiveStatus === "Open"
                            ? "Registration Open"
                            : "Registration Closed"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--ink-muted)]">Join policy</dt>
                        <dd className="mt-1 font-semibold">{joinModeStatusLabel(room)}</dd>
                      </div>
                      <div>
                        <dt className="text-[var(--ink-muted)]">Valid room rows</dt>
                        <dd className="mt-1 font-semibold">
                          {roomRow.validPlayerCount ?? 0} / {room.maxPlayers}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--ink-muted)]">Deadline</dt>
                        <dd className="mt-1 break-words font-semibold">
                          {room.registrationDeadlineAt ?? room.registrationDeadline}
                        </dd>
                      </div>
                    </dl>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {roomNeedsAttention(room, Boolean(tournament)) && (
                        <Badge variant="outline">Needs Attention</Badge>
                      )}
                      {!tournament && room.status === "Archived" && (
                        <Badge variant="outline">Legacy Room</Badge>
                      )}
                    </div>
                    <div
                      data-ui-role="room-card-actions"
                      className="mt-auto flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-4"
                    >
                      <Button
                        data-ui-role="room-primary-action"
                        variant="default"
                        aria-pressed={selectedRoom?.id === room.id}
                        onClick={() => onSelectRoom(room.roomCode)}
                      >
                        Kelola Room
                      </Button>
                      <Button asChild variant="outline" data-ui-role="room-secondary-action">
                        <Link
                          to="/room/$roomCode"
                          params={{ roomCode: room.roomCode }}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Buka Halaman Pendaftaran
                        </Link>
                      </Button>
                      {tournament && (
                        <Button asChild variant="ghost" data-ui-role="room-tertiary-action">
                          <Link
                            to="/admin/tournaments/$tournamentId"
                            params={{ tournamentId: tournament._id }}
                            search={{ tab: "overview" }}
                          >
                            Kelola Tournament
                          </Link>
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <RoomSection
          rooms={rooms}
          selectedRoom={selectedRoom}
          loading={roomRows === undefined}
          onSelect={(id) => {
            const room = rooms.find((candidate) => candidate.id === id);
            if (room) onSelectRoom(room.roomCode);
          }}
          onCreated={onSelectRoom}
          onChanged={() => undefined}
        />

        {selectedRoom && (
          <>
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                    Linked Tournament
                  </p>
                  <h2 className="mt-1 font-semibold">
                    {linkedTournament?.name ?? "Unlinked Tournament"}
                  </h2>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Badge variant="outline">
                      {roomState?.effectiveStatus === "Open"
                        ? "Registration Open"
                        : "Registration Closed"}
                    </Badge>
                    <Badge variant="outline">{joinModeStatusLabel(selectedRoom)}</Badge>
                    {roomNeedsAttention(selectedRoom, Boolean(linkedTournament)) && (
                      <Badge variant="outline">Needs Attention</Badge>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button asChild variant="outline">
                    <Link
                      to="/room/$roomCode"
                      params={{ roomCode: selectedRoom.roomCode }}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Buka Halaman Pendaftaran
                    </Link>
                  </Button>
                  {linkedTournament && (
                    <Button asChild variant="ghost">
                      <Link
                        to="/admin/tournaments/$tournamentId"
                        params={{ tournamentId: linkedTournament._id }}
                        search={{ tab: "overview" }}
                      >
                        Kelola Tournament
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            </section>

            <RoomStatusCard room={selectedRoom} state={roomState} validCount={validCount} />
            <RoomEditSection
              key={selectedRoom.id}
              room={selectedRoom}
              roomState={roomState}
              onSaved={() => undefined}
              teamRegistrationCount={teamRegistrationCount}
            />
          </>
        )}
      </div>
    </AdminShell>
  );
}
