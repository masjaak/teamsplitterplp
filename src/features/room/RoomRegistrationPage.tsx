import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { useUser } from "@clerk/tanstack-react-start";
import { TournamentParticipationCard } from "@/features/tournament-participation/TournamentParticipationCard";
import { SquadRegistrationCard } from "@/features/tournament-participation/SquadRegistrationCard";
import { TournamentMemberBracketSection } from "@/features/tournament-participation/TournamentMemberBracketSection";
import { canShowTournamentCard } from "@/features/tournament-participation/registration-visibility";
import { PublicBracketSection } from "@/features/room-bracket/PublicRoomBracketSection";
import { PublicParticipantList } from "@/features/room-participants/PublicParticipantList";
import { SubmittedConfirmationCard } from "@/features/room-confirmation/SubmittedConfirmationCard";
import {
  guestTournamentParticipation,
  type MemberTournamentBracket,
  type RoomTournamentSummary,
  type TournamentParticipationView,
} from "@/features/tournament-participation/types";
import type { MySquad } from "@/features/tournament-participation/SquadRegistrationForm";
import { MemberEventHub } from "@/features/event-hub/MemberEventHub";
import { EventCard } from "@/features/event-hub/cards/EventCard";
import { deriveEventHubContext, type EventHubRecord } from "@/features/event-hub/eventHubContext";
import {
  capacityLabel,
  HUB_STATUS_LABEL,
  registrationModeLabel,
} from "@/features/event-hub/eventHubViewModel";
import { rowToPlayer, type ConvexPlayerRow, type Player } from "@/lib/players";
import { rowToRoom, type ConvexRoomRow } from "@/lib/rooms";
import { formatRoomSchedule, formatTimeInTz, getRoomEffectiveStatus } from "@/lib/roomTime";
import { detectViewerTz } from "@/lib/viewer-tz";
import { type BracketRow, type BracketMatchRow, type RoundRobinStandingRow } from "@/lib/brackets";
import {
  readSubmissionLock,
  clearSubmissionLock,
  clearLegacySubmissionLock,
  type SubmissionLock,
} from "@/lib/submissionLock";
import { PlayerBadgesProvider } from "@/components/ui/player-badges-provider";
import { deriveCardStatus } from "@/lib/room-card-status";
import { PortalGate } from "@/components/PortalGate";
import { RoomAddToCalendarButton } from "@/components/RoomAddToCalendarButton";
import { AttendanceCheckInCard } from "@/components/AttendanceCheckInCard";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { canAccessMemberFeature, getCanonicalMemberStatus } from "@/lib/member-status";

// Stable module-level empty fallbacks. Used as the default `matches`
// prop for PublicParticipantList when bracket data hasn't arrived yet.
// Without this, `bracket?.matches ?? []` would create a fresh array
// literal on every render — defeating the React.memo() wrapper around
// PublicParticipantList and causing the entire roster to re-render.
//
// Guardrail: if you add another memoized public section, route any
// nullable array props through a constant like this. Do not inline
// `?? []` in JSX for memo'd children.
const EMPTY_MATCHES: BracketMatchRow[] = [];
const EMPTY_PLAYERS: Player[] = [];
// Client-known room ineligibility: never subscribe the throwing participation query.
const INELIGIBLE_SOLO: TournamentParticipationView = {
  ...guestTournamentParticipation,
  isLoggedIn: true,
  status: "missing_profile",
};

// Wall-clock tick for time-dependent UI (registration deadline,
// effective room status). Decoupled from data fetch — Convex
// reactive subscriptions push data updates, this only ticks the
// clock so closing-time math re-evaluates each minute.
const NOW_TICK_MS = 60_000;

export function RoomRegistrationPage({ roomCode }: { roomCode: string }) {
  return (
    <PortalGate route="room-register">
      <RoomFormInner roomCode={roomCode} />
    </PortalGate>
  );
}

function RoomFormInner({ roomCode }: { roomCode: string }) {
  const { user, isLoaded: userLoaded } = useUser();
  const [submittedLock, setSubmittedLock] = useState<SubmissionLock | null>(null);
  // Reactive Convex queries replace 30s polling; "skip" avoids empty-key reads.
  // `useQuery` streams updates over the websocket after its initial undefined state.
  const queryArgs = roomCode ? { roomCode } : "skip";
  const roomRow = useQuery(anyApi.rooms.getRoomByCode, queryArgs as { roomCode: string }) as
    ConvexRoomRow | null | undefined;
  const tournamentSummary = useQuery(
    api.roomTournamentSummary.getForRoom,
    roomRow ? { roomId: roomRow._id as never } : "skip",
  );
  const playerCountRaw = useQuery(
    anyApi.players.getValidPlayerCountByRoom,
    queryArgs as { roomCode: string },
  ) as number | undefined;
  const playerRows = useQuery(
    anyApi.players.listPlayersByRoom,
    queryArgs as { roomCode: string },
  ) as ConvexPlayerRow[] | null | undefined;
  const bracketRaw = useQuery(
    anyApi.brackets.getBracketBoard,
    queryArgs as { roomCode: string },
  ) as
    | {
        bracket: BracketRow | null;
        matches: BracketMatchRow[];
        standings?: RoundRobinStandingRow[];
      }
    | undefined;
  const tournamentBracketRaw = useQuery(
    api.tournaments.getPublishedBracketForRoom,
    queryArgs as { roomCode: string },
  ) as MemberTournamentBracket | { state: "unpublished" | "unavailable" } | null | undefined;
  const profile = useQuery(
    anyApi.profiles.getMyProfile,
    userLoaded && user ? { clerkUserId: user.id } : "skip",
  ) as
    | {
        memberStatus?: string | null;
        clerkUserId?: string | null;
        whatsappName?: string | null;
        ingameNickname?: string | null;
        mobileLegendId?: string | null;
        mainRole?: string | null;
        currentRank?: string | null;
        participationStatus?: string | null;
        moderationStatus?: string | null;
      }
    | null
    | undefined;
  // Member Event Hub reads. Same args as the registration cards, so subscriptions are shared.
  const isSquadEvent = tournamentSummary?.registrationPolicy === "squad_v1";
  const roomEligible = profile?.participationStatus === "active";
  const mySquad = useQuery(
    anyApi.tournamentSquads.getMine,
    user && isSquadEvent && tournamentSummary?.tournamentId
      ? { tournamentId: tournamentSummary.tournamentId as never }
      : "skip",
  ) as MySquad | undefined;
  const mySolo = useQuery(
    anyApi.tournamentParticipation.getMyTournamentParticipation,
    user && roomEligible && tournamentSummary && !isSquadEvent && roomRow
      ? { clerkUserId: user.id, roomId: roomRow._id as never }
      : "skip",
  ) as TournamentParticipationView | undefined;
  const hubRecord = useQuery(
    api.memberEventHub.getForRoom,
    roomRow ? { roomId: roomRow._id as never } : "skip",
  ) as EventHubRecord | null | undefined;
  const hubContext = deriveEventHubContext({
    signedIn: userLoaded ? Boolean(user) : undefined,
    // Server narrows participantMode to team|individual (or returns null).
    summary: tournamentSummary as RoomTournamentSummary | null | undefined,
    squad: mySquad,
    solo: isSquadEvent ? undefined : user && !roomEligible ? INELIGIBLE_SOLO : mySolo,
    hub: hubRecord,
  });

  const room = useMemo(
    () => (roomRow ? rowToRoom(roomRow) : roomRow === null ? null : null),
    [roomRow],
  );
  const roomMissing = roomRow === null;
  const playerCount = playerCountRaw ?? 0;
  const players = useMemo<Player[] | null>(() => {
    if (playerRows === undefined) return null;
    if (playerRows === null) return EMPTY_PLAYERS;
    return playerRows.map(rowToPlayer);
  }, [playerRows]);
  const bracket = bracketRaw ?? null;

  // Loading = the room query hasn't responded yet. Other data
  // streams in independently and renders as soon as available.
  const loading = roomRow === undefined;
  const slowLoading = useSlowLoading(loading);

  // Wall-clock tick for time-based UI (status open/closed). One
  // setNow per minute. Decoupled from data fetch.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), NOW_TICK_MS);
    return () => clearInterval(t);
  }, []);
  // Browser timezone → WIB / WITA / WIT (or null when outside
  // Indonesia / Intl unavailable). Resolved once on mount; doesn't
  // ask for geolocation. See `viewer-tz.ts` (10 specs).
  const [viewerTz] = useState(() => detectViewerTz());

  // Read the per-device lock once we know the current room's identity.
  // The lock key is `(roomCode, room.id)` so deleting + recreating a room
  // with the same custom slug never inherits the previous room's lock.
  // Also opportunistically clear any legacy plain-roomCode key from
  // before this fix so it can't shadow the new room.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!room) return;
    clearLegacySubmissionLock(roomCode, window.localStorage);
    const existing = readSubmissionLock(roomCode, room.id, window.localStorage);
    setSubmittedLock(existing);
  }, [roomCode, room]);

  // Reconcile the per-device lock against live data: if the admin removed
  // this player (or dissolved their team) server-side, their browser must
  // stop showing the "terdaftar" state and let them register again. Only
  // runs once players have actually loaded (players === null = still loading).
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!submittedLock || !room || players === null) return;
    const target = submittedLock.nickname.trim().toLowerCase();
    const stillRegistered = players.some((p) => (p.nickname ?? "").trim().toLowerCase() === target);
    if (!stillRegistered) {
      clearSubmissionLock(roomCode, room.id, window.localStorage);
      setSubmittedLock(null);
    }
  }, [players, submittedLock, room, roomCode]);

  const state = room ? getRoomEffectiveStatus(room, playerCount, now) : null;
  const formOpen = state?.effectiveStatus === "Open";
  const showTournamentCard = canShowTournamentCard(formOpen, tournamentSummary?.registrationPolicy);
  const submittedLockForGuest = user ? null : submittedLock;

  if (user && profile === undefined) {
    return (
      <main className="plp-m-page" aria-busy="true">
        <p className="plp-m-body-secondary">Cek status member dulu pak...</p>
      </main>
    );
  }
  if (user && profile === null) {
    return (
      <main className="plp-m-page">
        <section className="plp-m-intro">
          <p className="plp-m-room-code">Lengkapi Profil</p>
          <h1 className="plp-m-page-title">Verifikasi dulu pak</h1>
          <p className="plp-m-body-secondary">
            Isi data member dulu sebelum akses room dari akun login ini.
          </p>
          <a
            href={`/complete-profile?redirectTo=${encodeURIComponent(`/room/${roomCode}`)}`}
            className="plp-m-btn plp-m-btn--fixed"
          >
            Lengkapi Profil
          </a>
        </section>
      </main>
    );
  }
  if (user && profile && !canAccessMemberFeature(profile)) {
    const status = getCanonicalMemberStatus(profile);
    return (
      <main className="plp-m-page">
        <section className="plp-m-intro">
          <p className="plp-m-room-code">Verifikasi Member</p>
          <h1 className="plp-m-page-title">
            {status === "needs_update"
              ? "Update Data Member"
              : status === "pending_review"
                ? "Pending Review"
                : "Akses Belum Dibuka"}
          </h1>
          <p className="plp-m-body-secondary">
            {status === "needs_update"
              ? "Update data member dulu, pak. Kita butuh data terbaru buat verifikasi admin dan map penyebaran member."
              : "Data lu sudah masuk, pak. Admin PLP akan review dulu sebelum akses room dan fitur member dibuka."}
          </p>
          <a href="/profile" className="plp-m-btn plp-m-btn--fixed">
            {status === "needs_update" ? "Update Data Member" : "Buka Profil"}
          </a>
        </section>
      </main>
    );
  }

  const statusKind =
    room && state ? deriveCardStatus(state, room.status === "Archived").kind : null;
  // Viewer-local time when their TZ differs from the organizer's.
  const withViewerTime = (text: string, at: string | undefined | null) =>
    room && viewerTz && at && viewerTz !== (room.timezoneLabel ?? "WIB")
      ? `${text} · Waktu kamu ${formatTimeInTz(at, viewerTz)}`
      : text;

  // Room detail — Pen rGeit (390) / iuP7g (1440): back → intro → status +
  // capacity → registration panel → bracket → roster.
  return (
    <PlayerBadgesProvider>
      <main className="plp-m-page plp-m-room-detail">
        {loading ? (
          slowLoading ? (
            <section className="plp-m-feedback plp-m-feedback--warning" role="status">
              <p className="plp-m-feedback-title">Room belum kebaca dari staging.</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
              >
                Refresh halaman
              </button>
            </section>
          ) : (
            <p className="plp-m-body-secondary" aria-busy="true">
              Memuat room...
            </p>
          )
        ) : roomMissing || !room ? (
          <section className="plp-m-intro">
            <Link to="/jadwal" className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed">
              Kembali ke Room
            </Link>
            <p className="plp-m-feedback-title">Room mabar tidak ditemukan.</p>
          </section>
        ) : (
          <>
            <Link to="/jadwal" className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed">
              Kembali ke Room
            </Link>
            <EventCard
              title={room.title}
              code={room.roomCode.toUpperCase()}
              artworkUrl={room.ogImageUrl}
              schedule={withViewerTime(
                room.matchAt
                  ? formatRoomSchedule(room.matchAt, room.timezoneLabel)
                  : `${room.matchTime} WIB`,
                room.matchAt,
              )}
              deadline={withViewerTime(
                room.registrationDeadlineAt
                  ? formatRoomSchedule(room.registrationDeadlineAt, room.timezoneLabel)
                  : `${room.registrationDeadline} WIB`,
                room.registrationDeadlineAt,
              )}
              registrationMode={registrationModeLabel(tournamentSummary)}
              capacity={`${capacityLabel(tournamentSummary, playerCount, room.maxPlayers)}${
                bracket?.matches.length
                  ? ` · ${bracket.matches.filter((m) => m.status !== "Bye").length} Match`
                  : ""
              }`}
              statusChip={statusKind}
              personalStatus={
                tournamentSummary && !user
                  ? "Masuk untuk melihat status kamu."
                  : (HUB_STATUS_LABEL[hubContext.state] ?? null)
              }
              action={hubContext.action}
            />

            <div className="plp-m-room-sections">
              <div className="plp-m-room-main">
                <section
                  id="event-registration"
                  className="plp-m-room-registration"
                  aria-label="Pendaftaran room"
                >
                  {submittedLockForGuest ? (
                    <SubmittedConfirmationCard
                      lock={submittedLockForGuest}
                      players={players}
                      bracketReady={!!bracket?.bracket && bracket.matches.length > 0}
                      matches={bracket?.matches ?? []}
                      roomCode={roomCode}
                      roomTitle={room.title}
                    />
                  ) : !showTournamentCard ? (
                    <div className="plp-m-room-panel">
                      <p className="plp-m-subheading">{state?.message}</p>
                      {bracket?.matches.length ? (
                        <p className="plp-m-body-secondary">
                          Cek Jadwal Match dan Daftar Player di bawah.
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <>
                      <AttendanceCheckInCard
                        roomId={room.id}
                        matchAtMs={room.matchAt ? new Date(room.matchAt).getTime() : null}
                      />
                      {/* A published competitor's squad/team lives in the hub card below. */}
                      {!hubContext.showRegistrationPanel ? null : tournamentSummary?.registrationPolicy ===
                          "squad_v1" && tournamentSummary.tournamentId ? (
                        <SquadRegistrationCard
                          roomId={room.id}
                          tournamentId={tournamentSummary.tournamentId}
                        />
                      ) : (
                        <TournamentParticipationCard
                          room={room}
                          roomCode={roomCode}
                          matches={bracket?.matches ?? EMPTY_MATCHES}
                        />
                      )}
                      {room.matchAt && (
                        <RoomAddToCalendarButton
                          roomId={room.id}
                          event={{
                            title: `PLP — ${room.title}`,
                            startAt: new Date(room.matchAt).getTime(),
                            description: `Tournament Pak Login Pak. Form pendaftaran: ${typeof window !== "undefined" ? window.location.href : ""}`,
                            location: "Discord PLP",
                          }}
                        />
                      )}
                    </>
                  )}
                </section>

                <section className="plp-m-room-evidence" aria-label="Informasi pertandingan">
                  {tournamentBracketRaw === undefined && (
                    <p className="plp-m-body-secondary" aria-busy="true">
                      Memuat bracket…
                    </p>
                  )}
                  <MemberEventHub
                    context={hubContext}
                    hub={hubRecord}
                    bracket={
                      tournamentBracketRaw?.state === "published" ? tournamentBracketRaw : null
                    }
                    squad={mySquad}
                    solo={mySolo}
                  />
                  {tournamentBracketRaw?.state === "published" && (
                    <TournamentMemberBracketSection data={tournamentBracketRaw} />
                  )}
                  {tournamentBracketRaw?.state === "unpublished" && (
                    <section className="plp-m-intro">
                      <h2 className="plp-m-section-title">Bracket turnamen</h2>
                      <p className="plp-m-body-secondary">
                        Bracket belum dipublikasikan oleh admin.
                      </p>
                    </section>
                  )}
                  {tournamentBracketRaw?.state !== "published" && bracket && players && (
                    <PublicBracketSection
                      bracket={bracket.bracket}
                      matches={bracket.matches}
                      standings={bracket.standings ?? []}
                      players={players}
                      roomTitle={room.title}
                      roomCode={roomCode}
                      winnerPhotoLandscapeUrl={room.winnerPhotoLandscapeUrl}
                      winnerPhotoPortraitUrl={room.winnerPhotoPortraitUrl}
                      roomMatchAt={room.matchAt}
                      roomTz={room.timezoneLabel}
                    />
                  )}
                </section>
              </div>
              {tournamentSummary !== undefined && !isSquadEvent && players && (
                <section className="plp-m-room-roster" aria-label="Daftar player">
                  <PublicParticipantList
                    players={players}
                    roomTitle={room.title}
                    roomCode={roomCode}
                    matches={bracket?.matches ?? EMPTY_MATCHES}
                  />
                </section>
              )}
            </div>
          </>
        )}
      </main>
    </PlayerBadgesProvider>
  );
}
