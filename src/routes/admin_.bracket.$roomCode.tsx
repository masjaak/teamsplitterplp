import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { rowToRoom, type ConvexRoomRow, type Room } from "@/lib/rooms";
import { rowToPlayer, type ConvexPlayerRow, type Player } from "@/lib/players";
import { deriveSplitResultFromPlayers } from "@/lib/derive-split-result";
import { type BrandedTeam } from "@/lib/branded-teams";
import { getAdminToken } from "@/lib/admin-auth";
import { getAdminLabel } from "@/lib/admin-session";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { RsvpSummaryAdmin } from "@/components/admin/RsvpSummaryAdmin";
import { AttendanceRosterAdmin } from "@/components/admin/AttendanceRosterAdmin";
import { RosterLockBadge } from "@/components/admin/RosterLockBadge";
import { Button } from "@/components/ui/button";
import { BracketAdminSection as BracketSection } from "@/features/admin/bracket/BracketAdminSection";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { findLinkedTournament } from "@/lib/tournament-room-binding";

export const Route = createFileRoute("/admin_/bracket/$roomCode")({
  head: () => ({ meta: [{ title: "Bracket Match — Admin" }] }),
  component: AdminBracketRoute,
});

function AdminBracketRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked)
    return <AdminLoginGate pageTitle="Bracket Match" onUnlock={() => setUnlocked(true)} />;
  return <BracketRoomShell />;
}

function BracketRoomShell() {
  const { roomCode } = Route.useParams();
  const adminToken = getAdminToken() ?? "";

  // Reactive room + players. Same data path Dashboard uses on /admin —
  // Convex websocket pushes updates the moment any mutation commits.
  const roomRow = useQuery(anyApi.rooms.getRoomByCode, { roomCode }) as
    | ConvexRoomRow
    | null
    | undefined;
  const playerRows = useQuery(anyApi.players.listPlayersByRoom, { roomCode }) as
    | ConvexPlayerRow[]
    | null
    | undefined;
  // Phase 7 — bracket status for the roster-lock badge in the header.
  const bracketRow = useQuery(anyApi.brackets.getBracketByRoom, {
    roomCode,
  }) as { status: string } | null | undefined;
  const tournamentRows = useQuery(anyApi.tournaments.list, { adminToken }) as
    | Array<{ _id: string; roomId: string; name: string; status: string }>
    | undefined;
  const slowLoading = useSlowLoading(roomRow === undefined || playerRows === undefined);

  const room: Room | null = useMemo(() => (roomRow ? rowToRoom(roomRow) : null), [roomRow]);
  const linkedTournament = room ? findLinkedTournament(tournamentRows, room.id) : undefined;
  const players: Player[] = useMemo(
    () => (playerRows ? playerRows.map(rowToPlayer) : []),
    [playerRows],
  );

  // Derive splitResult + brandedSelection from already-assigned players
  // (deterministic). Matches the same lazy-derivation that /admin uses
  // when opening an existing room — admin doesn't need to re-click
  // "Split Team" to be able to see / regenerate the bracket on this
  // page.
  const derived = useMemo(() => deriveSplitResultFromPlayers(players), [players]);
  const splitResult = derived?.result ?? null;
  const brandedSelection: BrandedTeam[] = derived?.brandedSelection ?? [];

  const adminLabel = useMemo(() => getAdminLabel(), []);

  if (roomRow === undefined || playerRows === undefined) {
    return (
      <AdminShell currentPath="/admin/bracket-match" selectedRoomCode={roomCode}>
        <div className="mx-auto max-w-6xl">
          {slowLoading ? (
            <div className="soft-card p-6 text-sm text-[var(--ink-muted)]">
              <p>Data bracket belum kebaca dari staging.</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-3 text-xs font-semibold text-[var(--ink-secondary)] underline-offset-2 hover:underline"
              >
                Refresh halaman
              </button>
            </div>
          ) : (
            <p className="text-sm text-[var(--ink-muted)]">Memuat data room…</p>
          )}
        </div>
      </AdminShell>
    );
  }
  if (!room) {
    return (
      <AdminShell currentPath="/admin/bracket-match" selectedRoomCode={roomCode}>
        <div className="soft-card mx-auto max-w-6xl p-5">
          <p className="text-sm text-destructive">
            Room dengan kode <code>{roomCode}</code> tidak ditemukan.
          </p>
        </div>
      </AdminShell>
    );
  }

  return (
    <AdminShell currentPath="/admin/bracket-match" selectedRoomCode={room.roomCode}>
      <div className="mx-auto max-w-6xl space-y-6">
        <nav aria-label="Breadcrumb" className="text-sm text-[var(--ink-muted)]">
          <Link to="/admin/bracket-match">Bracket Match</Link> / {room.title}
        </nav>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">Bracket Match</p>
            <h1 className="hero-display-md mt-1">{room.title}</h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Room <code>{room.roomCode}</code> · {players.length} player terdaftar
            </p>
            <div className="mt-3">
              <RosterLockBadge
                roomStatus={room.status}
                bracketStatus={bracketRow?.status ?? null}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/admin/tournaments/rooms" search={{ room: room.roomCode }}>
                Room Pendaftaran
              </Link>
            </Button>
            {linkedTournament && (
              <Button asChild variant="outline">
                <Link
                  to="/admin/tournaments/$tournamentId"
                  params={{ tournamentId: linkedTournament._id }}
                  search={{ tab: "format" }}
                >
                  Kelola Tournament
                </Link>
              </Button>
            )}
          </div>
        </div>

        <RsvpSummaryAdmin roomId={room.id} />

        <AttendanceRosterAdmin roomId={room.id} />

        <BracketSection
          roomCode={room.roomCode}
          roomId={room.id}
          roomTitle={room.title}
          roomMatchAt={room.matchAt}
          roomTz={room.timezoneLabel}
          splitResult={splitResult}
          brandedSelection={brandedSelection}
          players={players}
          actorLabel={adminLabel}
        />
      </div>
    </AdminShell>
  );
}
