import { createFileRoute, Link } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { api } from "../../convex/_generated/api";
import { useClerk, useUser } from "@clerk/tanstack-react-start";
import {
  ROLES,
  RANKS,
  STATUSES,
  insertPlayerToRoom,
  countValidPlayersByRoom,
  rowToPlayer,
  type ConvexPlayerRow,
  type Player,
  type Role,
  type Rank,
  type Status,
} from "@/lib/players";
import { MOODS, type Mood } from "@/lib/mood";
import { getRoomByCode, rowToRoom, type ConvexRoomRow, type Room } from "@/lib/rooms";
import { formatRoomSchedule, formatTimeInTz, getRoomEffectiveStatus } from "@/lib/roomTime";
import { detectViewerTz } from "@/lib/viewer-tz";
import {
  groupByRound,
  roundLabel,
  type BracketRow,
  type BracketMatchRow,
  type RoundRobinStandingRow,
} from "@/lib/brackets";
import {
  computeBracketPublicDisplay,
  type BracketPublicDisplay,
} from "@/lib/bracket-public-display";
import {
  readSubmissionLock,
  writeSubmissionLock,
  clearSubmissionLock,
  clearLegacySubmissionLock,
  type SubmissionLock,
} from "@/lib/submissionLock";
import {
  derivePersonalConfirmation,
  type ConfirmationViewModel,
} from "@/lib/personal-confirmation";
import { buildShareText } from "@/lib/share-team";
import { buildTeamLineupShareText } from "@/lib/share-team-lineup";
import { buildMatchScheduleText } from "@/lib/share-match-schedule";
import { getPlayerCardQuote } from "@/lib/share-quote-bank";
import { getSpecialPlayerFlavor } from "@/lib/special-player-flavor";
import { BracketBoardView } from "@/components/bracket/BracketBoardView";
import { DoubleElimBoard } from "@/components/bracket/DoubleElimBoard";
import { TeamLineupSheet } from "@/components/bracket/TeamLineupSheet";
import { isLegacyBracket } from "@/lib/legacy-bracket";
import { derivePlayerMatchResult, type PlayerMatchResult } from "@/lib/player-match-result";
import { isExcludedFromActive } from "@/lib/player-status";
import { TeamRegisterForm } from "@/components/room/TeamRegisterForm";
import { BADGE_STYLE, topBadgeOf } from "@/lib/player-badges";
import { PlayerBadgeChip } from "@/components/ui/player-badge-chip";
import {
  PlayerBadgesProvider,
  usePlayerBadgesFor,
  usePlayerBadgeMap,
  resolveBadges,
} from "@/components/ui/player-badges-provider";
import { buildShareCardFilename } from "@/lib/share-card-filename";
import { PlayerShareCard, type PlayerShareCardData } from "@/components/share/PlayerShareCard";
import { deriveCardStatus, statusBadgeClasses } from "@/lib/room-card-status";
import { extractErrorMessage, getDomainErrorCode } from "@/lib/errors";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { TeamBadge, TeamLogo } from "@/components/ui/team-badge";
import { nextExpandedId } from "@/lib/single-accordion";
import { getDisplayName, getDisplayRole, getDisplaySecondary } from "@/lib/player-display";
import { clampActiveRoster } from "@/lib/roster-clamp";
import { findBrandedTeamByName } from "@/lib/branded-teams";
import { PortalGate } from "@/components/PortalGate";
import { RsvpCard } from "@/components/RsvpCard";
import { RoomAddToCalendarButton } from "@/components/RoomAddToCalendarButton";
import { AttendanceCheckInCard } from "@/components/AttendanceCheckInCard";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { canAccessMemberFeature, getCanonicalMemberStatus } from "@/lib/member-status";
import { getTournamentFormat } from "@/lib/tournament-format";
import {
  tournamentMatchesToBracketRows,
  tournamentParticipantsToPlayers,
  type TournamentMatchProjection,
  type TournamentParticipantProjection,
} from "@/lib/tournament-bridge";

export const Route = createFileRoute("/room/$roomCode")({
  head: () => ({
    meta: [
      { title: "Form Mabar — Pak Login Pak" },
      {
        name: "description",
        content: "Form pendaftaran mabar Pak Login Pak.",
      },
    ],
  }),
  component: RoomForm,
});

type FormState = {
  name: string;
  nickname: string;
  main_role: Role | "";
  secondary_role: Role | "";
  rank: Rank | "";
  status: Status | "";
  /** Optional "Mood malam ini" — empty string = not selected. */
  mood: Mood | "";
};

const initial: FormState = {
  name: "",
  nickname: "",
  main_role: "",
  secondary_role: "",
  rank: "",
  status: "Ready",
  mood: "",
};

// Removed 30s polling — public route now uses reactive `useQuery`
// from convex/react which pushes updates over the websocket the
// moment any admin mutation lands. See `RoomForm` below.

// Stable module-level empty fallbacks. Used as the default `matches`
// prop for PublicParticipantList when bracket data hasn't arrived yet.
// Without this, `bracket?.matches ?? []` would create a fresh array
// literal on every render — defeating the React.memo() wrapper around
// PublicParticipantList and causing the entire roster to re-render on
// every keystroke in the public form.
//
// Guardrail: if you add another memoized public section, route any
// nullable array props through a constant like this. Do not inline
// `?? []` in JSX for memo'd children.
const EMPTY_MATCHES: BracketMatchRow[] = [];
const EMPTY_PLAYERS: Player[] = [];

type MemberTournamentBracket = {
  state: "published";
  activeRevision?: number;
  tournament: {
    _id: string;
    name: string;
    status: string;
    participantMode: "individual" | "team";
    activeStageId?: string;
  };
  stages: Array<{
    _id: string;
    order: number;
    type: string;
    name: string;
    status: string;
  }>;
  participants: TournamentParticipantProjection[];
  matches: TournamentMatchProjection[];
};

// Wall-clock tick for time-dependent UI (registration deadline,
// effective room status). Decoupled from data fetch — Convex
// reactive subscriptions push data updates, this only ticks the
// clock so closing-time math re-evaluates each minute.
const NOW_TICK_MS = 60_000;

function RoomForm() {
  return (
    <PortalGate route="room-register">
      <RoomFormInner />
    </PortalGate>
  );
}

function RoomFormInner() {
  const { roomCode } = Route.useParams();
  const { user, isLoaded: userLoaded } = useUser();
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedLock, setSubmittedLock] = useState<SubmissionLock | null>(null);
  const [regMode, setRegMode] = useState<"solo" | "team">("solo");
  // ---------------------------------------------------------------
  // Reactive room/players/bracket data via Convex websocket.
  //
  // Replaces the previous 30s polling loop. `useQuery` returns
  // `undefined` while the websocket is connecting and during the
  // first round-trip, then pushes fresh data the moment any
  // mutation lands (updateMatchResult, setMatchMvp, substitute, etc.).
  //
  // Empty roomCode skips the query (Convex `"skip"` sentinel).
  // ---------------------------------------------------------------
  const queryArgs = roomCode ? { roomCode } : "skip";
  const roomRow = useQuery(anyApi.rooms.getRoomByCode, queryArgs as { roomCode: string }) as
    | ConvexRoomRow
    | null
    | undefined;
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
  const teamSettings = useQuery(anyApi.teams.getTeamCatalogSettings, {}) as
    | { disabledCodes: string[] }
    | undefined;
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
  // Branded identities already claimed in this room (for picker lock-out).
  const claimedTeamNames = useMemo(
    () =>
      Array.from(
        new Set((players ?? []).map((p) => (p.registered_team_name ?? "").trim()).filter(Boolean)),
      ),
    [players],
  );
  // Solo registrants (not yet on a team) — offered as autocomplete when a
  // captain fills the team form, so the SAME nickname is reused (no double).
  const soloCandidates = useMemo(
    () =>
      (players ?? [])
        .filter(
          (p) =>
            p.is_valid &&
            !(p.registered_team_name ?? "").trim() &&
            !(p.team_name ?? "").trim() &&
            (p.nickname ?? "").trim(),
        )
        .map((p) => ({
          name: p.name,
          nickname: p.nickname,
          mainRole: p.main_role,
          secondaryRole: p.secondary_role ?? undefined,
          rank: p.rank,
          rankStars: p.rank_stars,
        })),
    [players],
  );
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
  const isMountedRef = useRef(true);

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

  // NOTE: `refresh()` and the 30s polling effect have been removed.
  // Reactive `useQuery` hooks above keep room/players/bracket in
  // sync over the websocket. Submission flow still calls
  // `getRoomByCode` directly for last-second validation (below).
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, [roomCode]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  const state = room ? getRoomEffectiveStatus(room, playerCount, now) : null;
  const formOpen = state?.effectiveStatus === "Open";
  const submittedLockForGuest = user ? null : submittedLock;

  if (user && profile === undefined) {
    return (
      <main className="page-shell calm flex min-h-[70vh] items-center justify-center">
        <p className="text-sm text-[var(--ink-muted)]">Cek status member dulu pak...</p>
      </main>
    );
  }
  if (user && profile === null) {
    return (
      <main className="page-shell calm flex min-h-[70vh] items-center justify-center px-4">
        <section className="soft-card max-w-md p-6 text-center">
          <p className="eyebrow">Lengkapi Profil</p>
          <h1 className="hero-display-md mt-1">Verifikasi dulu pak</h1>
          <p className="mt-3 text-sm text-[var(--ink-secondary)]">
            Isi data member dulu sebelum akses room dari akun login ini.
          </p>
          <a
            href={`/complete-profile?redirectTo=${encodeURIComponent(`/room/${roomCode}`)}`}
            className="soft-button-primary mt-5 inline-flex justify-center"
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
      <main className="page-shell calm flex min-h-[70vh] items-center justify-center px-4">
        <section className="soft-card max-w-md p-6 text-center">
          <p className="eyebrow">Verifikasi Member</p>
          <h1 className="hero-display-md mt-1">
            {status === "needs_update"
              ? "Update Data Member"
              : status === "pending_review"
                ? "Pending Review"
                : "Akses Belum Dibuka"}
          </h1>
          <p className="mt-3 text-sm text-[var(--ink-secondary)]">
            {status === "needs_update"
              ? "Update data member dulu, pak. Kita butuh data terbaru buat verifikasi admin dan map penyebaran member."
              : "Data lu sudah masuk, pak. Admin PLP akan review dulu sebelum akses room dan fitur member dibuka."}
          </p>
          <a href="/profile" className="soft-button-primary mt-5 inline-flex justify-center">
            {status === "needs_update" ? "Update Data Member" : "Buka Profil"}
          </a>
        </section>
      </main>
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formOpen || !room) return;
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = "Nama belum diisi.";
    if (!form.nickname.trim()) next.nickname = "Nickname ML belum diisi.";
    if (!form.main_role) next.main_role = "Pilih role utama dulu.";
    if (!form.rank) next.rank = "Pilih rank dulu.";
    if (!form.status) next.status = "Pilih status dulu.";
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }

    setSubmitting(true);
    try {
      // Re-check before insert to reduce race / stale-tab cases.
      const fresh = await getRoomByCode(roomCode);
      if (!fresh) {
        toast.error("Room mabar tidak ditemukan.");
        setSubmitting(false);
        return;
      }
      const cnt = await countValidPlayersByRoom(roomCode);
      const freshState = getRoomEffectiveStatus(fresh, cnt, new Date());
      if (freshState.effectiveStatus === "Closed") {
        // Reactive useQuery already keeps `room` and `playerCount`
        // fresh; just nudge `now` so the closing-time math
        // re-evaluates synchronously here.
        setNow(new Date());
        toast.error(freshState.message);
        setSubmitting(false);
        return;
      }
      await insertPlayerToRoom(roomCode, {
        name: form.name.trim(),
        nickname: form.nickname.trim(),
        main_role: form.main_role as Role,
        secondary_role: (form.secondary_role || null) as Role | null,
        rank: form.rank as Rank,
        status: form.status as Status,
        mood: form.mood ? (form.mood as Mood) : undefined,
      });
      const lock: SubmissionLock = {
        roomId: fresh.id,
        roomCode: fresh.roomCode,
        roomCreatedAt: fresh.createdAt,
        name: form.name.trim(),
        nickname: form.nickname.trim(),
        submittedAt: Date.now(),
      };
      if (typeof window !== "undefined") {
        writeSubmissionLock(roomCode, fresh.id, lock, window.localStorage);
      }
      setForm(initial);
      setSubmittedLock(lock);
      // Reactive useQuery will deliver the post-insert player count
      // and any room status update over the websocket; no manual
      // setRoom/setPlayerCount needed.
    } catch (err) {
      const msg = extractErrorMessage(err, "Gagal kirim data.");
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PlayerBadgesProvider>
      <main className="page-shell room-v2-stage flex items-start justify-center sm:items-center">
        {/* Outer container: mobile-narrow card, scales up on tablet
         *  and desktop so the bracket + roster sections have real
         *  breathing room (vs the previous 480px lock that made every
         *  desktop view look like a phone screenshot).
         *  - Form / submitted card stay capped to ~520px below (more
         *    readable line-length for inputs).
         *  - Header / bracket / roster span the wider container. */}
        <div className="page-frame room-v2-shell w-full max-w-[480px] md:max-w-3xl lg:max-w-5xl xl:max-w-[1120px]">
          {loading ? (
            slowLoading ? (
              <div
                className="soft-card border-dashed p-6 text-center text-sm"
                style={{ color: "var(--ink-muted)" }}
              >
                <p>Room belum kebaca dari staging.</p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-3 text-xs font-semibold text-[var(--ink-secondary)] underline-offset-2 hover:underline"
                >
                  Refresh halaman
                </button>
              </div>
            ) : (
              <div
                className="soft-card border-dashed p-6 text-center text-sm"
                style={{ color: "var(--ink-muted)" }}
              >
                Memuat room...
              </div>
            )
          ) : roomMissing || !room ? (
            <div className="soft-card p-6 text-sm sm:p-7">Room mabar tidak ditemukan.</div>
          ) : (
            <>
              <div className="room-v2-overview">
                {/* Back link to the room list. Lets users browse multiple
                 * mabar sessions without typing URLs. */}
                <Link
                  to="/jadwal"
                  className="mb-4 inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                >
                  ← Kembali ke daftar room
                </Link>
                {room.ogImageUrl && (
                  <div className="room-v2-cover relative mb-6 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] shadow-[0_4px_16px_rgba(15,23,42,0.08)] ring-1 ring-black/5">
                    <img
                      src={room.ogImageUrl}
                      alt={`Banner ${room.title}`}
                      loading="eager"
                      className="block aspect-[1200/630] w-full object-cover"
                    />
                    {state && (
                      <span
                        className={
                          "absolute top-3 right-3 inline-flex items-center rounded-full border bg-white/90 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider shadow-sm backdrop-blur-sm " +
                          statusBadgeClasses(
                            deriveCardStatus(state, room.status === "Archived").kind,
                          )
                        }
                      >
                        {deriveCardStatus(state, room.status === "Archived").kind}
                      </span>
                    )}
                  </div>
                )}
                <header className="room-v2-room-header mb-6">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs uppercase tracking-[0.18em] text-[var(--ink-muted)]">
                      ROOM {room.roomCode.toUpperCase()}
                    </p>
                    {state && !room.ogImageUrl && (
                      <span
                        className={
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider " +
                          statusBadgeClasses(
                            deriveCardStatus(state, room.status === "Archived").kind,
                          )
                        }
                      >
                        {deriveCardStatus(state, room.status === "Archived").kind}
                      </span>
                    )}
                  </div>
                  <h1 className="hero-display-md mt-3">{room.title}</h1>
                  <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                    Jadwal mabar:{" "}
                    <span className="font-medium" style={{ color: "var(--ink)" }}>
                      {room.matchAt
                        ? formatRoomSchedule(room.matchAt, room.timezoneLabel)
                        : `${room.matchTime} WIB`}
                    </span>
                    .
                    {/* Secondary: viewer-local time when their TZ differs
                     *  from the organizer's. Skipped silently for legacy
                     *  rooms that only have the text matchTime field
                     *  (no absolute datetime to convert). */}
                    {viewerTz && room.matchAt && viewerTz !== (room.timezoneLabel ?? "WIB") && (
                      <>
                        <br />
                        <span className="text-xs text-[var(--ink-muted)]">
                          Waktu kamu:{" "}
                          <span className="font-medium text-[var(--ink-secondary)]">
                            {formatTimeInTz(room.matchAt, viewerTz)}
                          </span>
                        </span>
                      </>
                    )}
                    <br />
                    Form tutup:{" "}
                    <span className="font-medium" style={{ color: "var(--ink)" }}>
                      {room.registrationDeadlineAt
                        ? formatRoomSchedule(room.registrationDeadlineAt, room.timezoneLabel)
                        : `${room.registrationDeadline} WIB`}
                    </span>
                    .
                    {viewerTz &&
                      room.registrationDeadlineAt &&
                      viewerTz !== (room.timezoneLabel ?? "WIB") && (
                        <>
                          <br />
                          <span className="text-xs text-[var(--ink-muted)]">
                            Waktu kamu:{" "}
                            <span className="font-medium text-[var(--ink-secondary)]">
                              {formatTimeInTz(room.registrationDeadlineAt, viewerTz)}
                            </span>
                          </span>
                        </>
                      )}
                  </p>
                  {!loading && (
                    <p className="mt-3 text-xs text-[var(--ink-muted)]">
                      Slot terisi: {playerCount} / {room.maxPlayers}
                      {bracket?.matches.length
                        ? ` · ${bracket.matches.filter((m) => m.status !== "Bye").length} Match`
                        : ""}
                    </p>
                  )}
                </header>
              </div>

              {/* Form / submitted-card / closed-state column — capped
               *  to ~520px even on desktop so input lines stay
               *  readable (long form rows look weird at 1120px). The
               *  bracket + roster sections below span the wider
               *  outer container for real screen-real-estate use. */}
              <section className="room-v2-registration" aria-label="Pendaftaran room">
                {submittedLockForGuest ? (
                  <div className="mx-auto w-full max-w-[520px]">
                    <SubmittedConfirmationCard
                      lock={submittedLockForGuest}
                      players={players}
                      bracketReady={!!bracket?.bracket && bracket.matches.length > 0}
                      matches={bracket?.matches ?? []}
                      roomCode={roomCode}
                      roomTitle={room.title}
                    />
                  </div>
                ) : !formOpen ? (
                  // Full-width banner-style notice on desktop. Avoids a
                  // tiny "floating card" centered on a wide page-frame
                  // when the room is closed/full — admin's main message
                  // is informational, not a form.
                  <div className="soft-card p-6 text-sm sm:p-7">
                    <p style={{ color: "var(--ink-secondary)" }}>{state?.message}</p>
                    {bracket?.matches.length ? (
                      <p className="mt-2 text-xs" style={{ color: "var(--ink-muted)" }}>
                        Cek Jadwal Match dan Daftar Player di bawah.
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div className="mx-auto w-full max-w-[520px] space-y-4">
                    {/* Phase 8 — attendance check-in. Hidden when member
                    not eligible (no RSVP). Shows expected/missing/
                    present/late/absent/no_show variants. */}
                    <AttendanceCheckInCard
                      roomId={room.id}
                      matchAtMs={room.matchAt ? new Date(room.matchAt).getTime() : null}
                    />

                    {/* Add to Calendar — pre-fills Google Calendar or
                    downloads .ics. Hidden silently when room has no
                    matchAt timestamp (legacy rooms). */}
                    {room.matchAt && (
                      <div className="flex justify-end">
                        <RoomAddToCalendarButton
                          roomId={room.id}
                          event={{
                            title: `PLP — ${room.title}`,
                            startAt: new Date(room.matchAt).getTime(),
                            description: `Tournament Pak Login Pak. Form pendaftaran: ${typeof window !== "undefined" ? window.location.href : ""}`,
                            location: "Discord PLP",
                          }}
                        />
                      </div>
                    )}

                    <TournamentParticipationCard
                      room={room}
                      roomCode={roomCode}
                      matches={bracket?.matches ?? EMPTY_MATCHES}
                    />
                  </div>
                )}
              </section>

              {/* Public sections — visible to everyone (browse mode), per
               * the Google-Form-style spec. Schedule first (most urgent),
               * then the participant list (compact + collapsible so it
               * doesn't dominate mobile). */}
              <section className="room-v2-evidence" aria-label="Informasi pertandingan">
                {tournamentBracketRaw === undefined && (
                  <p className="mt-6 text-sm text-[var(--ink-muted)]">Memuat bracket…</p>
                )}
                {tournamentBracketRaw?.state === "published" && (
                  <TournamentMemberBracketSection data={tournamentBracketRaw} />
                )}
                {tournamentBracketRaw?.state === "unpublished" && (
                  <section className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
                    <h2 className="text-lg font-semibold">Bracket Tournament</h2>
                    <p className="mt-2 text-sm text-[var(--ink-muted)]">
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
                {players && (
                  <PublicParticipantList
                    players={players}
                    roomTitle={room.title}
                    roomCode={roomCode}
                    matches={bracket?.matches ?? EMPTY_MATCHES}
                  />
                )}
              </section>

              <p className="mt-6 text-center text-xs text-[var(--ink-muted)]">
                Pak Login Pak — komunitas mabar Mobile Legends.
              </p>
            </>
          )}
        </div>
      </main>
    </PlayerBadgesProvider>
  );
}

type ParticipationView = {
  isLoggedIn: boolean;
  memberProfile: {
    whatsappName: string;
    ingameNickname: string;
    mainRole: string;
    currentRank: string;
  } | null;
  participant: { isValid: boolean } | null;
  preferredTeammates: MemberPickerOption[];
  assignedTeam: string | null;
  team: TournamentTeamAssignmentView | null;
  tournamentId?: string;
  tournamentMode: "individual" | "team" | null;
  participationMode: "solo" | "party" | null;
  status: "guest" | "missing_profile" | "not_joined" | "joined" | "assigned" | "cancelled";
  canEdit: boolean;
  canLeave: boolean;
  /** Effective server-owned setting; undefined => fail-closed (solo only). */
  teamJoinEnabled?: boolean;
};

type TournamentTeamIdentityView = {
  key: string;
  name: string;
  code: string;
  accent: string;
  logoSrc: string;
};

type TournamentTeamAssignmentView = {
  tournamentId: string;
  roomId: string;
  teamId: string;
  teamName: string;
  catalogIdentity?: TournamentTeamIdentityView;
  rosterCount: number;
  teamSize: number;
  rosterReady: boolean;
  roster: Array<{ displayName: string; isCurrentMember: boolean }>;
};

type MemberPickerOption = {
  _id: string;
  ingameNickname: string;
  avatar: string | null;
  mainRole: string;
  currentRank: string;
  joinedThisTournament?: boolean;
};

function TournamentParticipationCard({
  room,
  roomCode,
  matches,
}: {
  room: Room;
  roomCode: string;
  matches: BracketMatchRow[];
}) {
  const { user, isLoaded } = useUser();
  const { openSignIn } = useClerk();
  const joinSolo = useMutation(anyApi.tournamentParticipation.joinTournamentSolo);
  const joinParty = useMutation(anyApi.tournamentParticipation.joinTournamentWithParty);
  const leaveTournament = useMutation(anyApi.tournamentParticipation.leaveTournament);

  const participation = useQuery(
    anyApi.tournamentParticipation.getMyTournamentParticipation,
    isLoaded && user
      ? {
          clerkUserId: user.id,
          roomId: room.id as never,
        }
      : "skip",
  ) as ParticipationView | undefined;
  const guestParticipation: ParticipationView = {
    isLoggedIn: false,
    memberProfile: null,
    participant: null,
    preferredTeammates: [],
    assignedTeam: null,
    team: null,
    tournamentMode: null,
    participationMode: null,
    status: "guest",
    canEdit: false,
    canLeave: false,
    teamJoinEnabled: true,
  };
  const participationView = user ? participation : guestParticipation;

  const [partyOpen, setPartyOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<"solo" | "party" | "leave" | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!participation || participation.participationMode !== "party") return;
    setSelected(participation.preferredTeammates.map((m) => m._id));
  }, [participation]);

  const options = useQuery(
    anyApi.tournamentParticipation.listMemberPickerOptions,
    isLoaded && user && partyOpen
      ? {
          clerkUserId: user.id,
          roomId: room.id as never,
          search: memberSearch.trim() || undefined,
        }
      : "skip",
  ) as MemberPickerOption[] | undefined;

  const teamLocked = participationView?.status === "assigned";
  const maxFriends = 4;
  const lifecycleExpectation = participationView?.participant
    ? { expectedActive: participationView.participant.isValid }
    : {};

  const submitSolo = async () => {
    if (!user || busyRef.current) return;
    busyRef.current = true;
    setBusy("solo");
    try {
      await joinSolo({
        clerkUserId: user.id,
        roomId: room.id as never,
        ...lifecycleExpectation,
      });
      setPartyOpen(false);
      setSelected([]);
      toast.success("Siap pak, lu masuk pool solo. Nanti tinggal tunggu pembagian team.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal masuk pool solo."));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const submitParty = async () => {
    if (!user || busyRef.current) return;
    busyRef.current = true;
    setBusy("party");
    try {
      await joinParty({
        clerkUserId: user.id,
        roomId: room.id as never,
        selectedMemberIds: selected as never,
        ...lifecycleExpectation,
      });
      setPartyOpen(false);
      toast.success("Pilihan temen mabar disimpan. Admin/system bakal coba masukin satu team.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal simpan pilihan temen."));
      // Race safety: admin may have turned team join OFF between the time
      // the member opened the picker and pressed submit. Recover the draft
      // to solo and let the reactive query refresh the effective setting.
      if (getDomainErrorCode(e) === "TEAM_JOIN_DISABLED") {
        setPartyOpen(false);
        setSelected([]);
      }
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const leave = async () => {
    if (
      !user ||
      busyRef.current ||
      !confirm("Keluar dari turney ini pak? Data lu keluar dari pool aktif.")
    ) {
      return;
    }
    busyRef.current = true;
    setBusy("leave");
    try {
      await leaveTournament({ clerkUserId: user.id, roomId: room.id as never });
      setPartyOpen(false);
      setSelected([]);
      toast.success("Lu sudah keluar dari turney ini.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal keluar dari turney."));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const toggleMember = (id: string) => {
    if (busyRef.current) return;
    setSelected((current) => {
      if (current.includes(id)) return current.filter((x) => x !== id);
      if (current.length >= maxFriends) {
        toast.warning(`Maksimal pilih ${maxFriends} temen mabar.`);
        return current;
      }
      return [...current, id];
    });
  };

  if (!isLoaded || participationView === undefined) {
    return (
      <section className="soft-card p-6 text-sm text-[var(--ink-muted)] sm:p-7">
        Memuat status turney...
      </section>
    );
  }

  if (!user || !participationView.isLoggedIn) {
    return (
      <section className="soft-card p-6 sm:p-7">
        <p className="eyebrow">Masuk Turney</p>
        <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Login dulu pak</h2>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Biar bisa ikut turney, cek jadwal, dan dapet notif match.
        </p>
        <button
          type="button"
          onClick={() => openSignIn({ fallbackRedirectUrl: `/room/${roomCode}` })}
          className="soft-button-primary mt-5"
        >
          Login dengan Gmail
        </button>
        <a
          href={`/sign-up?redirectTo=${encodeURIComponent(`/room/${roomCode}`)}`}
          className="soft-button-secondary mt-2 inline-flex w-full justify-center"
        >
          Daftar pakai email
        </a>
      </section>
    );
  }

  if (participationView.status === "missing_profile") {
    return (
      <section className="soft-card p-6 sm:p-7">
        <p className="eyebrow">Profil Member</p>
        <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Lengkapi profil dulu pak</h2>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Cukup isi data member PLP sekali aja. Habis itu ikut turney tinggal pilih cara masuk.
        </p>
        <a
          href={`/complete-profile?redirectTo=${encodeURIComponent(`/room/${roomCode}`)}`}
          className="soft-button-primary mt-5 inline-flex justify-center"
        >
          Lengkapi Profil
        </a>
      </section>
    );
  }

  if (teamLocked) {
    const teamIdentity =
      participationView.team?.catalogIdentity ??
      participationView.team?.teamName ??
      participationView.assignedTeam ??
      "Team";
    return (
      <section className="soft-card p-6 sm:p-7">
        <p className="eyebrow">Masuk Turney</p>
        <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Team Kamu</h2>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Tinggal siap-siap match pak. Kalau mau ubah, hubungi admin.
        </p>
        <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
          <div className="flex items-center gap-3">
            <TeamLogo team={teamIdentity} size="md" />
            <div>
              <p className="text-xs text-[var(--ink-muted)]">Nama Team</p>
              <p className="font-bold text-[var(--ink)]">
                {participationView.team?.teamName ?? participationView.assignedTeam}
              </p>
              {participationView.team && (
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  {participationView.team.rosterCount}/{participationView.team.teamSize} member
                </p>
              )}
            </div>
          </div>
          {participationView.team && (
            <div className="mt-4 border-t border-[var(--line)] pt-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Roster Team
              </p>
              <ul className="mt-2 space-y-1 text-sm text-[var(--ink-secondary)]">
                {participationView.team.roster.map((member) => (
                  <li key={`${member.displayName}-${member.isCurrentMember ? "me" : "member"}`}>
                    {member.displayName}
                    {member.isCurrentMember && (
                      <span className="ml-2 text-xs font-semibold text-[var(--action)]">Kamu</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <a href="#daftar-player" className="soft-button-secondary inline-flex justify-center">
            Lihat Team
          </a>
          <Link to="/jadwal" className="soft-button-primary inline-flex justify-center">
            Cek Jadwal
          </Link>
        </div>
      </section>
    );
  }

  const joined = participationView.status === "joined";
  const partyMode = joined && participationView.participationMode === "party";
  const cancelled = participationView.status === "cancelled";
  // Fail-closed: only render the Bareng Temen option when the server
  // explicitly reports team join as enabled. Legacy rooms => true;
  // a query error or missing value => solo only (no team flash).
  const teamJoinAllowed = participationView.teamJoinEnabled === true;

  return (
    <section className="soft-card p-6 sm:p-7">
      <p className="eyebrow">Masuk Turney</p>
      <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">
        {partyMode
          ? "Lu Ikut Bareng Temen"
          : joined
            ? "Lu Sudah Masuk Pool Solo"
            : "Pilih Cara Ikut Turney"}
      </h2>
      <p className="mt-2 text-sm text-[var(--ink-secondary)]">
        {partyMode
          ? "Admin/system bakal coba masukin lu bareng pilihan temen di bawah."
          : joined
            ? participationView.tournamentMode === "team" && !participationView.team
              ? "Team sedang disiapkan oleh admin."
              : "Nanti admin/system bakal assign team. Pantau jadwal dan notif turney ya pak."
            : cancelled
              ? "Lu lagi belum ikut turney ini. Mau masuk lagi?"
              : teamJoinAllowed
                ? "Mau masuk pool solo atau bareng temen mabar?"
                : "Room ini hanya membuka pendaftaran solo."}
      </p>

      {participationView.memberProfile && (
        <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm">
          <p className="font-bold text-[var(--ink)]">
            {participationView.memberProfile.ingameNickname}
          </p>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            {participationView.memberProfile.mainRole} ·{" "}
            {participationView.memberProfile.currentRank}
          </p>
        </div>
      )}

      {partyMode && participationView.preferredTeammates.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Temen pilihan
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {participationView.preferredTeammates.map((m) => (
              <span
                key={m._id}
                className="rounded-full border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-1 text-xs font-semibold text-[var(--ink-secondary)]"
              >
                {m.ingameNickname}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className={teamJoinAllowed ? "mt-5 grid gap-2 sm:grid-cols-2" : "mt-5"}>
        <button
          type="button"
          onClick={submitSolo}
          disabled={busy !== null}
          className={joined && !partyMode ? "soft-button-secondary" : "soft-button-primary"}
        >
          {busy === "solo" ? "Nyimpen..." : partyMode ? "Ubah Jadi Solo" : "Ikut Solo"}
        </button>
        {teamJoinAllowed && (
          <button
            type="button"
            onClick={() => setPartyOpen((v) => !v)}
            disabled={busy !== null}
            className="soft-button-secondary"
          >
            {partyMode ? "Edit Temen" : joined ? "Ubah Jadi Bareng Temen" : "Bareng Temen"}
          </button>
        )}
      </div>

      {partyOpen && (
        <div className="mt-5 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
          <h3 className="font-bold text-[var(--ink)]">Pilih Temen Mabar</h3>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            Maksimal pilih 4 orang. Nanti admin/system bakal coba masukin satu team.
          </p>
          <input
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            placeholder="Cari nickname atau nama..."
            className="soft-input mt-3 w-full"
          />
          <div className="mt-3 max-h-72 space-y-2 overflow-auto pr-1">
            {options === undefined ? (
              <p className="py-4 text-center text-sm text-[var(--ink-muted)]">Memuat member...</p>
            ) : options.length === 0 ? (
              <p className="py-4 text-center text-sm text-[var(--ink-muted)]">
                Belum ada member lain yang bisa dipilih.
              </p>
            ) : (
              options.map((m) => {
                const active = selected.includes(m._id);
                const unavailable = m.joinedThisTournament === true && !active;
                return (
                  <button
                    key={m._id}
                    type="button"
                    onClick={() => toggleMember(m._id)}
                    disabled={busy !== null || unavailable}
                    className={
                      "flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 " +
                      (active
                        ? "border-[var(--action)] bg-[var(--action)]/10"
                        : "border-[var(--line)] bg-white/60 hover:bg-white")
                    }
                  >
                    <span>
                      <span className="block text-sm font-bold text-[var(--ink)]">
                        {m.ingameNickname}
                      </span>
                      <span className="block text-xs text-[var(--ink-muted)]">
                        {m.mainRole} · {m.currentRank}
                        {m.joinedThisTournament ? " · sudah ikut" : " · prefer"}
                      </span>
                    </span>
                    <span
                      className={
                        "grid h-5 w-5 place-items-center rounded-full border text-[11px] font-bold " +
                        (active
                          ? "border-[var(--action)] bg-[var(--action)] text-white"
                          : "border-[var(--line-strong)] text-transparent")
                      }
                    >
                      ✓
                    </span>
                  </button>
                );
              })
            )}
          </div>
          <button
            type="button"
            onClick={submitParty}
            disabled={busy !== null || selected.length === 0}
            className="soft-button-primary mt-4 w-full disabled:opacity-50"
          >
            {busy === "party" ? "Nyimpen..." : "Simpan Pilihan"}
          </button>
        </div>
      )}

      {joined && (
        <button
          type="button"
          onClick={leave}
          disabled={busy !== null}
          className="soft-button-destructive mt-4"
        >
          {busy === "leave" ? "Keluar..." : "Keluar dari Turney"}
        </button>
      )}

      {!joined && !cancelled && (
        <p className="mt-4 text-xs text-[var(--ink-muted)]">
          Pilihan ini buat bantu admin/system bagi team. Masih bisa diubah sebelum team dikunci.
        </p>
      )}
      {matches.length > 0 && (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          Jadwal match sudah tersedia di bawah.
        </p>
      )}
    </section>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold" style={{ color: "var(--ink)" }}>
        {label}
      </span>
      {children}
      {error && <span className="mt-1 block text-xs text-destructive">{error}</span>}
    </label>
  );
}

// ============================================================================
// Public-only display sections — participant list + matchup/bracket.
//
// Rendered on the public room page when:
//   - registration is closed (any reason), OR
//   - the current device has already submitted (user wants to see who else
//     is in / which matchups are scheduled).
//
// Data shown is read straight from Convex — never invented. Sections hide
// gracefully when the underlying data does not exist yet.
//
// What we intentionally DO NOT show: per-player team assignment / "Hasil
// Split Team" rows. That mapping is computed client-side in the admin
// dashboard and is not persisted. The bracket section below is the
// authoritative public source for which teams will play, since
// `bracketMatches` IS persisted in Convex.
// ============================================================================

function SubmittedConfirmationCard({
  lock,
  players,
  bracketReady,
  matches,
  roomCode,
  roomTitle,
}: {
  lock: SubmissionLock;
  players: Player[] | null;
  bracketReady: boolean;
  /** Bracket matches — used to find the user's opponent team for the
   *  Share My Team button. Empty array when bracket isn't generated. */
  matches: BracketMatchRow[];
  roomCode: string;
  /** Room title — surfaced on the downloadable share card. */
  roomTitle: string;
}) {
  // Lookup the user's Convex player row by lock nickname
  // (case-insensitive). Lock + Convex are independent sources of truth;
  // we prefer the Convex row when present so post-split state (team +
  // assigned role) is visible.
  const me = players?.find((p) => p.nickname.toLowerCase() === lock.nickname.toLowerCase()) ?? null;
  const vm: ConfirmationViewModel = derivePersonalConfirmation(me, players ?? [], lock.nickname);

  // Tail message — what the user should do next. Derived from the
  // confirmation state and from whether a bracket exists yet.
  let tail: string;
  if (vm.kind === "HasTeam") {
    tail = bracketReady ? "Cek Jadwal Match di bawah." : "Menunggu admin generate match schedule.";
  } else if (vm.kind === "Cadangan") {
    tail = "Tunggu info admin kalau ada slot tambahan.";
  } else if (vm.kind === "Waiting") {
    tail = "Cek lagi setelah admin generate team.";
  } else {
    tail = bracketReady ? "Cek Jadwal Match di bawah." : "Menunggu admin melakukan split team.";
  }

  return (
    <div className="soft-card p-6 text-sm sm:p-7">
      {/* Top: title */}
      <p className="font-semibold" style={{ color: "var(--ink)" }}>
        Data kamu sudah masuk list mabar.
      </p>

      {/* Middle: logo column (HasTeam only) + user info block.
       * Grid keeps logo and text aligned; min-w-0 on the text cell
       * lets long team names wrap inside their column without
       * pushing the logo off-axis. */}
      <div
        className={
          vm.kind === "HasTeam"
            ? "mt-4 grid grid-cols-[80px_minmax(0,1fr)] items-start gap-4 sm:gap-5"
            : "mt-4"
        }
      >
        {vm.kind === "HasTeam" && <TeamLogo team={vm.teamName} size="xl" />}
        <div className="min-w-0">
          <p
            className="text-base font-semibold"
            style={{ color: "var(--ink)", overflowWrap: "anywhere" }}
          >
            {vm.nickname}
          </p>
          <div className="mt-1">
            <PlayerBadgeChip nickname={vm.nickname} />
          </div>
          {vm.kind === "HasTeam" && (
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-[var(--ink-muted)]">Team:</dt>
                <dd
                  className="font-semibold text-[var(--ink)]"
                  style={{ overflowWrap: "anywhere" }}
                >
                  {vm.teamName}
                </dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-[var(--ink-muted)]">Role final:</dt>
                <dd className="font-semibold text-[var(--ink)]">{vm.finalRole}</dd>
              </div>
            </dl>
          )}
          {vm.kind === "Cadangan" && (
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-[var(--ink-muted)]">Status:</dt>
                <dd className="font-semibold text-[var(--ink)]">Cadangan</dd>
              </div>
              {vm.preferRoles && (
                <div className="flex flex-wrap gap-x-2">
                  <dt className="text-[var(--ink-muted)]">Prefer role:</dt>
                  <dd className="font-medium text-[var(--ink)]">{vm.preferRoles}</dd>
                </div>
              )}
            </dl>
          )}
          {vm.kind === "Waiting" && (
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-[var(--ink-muted)]">Status:</dt>
                <dd className="font-semibold text-[var(--ink)]">Menunggu admin split team</dd>
              </div>
              {vm.preferRoles && (
                <div className="flex flex-wrap gap-x-2">
                  <dt className="text-[var(--ink-muted)]">Prefer role:</dt>
                  <dd className="font-medium text-[var(--ink)]">{vm.preferRoles}</dd>
                </div>
              )}
            </dl>
          )}
          {/* Generic state shows just the nickname — no info block. */}
        </div>
      </div>

      {/* Bottom: helper / what's next. */}
      <p className="mt-4 text-xs" style={{ color: "var(--ink-muted)" }}>
        {tail}
      </p>

      {/* Share My Team — only when the user has an active team
       * assignment AND the bracket is generated. Cadangan / Waiting /
       * Generic states never see this action. */}
      {vm.kind === "HasTeam" && (
        <ShareMyTeamButton
          nickname={vm.nickname}
          teamName={vm.teamName}
          finalRole={vm.finalRole}
          mood={me?.mood ?? ""}
          matches={matches}
          roomCode={roomCode}
          roomTitle={roomTitle}
          quote={getPlayerCardQuote({
            // Stable seed: roomCode is the slug, persisted per room,
            // so every reload picks the same shuffled-quote slot.
            roomId: roomCode,
            playerId: me?.id ?? "",
            nickname: vm.nickname,
            // Role priority: assigned (post-Split) > main > secondary
            // → role-pooled quote. Falls through to Flex when empty.
            assignedRole: me?.assigned_role ?? "",
            mainRole: me?.main_role ?? "",
            secondaryRole: me?.secondary_role ?? "",
            // Pass the full roster so the helper can give every
            // player in the room a UNIQUE quote within their role
            // pool (when same-role siblings ≤ pool size).
            allPlayerIds: (players ?? []).map((p) => p.id),
          })}
          matchResult={derivePlayerMatchResult({
            playerId: me?.id ?? "",
            playerTeamName: vm.teamName,
            playerStatus: me?.status ?? "Ready",
            matches,
            resolveCode: (n) => (n ? findBrandedTeamByName(n).code : ""),
          })}
        />
      )}
    </div>
  );
}

function ShareMyTeamButton({
  nickname,
  teamName,
  finalRole,
  mood,
  matches,
  roomCode,
  roomTitle,
  quote,
  matchResult,
}: {
  nickname: string;
  teamName: string;
  finalRole: string;
  /** Optional. Empty / undefined hides the Mood chip on the card. */
  mood?: string;
  matches: BracketMatchRow[];
  roomCode: string;
  roomTitle: string;
  /** Pre-resolved by the parent so the same player gets the same
   *  quote across the share text + the downloadable card. */
  quote: string;
  /** Player Card Result Mode (Phase 4). When status === 'finished'
   *  the share card switches to HASIL MATCH layout with WIN/LOSE +
   *  score + optional MVP. Otherwise the original MISI block stays. */
  matchResult: PlayerMatchResult;
}) {
  // Hidden share card — only mounted when 'downloading' is true so
  // the public room page stays light. After capture we unmount it.
  const [downloading, setDownloading] = useState(false);
  const [cardData, setCardData] = useState<PlayerShareCardData | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const logoRef = useRef<HTMLImageElement | null>(null);
  const opponentLogoRef = useRef<HTMLImageElement | null>(null);

  // Resolve branded code + opponent code at click time so we can use
  // the latest data without re-rendering on every parent render.
  async function onCopy() {
    const me = findBrandedTeamByName(teamName);
    const opponentName = findOpponentTeamName(teamName, matches);
    const opponentCode = opponentName ? findBrandedTeamByName(opponentName).code : null;
    const text = buildShareText({
      nickname,
      teamName,
      teamCode: me.code,
      role: finalRole,
      opponentCode,
      quote,
      roomUrl:
        typeof window !== "undefined"
          ? `${window.location.origin}/room/${roomCode}`
          : `/room/${roomCode}`,
    });
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        toast.success("Share text berhasil dicopy. Siap ditempel ke WhatsApp.");
        return;
      }
      throw new Error("clipboard unavailable");
    } catch {
      toast.error("Gagal copy otomatis, coba salin manual.");
    }
  }

  async function onDownload() {
    if (downloading) return;
    setDownloading(true);
    try {
      const branded = findBrandedTeamByName(teamName);
      const opponentName = findOpponentTeamName(teamName, matches);
      const opponentBranded = opponentName ? findBrandedTeamByName(opponentName) : null;
      const opponentCode = opponentBranded ? opponentBranded.code : null;
      const role = (finalRole || "").trim() || "Flex";
      setCardData({
        nickname,
        teamName,
        teamCode: branded.code,
        finalRole: role,
        branded,
        opponentBranded,
        opponentCode,
        quote,
        roomTitle,
        mood: mood || undefined,
        specialFlavor: getSpecialPlayerFlavor(nickname),
        matchResult: {
          status: matchResult.status,
          result: matchResult.result,
          scoreLabel: matchResult.scoreLabel,
          isMvp: matchResult.isMvp,
        },
      });
      // Wait two animation frames so React commits the hidden card
      // BEFORE we try to read it. Then wait for BOTH logos to fully
      // decode (or fall back to their onError state).
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      const waitForImg = (img: HTMLImageElement | null) =>
        new Promise<void>((r) => {
          if (!img || img.complete) return r();
          const done = () => {
            img.removeEventListener("load", done);
            img.removeEventListener("error", done);
            r();
          };
          img.addEventListener("load", done);
          img.addEventListener("error", done);
        });
      await Promise.all([waitForImg(logoRef.current), waitForImg(opponentLogoRef.current)]);
      if (!cardRef.current) throw new Error("card not mounted");
      // Dynamic import — keeps html-to-image out of the initial
      // bundle for users who never click Download.
      const htmlToImage = await import("html-to-image");
      const dataUrl = await htmlToImage.toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 1,
      });
      const filename = buildShareCardFilename({ nickname, teamName });
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success("Card berhasil di-download.");
    } catch {
      toast.error("Gagal membuat card, coba lagi.");
    } finally {
      setCardData(null);
      setDownloading(false);
    }
  }

  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <button
        type="button"
        onClick={onCopy}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-frame)]"
      >
        Share team gue
      </button>
      <button
        type="button"
        onClick={onDownload}
        disabled={downloading}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-frame)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {downloading ? "Membuat card..." : "Download card"}
      </button>
      {/* Offscreen mount for the export. Position absolute -9999px
       * so the card never affects scroll height or visible layout
       * even mid-render. */}
      {cardData && (
        <div
          aria-hidden
          style={{
            position: "fixed",
            left: -10000,
            top: -10000,
            pointerEvents: "none",
          }}
        >
          <PlayerShareCard
            data={cardData}
            imgRef={cardRef}
            logoRef={logoRef}
            opponentLogoRef={opponentLogoRef}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Find the opposing team name for `myTeamName` in the current
 * bracket. Looks across all rounds and statuses; returns the first
 * non-bye match where this team plays. Returns null if the team has
 * no scheduled match yet (e.g. bracket not generated, or team is
 * waiting for a previous round to finish).
 */
function findOpponentTeamName(myTeamName: string, matches: BracketMatchRow[]): string | null {
  for (const m of matches) {
    if (m.status === "Bye") continue;
    if (m.teamAName === myTeamName && m.teamBName) return m.teamBName;
    if (m.teamBName === myTeamName && m.teamAName) return m.teamAName;
  }
  return null;
}

function PublicParticipantListImpl({
  players,
  roomTitle,
  roomCode,
  matches,
}: {
  players: Player[];
  /** Pass-through for the per-team Copy lineup pill. */
  roomTitle: string;
  roomCode: string;
  matches: BracketMatchRow[];
}) {
  // Group by team. When at least one player has a team_name, render the
  // grouped layout (one card per team + Belum Dibagi Team at the end).
  // Otherwise fall back to the compact flat list.
  const groups = useMemo(() => {
    const byTeam = new Map<string, Player[]>();
    const unassigned: Player[] = [];
    for (const p of players) {
      // Hide Batal/No-show from the public Daftar Player. Admin
      // still sees them on the dashboard.
      if (isExcludedFromActive(p.status)) continue;
      if (p.team_name) {
        const arr = byTeam.get(p.team_name);
        if (arr) arr.push(p);
        else byTeam.set(p.team_name, [p]);
      } else {
        unassigned.push(p);
      }
    }
    const teamGroups = [...byTeam.entries()]
      .map(([teamName, list]) => ({
        teamName,
        branded: findBrandedTeamByName(teamName),
        players: list,
      }))
      .sort((a, b) => {
        // Sort branded teams by their canonical index; unknown names
        // (synthesized index 0) drop to the bottom.
        const ai = a.branded.index || 9999;
        const bi = b.branded.index || 9999;
        return ai - bi;
      });
    return { teamGroups, unassigned };
  }, [players]);

  if (players.length === 0) {
    return <div className="soft-card-empty mt-6">Belum ada player yang masuk list.</div>;
  }

  const hasTeams = groups.teamGroups.length > 0;

  return (
    <section id="daftar-player" className="mt-6">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-[var(--ink)]">Daftar Player</h2>
        <span className="text-xs text-[var(--ink-muted)]">{players.length} player</span>
      </div>

      {hasTeams ? (
        <PublicTeamGroupAccordion
          teamGroups={groups.teamGroups}
          unassigned={groups.unassigned}
          roomTitle={roomTitle}
          roomCode={roomCode}
          matches={matches}
        />
      ) : (
        <PublicFlatPlayerList players={players} />
      )}
    </section>
  );
}

/**
 * Accordion of team summary rows. Default state on every render is
 * "all collapsed" — the only DOM rendered for a non-expanded team is
 * its header (logo + name + count + Lihat affordance), so a 21-player
 * roster never balloons the page until the user explicitly taps a
 * team. Single-open behavior on every viewport — same UX rules apply
 * to mobile and desktop. The accordion state is held here so it
 * persists across re-renders but is dropped on unmount.
 */
function PublicTeamGroupAccordion({
  teamGroups,
  unassigned,
  roomTitle,
  roomCode,
  matches,
}: {
  teamGroups: Array<{ teamName: string; players: Player[] }>;
  unassigned: Player[];
  /** Pass-through for the per-team Copy lineup pill. */
  roomTitle: string;
  roomCode: string;
  matches: BracketMatchRow[];
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const onToggle = useCallback((id: string) => {
    setExpandedId((curr) => nextExpandedId(curr, id));
  }, []);

  return (
    <div className="soft-card-flat mt-3 divide-y divide-[var(--line)]">
      {teamGroups.map((g) => {
        const id = `team:${g.teamName}`;
        return (
          <PublicTeamGroupCard
            key={id}
            teamName={g.teamName}
            players={g.players}
            expanded={expandedId === id}
            onToggle={() => onToggle(id)}
            roomCode={roomCode}
            onCopyLineup={() => {
              copyTeamLineup({
                teamName: g.teamName,
                players: g.players,
                roomTitle,
                roomCode,
                matches,
              });
            }}
          />
        );
      })}
      {unassigned.length > 0 && (
        <PublicTeamGroupCard
          key="unassigned"
          teamName="Belum Dibagi Team"
          players={unassigned}
          expanded={expandedId === "unassigned"}
          onToggle={() => onToggle("unassigned")}
          unassigned
        />
      )}
    </div>
  );
}

/**
 * Resolve branded code + opponent + room URL, build the lineup share
 * text, copy to clipboard, and toast the result. Pure side-effect
 * wrapper — the actual text formatting is in
 * `src/lib/share-team-lineup.ts` (12 specs).
 */
async function copyTeamLineup({
  teamName,
  players,
  roomTitle,
  roomCode,
  matches,
}: {
  teamName: string;
  players: Player[];
  roomTitle: string;
  roomCode: string;
  matches: BracketMatchRow[];
}) {
  const me = findBrandedTeamByName(teamName);
  const opponentName = findOpponentTeamName(teamName, matches);
  const opponentCode = opponentName ? findBrandedTeamByName(opponentName).code : null;
  const text = buildTeamLineupShareText({
    roomTitle,
    teamName,
    teamCode: me.code,
    players,
    opponentCode,
    roomUrl:
      typeof window !== "undefined"
        ? `${window.location.origin}/room/${roomCode}`
        : `/room/${roomCode}`,
  });
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      toast.success("Lineup berhasil dicopy. Siap ditempel ke WhatsApp.");
      return;
    }
    throw new Error("clipboard unavailable");
  } catch {
    toast.error("Gagal copy otomatis, coba salin manual.");
  }
}

function PublicTeamGroupCard({
  teamName,
  players,
  expanded,
  onToggle,
  unassigned = false,
  onCopyLineup,
  roomCode,
}: {
  teamName: string;
  players: Player[];
  expanded: boolean;
  onToggle: () => void;
  unassigned?: boolean;
  /** When set AND team has players, render the 'Copy lineup' pill.
   *  Caller is the parent accordion, which has opponent + room data. */
  onCopyLineup?: () => void;
  /** Enables the "team page" link for real teams. */
  roomCode?: string;
}) {
  // Copy-lineup pill is shown only on real teams (not 'Belum Dibagi
  // Team'), only when the team has at least one player. Hidden for
  // Cadangan / unassigned per spec.
  const showCopyLineup = !unassigned && onCopyLineup !== undefined && players.length > 0;
  return (
    <div>
      {/* Header row: toggle button + meta + (optional) copy pill,
       * all as SIBLING flex children. The toggle is a single button
       * spanning the title block; the pill is its own button next
       * to it — never nested, never absolute-positioned. Avoids the
       * old bug where the pill (positioned absolute against a
       * wrapper that grew to include the expanded roster) ended up
       * floating in the middle of the player list when the team
       * was expanded. */}
      <div className="flex items-center gap-2 px-2 py-1 sm:gap-3 sm:px-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-[var(--surface-frame)]"
        >
          <span className="flex min-w-0 items-center gap-3">
            {unassigned ? (
              <span className="text-sm font-semibold text-[var(--ink)]">{teamName}</span>
            ) : (
              <TeamBadge team={teamName} size="md" />
            )}
          </span>
          <span className="flex shrink-0 items-center gap-3">
            <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
              {players.length} player
            </span>
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">
              {expanded ? "Tutup" : "Lihat"}
            </span>
          </span>
        </button>
        {showCopyLineup && (
          <button
            type="button"
            onClick={onCopyLineup}
            className="shrink-0 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-frame)]"
          >
            Copy lineup
          </button>
        )}
      </div>
      {/* Roster rows render ONLY when this team is expanded — closed
       * teams stay DOM-light, which is the whole point of this UX
       * change (page no longer balloons on mobile). */}
      {expanded && (
        <div className="px-3 pb-3">
          <ul className="space-y-1.5">
            {players.map((p) => (
              <PlayerCompactRow key={p.id} player={p} />
            ))}
          </ul>
          {!unassigned && roomCode && (
            <Link
              to="/team/$roomCode/$teamSlug"
              params={{ roomCode, teamSlug: teamName }}
              className="mt-2 inline-flex text-xs font-semibold text-[var(--ink-secondary)] underline-offset-2 hover:underline"
            >
              Lihat halaman tim →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function PublicFlatPlayerList({ players }: { players: Player[] }) {
  const PREVIEW_COUNT = 5;
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? players : players.slice(0, PREVIEW_COUNT);
  const hasMore = players.length > PREVIEW_COUNT;
  return (
    <>
      <ul className="mt-3 space-y-1.5">
        {visible.map((p) => (
          <PlayerCompactRow key={p.id} player={p} />
        ))}
      </ul>
      {hasMore && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="soft-button-secondary mt-3 w-full"
        >
          {showAll
            ? "Sembunyikan daftar"
            : `Lihat ${players.length - PREVIEW_COUNT} player lainnya`}
        </button>
      )}
    </>
  );
}

function PlayerCompactRow({ player }: { player: Player }) {
  // Spec change: in-game nickname is the primary identity (mabar
  // matters more than registration name), name + assigned-role from
  // Split Team is the secondary line. See `player-display.ts` for the
  // priority ladder + tests.
  const primary = getDisplayName(player);
  const secondary = getDisplaySecondary(player);
  const topBadge = topBadgeOf(usePlayerBadgesFor(player.nickname));
  return (
    <li
      className={
        "rounded-lg border bg-[var(--surface-frame)] px-3 py-2 " +
        (topBadge
          ? BADGE_STYLE[topBadge.tier].ring +
            " border-transparent " +
            BADGE_STYLE[topBadge.tier].glow
          : "border-[var(--line)]")
      }
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)]">
            <span className="truncate">{primary}</span>
            <PlayerBadgeChip nickname={player.nickname} size="xs" />
          </div>
          {secondary && <div className="truncate text-xs text-[var(--ink-muted)]">{secondary}</div>}
        </div>
        <span className="shrink-0 text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
          {player.rank}
          {!player.is_valid && <span className="ml-1 text-destructive">· Invalid</span>}
        </span>
      </div>
    </li>
  );
}

function TournamentMemberBracketSection({ data }: { data: MemberTournamentBracket }) {
  const stages = [...data.stages].sort((a, b) => a.order - b.order);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const stage =
    stages.find((candidate) => candidate._id === selectedStageId) ??
    stages.find((candidate) => candidate._id === data.tournament.activeStageId) ??
    stages[0];
  if (!stage) {
    return (
      <section className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <h2 className="text-lg font-semibold">Bracket Tournament</h2>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">Bracket tidak tersedia.</p>
      </section>
    );
  }
  const matches = data.matches.filter((match) => match.stageId === stage._id);
  const participantNames = new Map(
    data.participants.map((participant) => [participant._id, participant.displayName]),
  );
  const participantIdentities = new Map(
    data.participants.map((participant) => [participant._id, participant.teamIdentity]),
  );
  const participantById = new Map(
    data.participants.map((participant) => [participant._id, participant]),
  );
  const participantLabel = (participantId?: string | null) => {
    const participant = participantId ? participantById.get(participantId) : undefined;
    const displayName = participant?.displayName ?? "TBD / BYE";
    if (data.tournament.participantMode !== "team" || !participant) {
      return <span className="truncate">{displayName}</span>;
    }
    return (
      <span className="flex min-w-0 items-center gap-2">
        <TeamLogo team={participant.teamIdentity ?? displayName} size="sm" />
        <span className="truncate">{displayName}</span>
      </span>
    );
  };
  const bracketRows = tournamentMatchesToBracketRows(
    matches,
    participantNames,
    participantIdentities,
  );
  const participantIdsByMatchId = new Map(
    matches.map((match) => [match._id, { a: match.participantAId, b: match.participantBId }]),
  );
  const players = tournamentParticipantsToPlayers(data.participants);
  const elimination = stage.type === "single_elimination" || stage.type === "double_elimination";

  return (
    <section className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Bracket Tournament</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {data.tournament.name} · {stage.name} ·{" "}
            {stage.status === "published" ? "Upcoming" : stage.status}
          </p>
        </div>
        {stages.length > 1 && (
          <div className="flex flex-wrap gap-2" aria-label="Pilih stage bracket">
            {stages.map((candidate) => (
              <button
                key={candidate._id}
                type="button"
                className="soft-button-secondary px-3 py-2 text-xs"
                aria-pressed={candidate._id === stage._id}
                onClick={() => setSelectedStageId(candidate._id)}
              >
                {candidate.name}
              </button>
            ))}
          </div>
        )}
      </div>
      {matches.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Bracket tidak tersedia.</p>
      ) : elimination ? (
        <div className="mt-4">
          <BracketBoardView
            matches={bracketRows}
            players={players}
            mode="public"
            entryType={data.tournament.participantMode}
          />
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {bracketRows.map((match) => {
            const participantIds = participantIdsByMatchId.get(match._id);
            return (
              <article
                key={match._id}
                className="rounded-xl border border-[var(--line)] p-3 text-sm"
              >
                <p className="text-xs text-[var(--ink-muted)]">
                  Round {match.round} · Match {match.matchNumber} · {match.status}
                </p>
                <div className="mt-2 grid grid-cols-[minmax(0,1fr)_32px] gap-2">
                  {participantLabel(participantIds?.a)}
                  <strong className="text-right">{match.teamAScore ?? "—"}</strong>
                  {participantLabel(participantIds?.b)}
                  <strong className="text-right">{match.teamBScore ?? "—"}</strong>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function PublicBracketSectionImpl({
  bracket,
  matches,
  standings,
  players,
  roomTitle,
  roomCode,
  winnerPhotoLandscapeUrl,
  winnerPhotoPortraitUrl,
  roomMatchAt,
  roomTz,
}: {
  bracket: BracketRow | null;
  matches: BracketMatchRow[];
  standings: RoundRobinStandingRow[];
  players: Player[];
  roomTitle: string;
  roomCode: string;
  winnerPhotoLandscapeUrl?: string | null;
  winnerPhotoPortraitUrl?: string | null;
  roomMatchAt?: string;
  roomTz?: string;
}) {
  const [openMatchId, setOpenMatchId] = useState<string | null>(null);
  // Selected team for the lineup sheet — same UX as /admin/bracket
  // and /room/:code/bracket. Tap any team name in the bracket
  // (regardless of view mode) to open the bottom sheet with the
  // mains + reserves roster.
  const [lineupTeam, setLineupTeam] = useState<string | null>(null);
  // Public Board / List toggle. Board for true tournament brackets
  // (column layout + connectors); List for casual single-round data
  // (legacy fallback) and for users who prefer the linear schedule.
  const [viewMode, setViewMode] = useState<"board" | "list">("board");

  // Pre-group players by team_name once. Without this we were running
  // O(matches × players) filters on every render — visibly janky on
  // mobile when the user tapped a match. Now each accordion open is an
  // O(1) Map lookup.
  const rostersByTeam = useMemo(() => {
    const map = new Map<string, Player[]>();
    for (const p of players) {
      if (!p.team_name) continue;
      // Exclude Batal / No-show from the active match roster. The
      // record is preserved (admin sees them), but the public
      // panel shows the active 5v5 only.
      if (isExcludedFromActive(p.status)) continue;
      const key = p.team_name.toLowerCase();
      const arr = map.get(key);
      if (arr) {
        arr.push(p);
      } else {
        map.set(key, [p]);
      }
    }
    return map;
  }, [players]);

  const rosterFor = useCallback(
    (teamName: string | undefined): Player[] => {
      if (!teamName) return [];
      return rostersByTeam.get(teamName.toLowerCase()) ?? [];
    },
    [rostersByTeam],
  );

  // Group matches by round once. Same memo prevents re-grouping on every
  // open/close click.
  const grouped = useMemo(() => groupByRound(matches), [matches]);
  const totalRounds = useMemo(
    () => (grouped.size === 0 ? 0 : Math.max(...grouped.keys())),
    [grouped],
  );

  // Legacy data → list view is more useful (no progression to draw).
  // Memoised so the effect below stabilises and doesn't loop.
  const legacy = useMemo(() => isLegacyBracket(matches), [matches]);
  const tournamentFormat = getTournamentFormat(bracket);
  const isDE = tournamentFormat === "double_elimination";
  const isRoundRobin = tournamentFormat === "round_robin";
  // One-time switch: if the bracket is legacy, flip the toggle to
  // List so the default render is the existing card schedule. Admin
  // can still flip to Board (will show the legacy warning banner).
  useEffect(() => {
    if (legacy) setViewMode("list");
  }, [legacy]);

  // Decide what the public should see for this bracket. The state machine
  // collapses the (status × matches × championTeamName) cross-product into
  // a single tagged union — see `bracket-public-display.ts` for the full
  // transition table & tests.
  const publicDisplay: BracketPublicDisplay = useMemo(
    () => computeBracketPublicDisplay(bracket, matches),
    [bracket, matches],
  );

  if (publicDisplay.kind === "hidden") return null;
  // Type-narrowing belt-and-braces: the state machine only returns a
  // non-hidden kind when both `bracket` and `matches` are populated.
  // The extra runtime check exists purely so TypeScript narrows
  // `bracket` from `BracketRow | null` to `BracketRow` for the rest
  // of the render — same outcome, no behavioural change.
  if (!bracket) return null;
  const isDraftPublic = publicDisplay.kind === "draft";

  async function onCopySchedule() {
    const text = buildMatchScheduleText({
      roomTitle,
      roomUrl:
        typeof window !== "undefined"
          ? `${window.location.origin}/room/${roomCode}`
          : `/room/${roomCode}`,
      matches,
      resolveCode: (name) => (name ? findBrandedTeamByName(name).code : ""),
    });
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        toast.success("Jadwal match berhasil dicopy.");
        return;
      }
      throw new Error("clipboard unavailable");
    } catch {
      toast.error("Gagal copy otomatis, coba salin manual.");
    }
  }

  return (
    <section className="mt-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-[var(--ink)]">
          Jadwal Match
          {isDraftPublic && (
            <span className="ml-2 inline-flex items-center rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-2 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Belum dimulai
            </span>
          )}
        </h2>
        <button
          type="button"
          onClick={onCopySchedule}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-frame)]"
        >
          Copy jadwal
        </button>
      </div>
      {isDraftPublic && publicDisplay.kind === "draft" && (
        <p className="mt-2 rounded-[10px] border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
          {publicDisplay.message}
        </p>
      )}
      {/* Board / List toggle. Two-button pill, NOT a native select.
       *  Board is the default for true tournament data; List is the
       *  default + only useful view for legacy single-round data. */}
      {!legacy && !isRoundRobin && (
        <div
          role="tablist"
          aria-label="Tampilan jadwal"
          className="mt-3 inline-flex rounded-full border border-[color:var(--line-strong)] bg-[var(--surface)] p-0.5 text-xs font-semibold"
        >
          <button
            role="tab"
            type="button"
            aria-selected={viewMode === "board"}
            onClick={() => setViewMode("board")}
            className={
              "rounded-full px-3 py-1 transition-colors " +
              (viewMode === "board"
                ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
            }
          >
            Board
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={viewMode === "list"}
            onClick={() => setViewMode("list")}
            className={
              "rounded-full px-3 py-1 transition-colors " +
              (viewMode === "list"
                ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
            }
          >
            List
          </button>
        </div>
      )}
      {bracket.status === "Finished" &&
        bracket.championTeamName &&
        (winnerPhotoLandscapeUrl || winnerPhotoPortraitUrl ? (
          <figure className="mt-3 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
            <picture>
              {winnerPhotoPortraitUrl && (
                <source media="(orientation: portrait)" srcSet={winnerPhotoPortraitUrl} />
              )}
              <img
                src={winnerPhotoLandscapeUrl || winnerPhotoPortraitUrl || ""}
                alt={`Juara — ${bracket.championTeamName}`}
                className="block w-full"
                loading="lazy"
              />
            </picture>
            <figcaption className="flex items-center justify-between gap-2 border-t border-[var(--line)] px-3 py-2">
              <span className="text-xs uppercase tracking-wide text-[var(--ink-muted)]">Juara</span>
              <button
                type="button"
                onClick={() => setLineupTeam(bracket.championTeamName ?? null)}
                className="rounded-md p-0.5 transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                title="Lihat lineup juara"
              >
                <TeamBadge team={bracket.championTeamName} size="sm" />
              </button>
            </figcaption>
          </figure>
        ) : (
          <div className="soft-card mt-3 flex items-baseline justify-between">
            <span className="text-xs uppercase tracking-wide text-[var(--ink-muted)]">Juara</span>
            <button
              type="button"
              onClick={() => setLineupTeam(bracket.championTeamName ?? null)}
              className="rounded-md p-0.5 transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
              title="Lihat lineup juara"
            >
              <TeamBadge team={bracket.championTeamName} size="md" />
            </button>
          </div>
        ))}
      {isRoundRobin ? (
        <RoundRobinEmbeddedPublic
          matches={matches}
          standings={standings}
          onTeamClick={setLineupTeam}
        />
      ) : viewMode === "board" && !legacy ? (
        <div className="mt-3">
          {isDE ? (
            <DoubleElimBoard
              matches={matches}
              players={players}
              mode="public"
              scheduleTz={roomTz}
              onTeamClick={setLineupTeam}
            />
          ) : (
            <BracketBoardView
              matches={matches}
              players={players}
              mode="public"
              scheduleTz={roomTz}
              onTeamClick={setLineupTeam}
            />
          )}
        </div>
      ) : isDE ? (
        <div className="mt-3">
          <DoubleElimBoard
            matches={matches}
            players={players}
            mode="public"
            scheduleTz={roomTz}
            onTeamClick={setLineupTeam}
          />
        </div>
      ) : (
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[...grouped.keys()]
            .sort((a, b) => a - b)
            .map((round) => (
              <div key={round} className="soft-card">
                <h3 className="text-sm font-semibold text-[var(--ink)]">
                  {roundLabel(round, totalRounds)}
                </h3>
                {/* One outer card per round, divided rows inside.
                 * Removes the "card-inside-card" feel without
                 * sacrificing match separation. */}
                <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
                  {(grouped.get(round) ?? []).map((m) => {
                    if (m.status === "Bye") {
                      return (
                        <li key={m._id} className="py-3 first:pt-0 last:pb-0">
                          <span className="text-xs text-[var(--ink-muted)]">
                            Match {m.matchNumber}:
                          </span>{" "}
                          {m.byeTeamName && (
                            <button
                              type="button"
                              onClick={() => setLineupTeam(m.byeTeamName!)}
                              className="inline-flex rounded-md p-0.5 align-middle transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                              title="Lihat lineup tim"
                            >
                              <TeamBadge team={m.byeTeamIdentity ?? m.byeTeamName!} size="sm" />
                            </button>
                          )}{" "}
                          <span className="text-xs text-[var(--ink-muted)]">mendapat BYE</span>
                        </li>
                      );
                    }
                    const expanded = openMatchId === m._id;
                    // Resolve branded identities once so the layout below
                    // can render code (primary) and full name (secondary)
                    // on separate rows without crossing into the "vs"
                    // center cell.
                    const brandedA = m.teamAName
                      ? (m.teamAIdentity ?? findBrandedTeamByName(m.teamAName))
                      : null;
                    const brandedB = m.teamBName
                      ? (m.teamBIdentity ?? findBrandedTeamByName(m.teamBName))
                      : null;
                    const center =
                      m.status === "Finished" && m.winnerTeamName
                        ? `${m.teamAScore ?? 0} – ${m.teamBScore ?? 0}`
                        : "vs";
                    return (
                      <li key={m._id} className="py-3 first:pt-0 last:pb-0">
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => setOpenMatchId(expanded ? null : m._id)}
                          onKeyDown={(e) => {
                            // Only the outer row should toggle the
                            // accordion. When focus is on a nested
                            // team button (lineup tap-target),
                            // Enter/Space must hit that button only —
                            // the bubbled event would otherwise also
                            // expand/collapse the row.
                            if (e.currentTarget !== e.target) return;
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setOpenMatchId(expanded ? null : m._id);
                            }
                          }}
                          className={
                            // Compact match-row, not a card. Tap target
                            // ~44px on mobile via px-4 py-3. Active
                            // state: subtle ring + soft bg only — no
                            // border rail competing with team codes.
                            // Radius 16px sits between the parent
                            // soft-card (26px) and the inner row.
                            // role=button instead of <button> so each
                            // team logo+code can be its own nested
                            // <button> for the lineup-tap UX (HTML
                            // forbids button-in-button).
                            "block w-full cursor-pointer rounded-2xl px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40 " +
                            (expanded
                              ? "bg-[var(--surface-frame)] ring-1 ring-[var(--ink-muted)]/35"
                              : "hover:bg-[var(--surface-frame)]")
                          }
                          aria-expanded={expanded}
                        >
                          {/* Row 1: match number + status */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                              Match {m.matchNumber}
                            </span>
                            {m.status === "Finished" && m.winnerTeamName && (
                              <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                                Selesai
                              </span>
                            )}
                          </div>
                          {/* Row 2: matchup row — logo + CODE | vs |
                           * CODE + logo. The 1fr/auto/1fr grid + min-w-0
                           * cells guarantee the center "vs" can never be
                           * pushed off-axis. */}
                          <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                            {brandedA && m.teamAName ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLineupTeam(m.teamAName!);
                                }}
                                className="flex min-w-0 items-center gap-2 rounded-md p-1 -m-1 transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                                title="Lihat lineup tim"
                              >
                                <TeamLogo team={brandedA} size="sm" />
                                <span className="truncate text-lg font-bold tracking-tight text-[var(--ink)]">
                                  {brandedA.code}
                                </span>
                              </button>
                            ) : (
                              <span className="flex min-w-0 items-center gap-2 text-[var(--ink-muted)]">
                                —
                              </span>
                            )}
                            <span className="px-1 text-xs uppercase tracking-wider text-[var(--ink-muted)]">
                              {center}
                            </span>
                            {brandedB && m.teamBName ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLineupTeam(m.teamBName!);
                                }}
                                className="flex min-w-0 items-center justify-end gap-2 rounded-md p-1 -m-1 transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                                title="Lihat lineup tim"
                              >
                                <span className="truncate text-lg font-bold tracking-tight text-[var(--ink)]">
                                  {brandedB.code}
                                </span>
                                <TeamLogo team={brandedB} size="sm" />
                              </button>
                            ) : (
                              <span className="flex min-w-0 items-center justify-end gap-2 text-[var(--ink-muted)]">
                                —
                              </span>
                            )}
                          </div>
                          {/* Row 3: secondary full team names. Same
                           * 3-col grid so left/right names never cross
                           * the center column. */}
                          {(brandedA || brandedB) && (
                            <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-baseline gap-2 text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                              <span className="truncate">{brandedA?.name ?? ""}</span>
                              <span aria-hidden className="invisible select-none px-1 text-xs">
                                {center}
                              </span>
                              <span className="truncate text-right">{brandedB?.name ?? ""}</span>
                            </div>
                          )}
                          {m.status === "Finished" && m.winnerTeamName && (
                            <div className="mt-1.5 text-xs text-[var(--ink-muted)]">
                              Pemenang:{" "}
                              <span className="font-medium text-[var(--ink)]">
                                {m.winnerTeamName}
                              </span>
                            </div>
                          )}
                          {/* Footer: small outlined pill — visible and
                           * tappable but not competing with team codes.
                           * Whole row is the tap target; this is the
                           * affordance label. */}
                          <div className="mt-2 flex justify-end">
                            <span
                              className={
                                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] " +
                                (expanded
                                  ? "border-[var(--line-strong)] font-semibold text-[var(--ink)]"
                                  : "border-[var(--line)] font-medium text-[var(--ink-secondary)]")
                              }
                              aria-hidden
                            >
                              {expanded ? "Tutup" : "Lihat roster"}
                            </span>
                          </div>
                        </div>
                        {/* Roster DOM is rendered ONLY for the currently
                         * expanded match. Closed matches stay light.
                         * The roster panel sits flush under the
                         * highlighted match button so it reads as a
                         * continuation, not a separate card. */}
                        {expanded && (
                          <div className="mt-2 px-1 pb-1 pt-3 sm:px-2 sm:pt-4">
                            <MatchRosterPanel
                              teamAName={m.teamAName}
                              teamBName={m.teamBName}
                              rosterFor={rosterFor}
                              mvpDisplayName={(() => {
                                if (!m.mvpPlayerId) return undefined;
                                const mvp = players.find((p) => p.id === m.mvpPlayerId);
                                if (!mvp) return undefined;
                                return (mvp.nickname || mvp.name).trim() || undefined;
                              })()}
                            />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
        </div>
      )}
      <TeamLineupSheet
        teamName={lineupTeam}
        players={players}
        onClose={() => setLineupTeam(null)}
      />
    </section>
  );
}

function MatchRosterPanel({
  teamAName,
  teamBName,
  rosterFor,
  mvpDisplayName,
}: {
  teamAName?: string;
  teamBName?: string;
  rosterFor: (teamName: string | undefined) => Player[];
  /** Pre-resolved MVP nickname/name from the parent. Undefined when
   *  no MVP set or the player can't be resolved. */
  mvpDisplayName?: string;
}) {
  // Defensive clamp at the rendering layer. Even if old data has 6+
  // players sharing one teamName (rooms split before the regenerate
  // fix landed), the active match roster shows at most 5 per side.
  // Sorted by created_at so the same 5 are consistent across reloads.
  const aClamp = clampActiveRoster(rosterFor(teamAName));
  const bClamp = clampActiveRoster(rosterFor(teamBName));
  // Mobile (<768px): team sections stacked vertically with a 24px
  // gap. Desktop (>=768px): 2 equal columns. Each team owns one
  // subtle surface block — no card-grid of mini-boxes per player.
  return (
    <div>
      {/* MVP badge — soft gold, compact, sits above the team grid.
       * Hidden gracefully when no MVP set or the player isn't in
       * the room's player list (deleted / unresolved). */}
      {mvpDisplayName && (
        <div
          className="mb-4 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold"
          style={{
            borderColor: "rgba(202, 158, 51, 0.45)",
            backgroundColor: "rgba(252, 233, 175, 0.45)",
            color: "#7c5a16",
          }}
        >
          <span aria-hidden>★</span>
          <span>MVP: {mvpDisplayName}</span>
        </div>
      )}
      <div className="grid gap-6 md:grid-cols-2">
        <RosterColumn name={teamAName} players={aClamp.active} />
        <RosterColumn name={teamBName} players={bClamp.active} />
      </div>
    </div>
  );
}

function RosterColumn({ name, players }: { name?: string; players: Player[] }) {
  const badgeMap = usePlayerBadgeMap();
  if (!name) return null;
  return (
    <section>
      {/* Team heading sits ABOVE the roster surface so the team
       * identity reads as a section title, not as another row inside
       * a card. No logo here — the collapsed match row directly
       * above already shows team logos. */}
      <h4
        className="text-[15px] font-semibold leading-tight text-[var(--ink)]"
        style={{ overflowWrap: "anywhere" }}
      >
        {name}
      </h4>
      {players.length === 0 ? (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">Roster belum tersedia.</p>
      ) : (
        // One soft surface per team. Players inside are separated by
        // a hairline divider — premium feel without a per-player
        // card. 'overflow-hidden' clips the divider lines flush to
        // the rounded corners.
        <ol className="mt-3 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] divide-y divide-[var(--line)]">
          {players.map((p) => {
            const primary = getDisplayName(p);
            const role = getDisplayRole(p);
            const nameTrim = (p.name ?? "").trim();
            const nickTrim = (p.nickname ?? "").trim();
            const showName = nameTrim !== "" && nameTrim !== nickTrim;
            return (
              <li
                key={p.id}
                className={
                  "px-3.5 py-3 " +
                  (topBadgeOf(resolveBadges(badgeMap, p.nickname)) ? "bg-amber-50/60" : "")
                }
              >
                <div
                  className="flex items-center gap-1.5 text-[15px] font-semibold leading-tight text-[var(--ink)]"
                  style={{ overflowWrap: "anywhere" }}
                >
                  <span>{primary}</span>
                  <PlayerBadgeChip nickname={p.nickname} size="xs" />
                </div>
                {(showName || role) && (
                  <div
                    className="mt-1 text-[13px] leading-snug text-[var(--ink-muted)]"
                    style={{ overflowWrap: "anywhere" }}
                  >
                    {showName && <span>{nameTrim}</span>}
                    {showName && role && <span className="mx-1.5 text-[var(--ink-muted)]">·</span>}
                    {role && (
                      <span className="font-medium text-[var(--ink-secondary)]">{role}</span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

// PERF: Wrap the public sections in React.memo so typing in the
// RoomForm doesn't re-render the (large) bracket + Daftar Player
// trees on every keystroke. Their props are stable references —
// `players`, `bracket.matches`, `roomTitle`, `roomCode` — so the
// default shallow-equality bail-out is safe and effective.
const PublicBracketSection = memo(PublicBracketSectionImpl);

function RoundRobinEmbeddedPublic({
  matches,
  standings,
  onTeamClick,
}: {
  matches: BracketMatchRow[];
  standings: RoundRobinStandingRow[];
  onTeamClick: (teamName: string) => void;
}) {
  const grouped = useMemo(() => groupByRound(matches), [matches]);
  const identityByName = useMemo(() => {
    const identities = new Map<string, NonNullable<BracketMatchRow["teamAIdentity"]>>();
    for (const match of matches) {
      if (match.teamAName && match.teamAIdentity)
        identities.set(match.teamAName, match.teamAIdentity);
      if (match.teamBName && match.teamBIdentity)
        identities.set(match.teamBName, match.teamBIdentity);
    }
    return identities;
  }, [matches]);
  return (
    <div className="mt-3 space-y-3">
      <div className="soft-card overflow-x-auto">
        <h3 className="text-sm font-semibold text-[var(--ink)]">Standings</h3>
        <table className="mt-3 w-full min-w-[520px] text-sm">
          <thead className="text-left text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
            <tr>
              <th className="py-2 pr-3">Rank</th>
              <th className="py-2 pr-3">Team</th>
              <th className="py-2 pr-3 text-right">P</th>
              <th className="py-2 pr-3 text-right">W</th>
              <th className="py-2 pr-3 text-right">L</th>
              <th className="py-2 pr-3 text-right">Pts</th>
              <th className="py-2 text-right">Diff</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((row) => (
              <tr key={row.teamName} className="border-t border-[var(--line)]">
                <td className="py-2 pr-3 font-semibold">{row.rank}</td>
                <td className="py-2 pr-3">
                  <button
                    type="button"
                    onClick={() => onTeamClick(row.teamName)}
                    className="rounded-md p-0.5 transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                    title="Lihat lineup tim"
                  >
                    <TeamBadge team={identityByName.get(row.teamName) ?? row.teamName} size="sm" />
                  </button>
                </td>
                <td className="py-2 pr-3 text-right">{row.played}</td>
                <td className="py-2 pr-3 text-right">{row.win}</td>
                <td className="py-2 pr-3 text-right">{row.loss}</td>
                <td className="py-2 pr-3 text-right font-semibold">{row.points}</td>
                <td className="py-2 text-right">{row.scoreDiff}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {[...grouped.keys()]
        .sort((a, b) => a - b)
        .map((round) => (
          <div key={round} className="soft-card">
            <h3 className="text-sm font-semibold text-[var(--ink)]">Round {round}</h3>
            <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
              {(grouped.get(round) ?? []).map((m) => (
                <li key={m._id} className="py-3 first:pt-0 last:pb-0">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                    {m.teamAName ? (
                      <button
                        type="button"
                        onClick={() => onTeamClick(m.teamAName!)}
                        className="min-w-0 rounded-md p-0.5 transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                      >
                        <TeamBadge team={m.teamAIdentity ?? m.teamAName!} size="sm" />
                      </button>
                    ) : (
                      <span className="text-[var(--ink-muted)]">—</span>
                    )}
                    <span className="text-xs text-[var(--ink-muted)]">
                      {m.status === "Finished"
                        ? `${m.teamAScore ?? 0} – ${m.teamBScore ?? 0}`
                        : "vs"}
                    </span>
                    {m.teamBName ? (
                      <button
                        type="button"
                        onClick={() => onTeamClick(m.teamBName!)}
                        className="min-w-0 rounded-md p-0.5 text-right transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                      >
                        <TeamBadge team={m.teamBIdentity ?? m.teamBName!} size="sm" />
                      </button>
                    ) : (
                      <span className="text-right text-[var(--ink-muted)]">—</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  );
}
const PublicParticipantList = memo(PublicParticipantListImpl);
