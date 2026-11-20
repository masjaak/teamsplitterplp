import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery as useConvexQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useMemberProfileQuery } from "@/lib/use-member-profile-query";
import { api } from "../../../convex/_generated/api";
import { useAuth, useUser } from "@clerk/tanstack-react-start";
import { TournamentParticipationCard } from "@/features/tournament-participation/TournamentParticipationCard";
import { TournamentMemberBracketSection } from "@/features/tournament-participation/TournamentMemberBracketSection";
import { canShowTournamentCard } from "@/features/tournament-participation/registration-visibility";
import { PublicBracketSection } from "@/features/room-bracket/PublicRoomBracketSection";
import { PublicParticipantList } from "@/features/room-participants/PublicParticipantList";
import { SubmittedConfirmationCard } from "@/features/room-confirmation/SubmittedConfirmationCard";
import type { MemberTournamentBracket } from "@/features/tournament-participation/types";
import {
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
import { type BracketRow, type BracketMatchRow, type RoundRobinStandingRow } from "@/lib/brackets";
import {
  readSubmissionLock,
  writeSubmissionLock,
  clearSubmissionLock,
  clearLegacySubmissionLock,
  type SubmissionLock,
} from "@/lib/submissionLock";
import { PlayerBadgesProvider } from "@/components/ui/player-badges-provider";
import { deriveCardStatus, statusBadgeClasses } from "@/lib/room-card-status";
import { extractErrorMessage, getDomainErrorCode } from "@/lib/errors";
import { PortalGate } from "@/components/PortalGate";
import { RoomAddToCalendarButton } from "@/components/RoomAddToCalendarButton";
import { AttendanceCheckInCard } from "@/components/AttendanceCheckInCard";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { canAccessMemberFeature, getCanonicalMemberStatus } from "@/lib/member-status";
import { useSupabaseRoomRegistrationData } from "@/features/room/useSupabaseRoomRegistrationData";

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

// Stable empty defaults keep memoized public roster children from rerendering on form input.
const EMPTY_MATCHES: BracketMatchRow[] = [];
const EMPTY_PLAYERS: Player[] = [];

// Re-evaluate schedule status each minute even when no data changes.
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
  const { getToken } = useAuth();
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedLock, setSubmittedLock] = useState<SubmissionLock | null>(null);
  const supabaseRoomData = useSupabaseRoomRegistrationData(roomCode);
  const supabaseRoomRegistration = supabaseRoomData.enabled;
  // Keep empty room keys out of backend queries.
  const queryArgs = roomCode ? { roomCode } : "skip";
  const roomRow = useConvexQuery(
    anyApi.rooms.getRoomByCode,
    supabaseRoomRegistration ? "skip" : queryArgs as { roomCode: string },
  ) as ConvexRoomRow | null | undefined;
  const roomId = supabaseRoomRegistration ? supabaseRoomData.room?.id : roomRow?._id;
  const tournamentSummary = useConvexQuery(
    api.roomTournamentSummary.getForRoom,
    roomId ? { roomId: roomId as never } : "skip",
  );
  const convexPlayerCount = useConvexQuery(
    anyApi.players.getValidPlayerCountByRoom,
    supabaseRoomRegistration ? "skip" : queryArgs as { roomCode: string },
  ) as number | undefined;
  const convexPlayerRows = useConvexQuery(
    anyApi.players.listPlayersByRoom,
    supabaseRoomRegistration ? "skip" : queryArgs as { roomCode: string },
  ) as ConvexPlayerRow[] | null | undefined;
  const playerRows = (supabaseRoomRegistration ? undefined : convexPlayerRows) as
    | ConvexPlayerRow[]
    | null
    | undefined;
  const playerCountRaw = supabaseRoomRegistration
    ? supabaseRoomData.validPlayerCount
    : convexPlayerCount;
  const bracketRaw = useConvexQuery(
    anyApi.brackets.getBracketBoard,
    queryArgs as { roomCode: string },
  ) as
    | {
        bracket: BracketRow | null;
        matches: BracketMatchRow[];
        standings?: RoundRobinStandingRow[];
      }
    | undefined;
  const tournamentBracketRaw = useConvexQuery(
    api.tournaments.getPublishedBracketForRoom,
    queryArgs as { roomCode: string },
  ) as MemberTournamentBracket | { state: "unpublished" | "unavailable" } | null | undefined;
  const profile = useMemberProfileQuery(user?.id, userLoaded && Boolean(user)) as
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
    () => (supabaseRoomRegistration ? supabaseRoomData.room ?? null : roomRow ? rowToRoom(roomRow) : null),
    [roomRow, supabaseRoomData.room, supabaseRoomRegistration],
  );
  const roomMissing = supabaseRoomRegistration ? supabaseRoomData.room === null : roomRow === null;
  const playerCount = playerCountRaw ?? 0;
  const players = useMemo<Player[] | null>(() => {
    if (supabaseRoomRegistration) return supabaseRoomData.players ?? null;
    if (playerRows === undefined) return null;
    if (playerRows === null) return EMPTY_PLAYERS;
    return playerRows.map(rowToPlayer);
  }, [playerRows, supabaseRoomData.players, supabaseRoomRegistration]);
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
  const loading = supabaseRoomRegistration ? supabaseRoomData.roomLoading : roomRow === undefined;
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

  // NOTE: `refresh()` and the 30s polling effect have been removed.
  // Reactive `useQuery` hooks above keep room/players/bracket in
  // sync over the websocket. Submission flow still calls
  // `getRoomByCode` directly for last-second validation (below).
  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  const state = room ? getRoomEffectiveStatus(room, playerCount, now) : null;
  const formOpen = state?.effectiveStatus === "Open";
  const showTournamentCard = canShowTournamentCard(formOpen, tournamentSummary?.registrationPolicy);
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
      }, getToken);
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
                ) : !showTournamentCard ? (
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

// PERF: Wrap the public sections in React.memo so typing in the
// RoomForm doesn't re-render the (large) bracket + Daftar Player
// trees on every keystroke. Their props are stable references —
// `players`, `bracket.matches`, `roomTitle`, `roomCode` — so the
// default shallow-equality bail-out is safe and effective.
