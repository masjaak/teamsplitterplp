import { nextSelectedRoomId } from "@/lib/roomSelection";
import { Link } from "@tanstack/react-router";
import { RegisteredTeamsPanel } from "@/components/room/RegisteredTeamsPanel";
import { DuplicateReviewPanel } from "@/components/room/DuplicateReviewPanel";
import { AdminDashboardWidgets } from "@/features/admin/shared/overview/AdminDashboardWidgets";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { AdminShell } from "@/components/admin/AdminNav";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminCapabilityGate } from "@/features/admin/shared/shell/AdminCapabilityGate";
import { RosterLockBadge } from "@/components/admin/RosterLockBadge";
import { AdminAuditLogPanel } from "@/features/admin/audit/AdminAuditLogPanel";
import { CompetitiveSelectionPanel } from "@/features/admin/competitive/CompetitiveSelectionPanel";
import { CompetitiveTeamPanel } from "@/features/admin/competitive/CompetitiveTeamPanel";
import { useCompetitiveRoomWorkflow } from "@/features/admin/competitive/CompetitiveRoomWorkflow";
import { useLegacySplitWorkflow } from "@/features/admin/competitive/useLegacySplitWorkflow";
import { useLegacyRoomPlayerActions } from "@/features/admin/players/LegacyRoomPlayerActions";
import { RoomHealthPanel } from "@/features/admin/dashboard/RoomHealthPanel";
import { ManualPlayerDialog } from "@/features/admin/players";
import { PlayerRosterSection } from "@/features/admin/players/PlayerRosterSection";
import { createPlayerFallbackSnapshot } from "@/features/admin/players/playerFallback";
import { RoomEditSection, RoomSection, RoomStatusCard } from "@/features/admin/rooms/RoomSection";
import { RoomStatsCards } from "@/features/admin/rooms/RoomStatsCards";
import { AdminEmptyCard, AdminRoomLoadingCard } from "@/features/admin/shared/AdminEmptyStates";
import { SplitResultSection } from "@/features/admin/split/SplitResultSection";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  fetchPlayersByRoomHttp,
  countValidPlayersByRoomHttp,
  rowToPlayer,
  type ConvexPlayerRow,
  type Player,
} from "@/lib/players";

import {
  ADMIN_LABEL_DEFAULT,
  getAdminLabel,
  setAdminLabel as persistAdminLabel,
} from "@/lib/admin-session";
import { getAdminToken, logoutAdmin } from "@/lib/admin-auth";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { logAdminAction } from "@/lib/audit-log";
import { listRoomsHttp, rowToRoom, type ConvexRoomRow, type Room } from "@/lib/rooms";
import { extractErrorMessage } from "@/lib/errors";
import { type BrandedTeam, BRANDED_TEAMS } from "@/lib/branded-teams";
import { deriveSplitResultFromPlayers } from "@/lib/derive-split-result";
import { getRoomEffectiveStatus } from "@/lib/roomTime";
import { getBracketBoard } from "@/lib/brackets";

const SELECTED_ROOM_STORAGE_KEY = "pakLoginAdminSelectedRoom";
// REFRESH_INTERVAL_MS removed — admin now uses Convex `useQuery`
// reactive subscriptions; data updates push over the websocket
// the moment any mutation lands. See `Dashboard()` below.

export function LegacyRoomToolsRoute({ initialRoom }: { initialRoom?: string }) {
  // Initial check + reactive: if a valid session token exists in
  // sessionStorage, render the dashboard immediately. The check
  // re-runs on focus so a token that expires while the tab is in
  // the background bumps the user back to the login gate on return.
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked) return <AdminGate onUnlock={() => setUnlocked(true)} />;
  return (
    <AdminCapabilityGate capability="tournament_management">
      <LegacyRoomToolsPage initialRoom={initialRoom} onLogout={() => setUnlocked(false)} />
    </AdminCapabilityGate>
  );
}

function AdminGate({ onUnlock }: { onUnlock: () => void }) {
  return <AdminLoginGate pageTitle="Admin Dashboard" onUnlock={onUnlock} />;
}

function LegacyRoomToolsPage({
  initialRoom,
  onLogout,
}: {
  initialRoom?: string;
  onLogout: () => void;
}) {
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [manualRooms, setManualRooms] = useState<Room[] | null>(null);
  const [roomsLoadError, setRoomsLoadError] = useState<string | null>(null);
  // Reactive: rooms, players, validCount come from useQuery (websocket
  // push). No more 30s polling, no more stale-response races against
  // save mutations. See the realtime fix that landed for public route.
  const roomRows = useQuery(anyApi.rooms.listRooms, {}) as ConvexRoomRow[] | null | undefined;
  const rooms = useMemo<Room[]>(
    () => (roomRows ? roomRows.map(rowToRoom) : (manualRooms ?? [])),
    [manualRooms, roomRows],
  );
  const [refreshing, setRefreshing] = useState(false);
  const [manualAddOpen, setManualAddOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  // Lightweight admin session label (NOT auth) — stamps audit-log
  // entries so multi-admin scenarios stay traceable. Default "Admin".
  // Persisted in localStorage via setAdminLabel().
  const [adminLabel, setAdminLabelState] = useState<string>(() => getAdminLabel());
  // Reactive: when the session is linked to an admin record (password
  // login), keep `adminLabel` in lockstep with the admin's `label`
  // field. A rename via /admin/admins flows through Convex's websocket
  // and updates the chip + audit-stamps without a re-login. Falls back
  // to the local label when there's no linked Admin account.
  const sessionToken = typeof window !== "undefined" ? getAdminToken() : null;
  const teamCatalogSettings = useQuery(anyApi.teams.getTeamCatalogSettings, {}) as
    { catalog: Array<BrandedTeam & { active: boolean }> } | undefined;
  const activeTeamCatalog = useMemo(
    () =>
      teamCatalogSettings?.catalog.length
        ? teamCatalogSettings.catalog
            .filter((team) => team.active)
            .map(({ active: _active, ...team }) => team)
        : BRANDED_TEAMS,
    [teamCatalogSettings],
  );
  const currentAdmin = useQuery(
    anyApi.auth.getCurrentAdmin,
    sessionToken ? { adminToken: sessionToken } : "skip",
  ) as { _id: string; username: string; label: string } | null | undefined;
  useEffect(() => {
    if (currentAdmin && currentAdmin.label && currentAdmin.label !== adminLabel) {
      persistAdminLabel(currentAdmin.label);
      setAdminLabelState(currentAdmin.label);
    }
  }, [currentAdmin, adminLabel]);
  const isMountedRef = useRef(true);
  // A just-created room is not in the reactive list yet; never fall back to another room meanwhile.
  const pendingRoomIdRef = useRef<string | null>(null);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) ?? null,
    [rooms, selectedRoomId],
  );

  useEffect(() => {
    if (roomRows !== undefined) {
      setManualRooms(null);
      setRoomsLoadError(null);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      listRoomsHttp()
        .then((fallbackRooms) => {
          if (!cancelled) {
            setManualRooms(fallbackRooms);
            setRoomsLoadError(null);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setManualRooms([]);
            setRoomsLoadError(extractErrorMessage(err, "Gagal memuat room staging."));
          }
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [roomRows]);

  // Reactive players + valid count for the selected room. Skip both
  // queries when no room is selected.
  const playerQueryArgs = selectedRoom ? { roomCode: selectedRoom.roomCode } : "skip";
  const playerRows = useQuery(
    anyApi.players.listPlayersByRoom,
    playerQueryArgs as { roomCode: string },
  ) as ConvexPlayerRow[] | null | undefined;
  const validCountRaw = useQuery(
    anyApi.players.getValidPlayerCountByRoom,
    playerQueryArgs as { roomCode: string },
  ) as number | undefined;
  const [manualPlayers, setManualPlayers] = useState<Player[] | null>(null);
  const [manualValidCount, setManualValidCount] = useState<number | null>(null);
  const [playersLoadError, setPlayersLoadError] = useState<string | null>(null);
  const players = useMemo<Player[]>(
    () => (playerRows ? playerRows.map(rowToPlayer) : (manualPlayers ?? [])),
    [manualPlayers, playerRows],
  );
  const validCount = validCountRaw ?? manualValidCount ?? 0;
  // Existing team/party registrations for the selected room — used by the
  // team-join OFF warning. Counts both public registered squads
  // (registeredTeamName) and member Bareng Temen registrations
  // (participationMode === "party").
  const teamRegistrationCount = useMemo(() => {
    if (playerRows) {
      return playerRows.filter(
        (p) => (p.registeredTeamName ?? "").trim() !== "" || p.participationMode === "party",
      ).length;
    }
    return (manualPlayers ?? []).filter((p) => (p.registered_team_name ?? "").trim() !== "").length;
  }, [manualPlayers, playerRows]);
  const loadPlayerFallbackForRoom = useCallback(async (roomCode: string) => {
    const [fallbackRows, fallbackCount] = await Promise.all([
      fetchPlayersByRoomHttp(roomCode),
      countValidPlayersByRoomHttp(roomCode).catch(() => 0),
    ]);
    return createPlayerFallbackSnapshot(fallbackRows, fallbackCount);
  }, []);
  const refreshPlayerFallbackForRoom = useCallback(
    async (roomCode: string) => {
      const snapshot = await loadPlayerFallbackForRoom(roomCode);
      setManualPlayers(snapshot.players);
      setManualValidCount(snapshot.validCount);
      setPlayersLoadError(null);
    },
    [loadPlayerFallbackForRoom],
  );

  const {
    result,
    setResult,
    brandedSelection,
    setBrandedSelection,
    incompleteTeams,
    missingRolesByTeam,
    handleSplit,
    handleReset,
    handleCopyWA,
    handleExportCsv,
  } = useLegacySplitWorkflow({
    selectedRoom,
    players,
    adminLabel,
    activeTeamCatalog,
    reload,
  });
  const {
    toggleValid,
    removePlayer,
    changeStatus,
    promoteCadangan,
    assignPlayerToSlot,
    movePlayerBackToReserve,
    confirmSubstitute,
  } = useLegacyRoomPlayerActions({
    selectedRoom,
    adminLabel,
    reload,
    missingRolesByTeam,
    clearSplitResult: () => setResult(null),
  });
  const {
    competitiveTopN,
    setCompetitiveTopN,
    competitivePreviewRequested,
    setCompetitivePreviewRequested,
    competitiveSaving,
    competitiveTeamCount,
    setCompetitiveTeamCount,
    competitiveTeamSize,
    setCompetitiveTeamSize,
    competitiveIncludeFlex,
    setCompetitiveIncludeFlex,
    competitiveIncludeWaitlist,
    setCompetitiveIncludeWaitlist,
    competitiveTeamSaving,
    competitiveApplySaving,
    competitivePreview,
    competitiveSaved,
    competitiveTeamGeneration,
    competitiveApplyPreview,
    runSavedCompetitiveSelection,
    resetSavedCompetitiveSelection,
    overrideSavedCompetitiveSelection,
    generateSavedCompetitiveTeams,
    resetSavedCompetitiveTeams,
    applySavedCompetitiveTeamsToSplit,
  } = useCompetitiveRoomWorkflow(selectedRoom, sessionToken);

  // Loading: room/player subscriptions have not returned yet and the
  // manual fallback has not taken over.
  const roomsLoading = roomRows === undefined && manualRooms === null;
  const playersLoading =
    Boolean(selectedRoom) && playerRows === undefined && manualPlayers === null;
  const loading = roomsLoading || playersLoading;

  useEffect(() => {
    setManualPlayers(null);
    setManualValidCount(null);
    setPlayersLoadError(null);
    if (!selectedRoom || playerRows !== undefined) return;
    let cancelled = false;
    const roomCode = selectedRoom.roomCode;
    const t = window.setTimeout(() => {
      loadPlayerFallbackForRoom(roomCode)
        .then((snapshot) => {
          if (!cancelled) {
            setManualPlayers(snapshot.players);
            setManualValidCount(snapshot.validCount);
            setPlayersLoadError(null);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setManualPlayers([]);
            setManualValidCount(0);
            setPlayersLoadError(extractErrorMessage(err, "Gagal memuat player room staging."));
          }
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [loadPlayerFallbackForRoom, playerRows, selectedRoom]);

  // Persist selected room ID across sessions for the same browser.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = sessionStorage.getItem(SELECTED_ROOM_STORAGE_KEY);
    if (saved) setSelectedRoomId(saved);
  }, []);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (selectedRoomId) sessionStorage.setItem(SELECTED_ROOM_STORAGE_KEY, selectedRoomId);
  }, [selectedRoomId]);

  // Drop generated team result whenever the selected room changes.
  useEffect(() => {
    setResult(null);
    setBrandedSelection([]);
    setCompetitivePreviewRequested(false);
  }, [selectedRoomId, setBrandedSelection, setCompetitivePreviewRequested, setResult]);

  // Rehydrate the local "Hasil Split Team" view from persisted player
  // rows AFTER a refresh / room-switch / first load. CRITICAL: this
  // path must NEVER call splitTeams() or any randomizer — it just
  // mirrors what's already in Convex (player.team_name +
  // player.assigned_role). If `result` is already set (admin just
  // clicked Split or Acak Ulang) the effect bails so we don't stomp
  // the freshly-randomized state.
  useEffect(() => {
    if (result) return;
    if (players.length === 0) return;
    const derived = deriveSplitResultFromPlayers(players);
    if (!derived) return;
    setResult(derived.result);
    setBrandedSelection(derived.brandedSelection);
  }, [players, result, setBrandedSelection, setResult]);

  async function reload(_showSpinner = false) {
    void _showSpinner;
    setRefreshing(true);
    try {
      try {
        const freshRooms = await listRoomsHttp();
        setManualRooms(freshRooms);
        setRoomsLoadError(null);
      } catch (err) {
        setRoomsLoadError(extractErrorMessage(err, "Gagal memuat ulang room staging."));
      }
      if (selectedRoom && playerRows === undefined) {
        try {
          await refreshPlayerFallbackForRoom(selectedRoom.roomCode);
        } catch (err) {
          setPlayersLoadError(extractErrorMessage(err, "Gagal memuat ulang player room staging."));
        }
      }
    } finally {
      setRefreshing(false);
    }
  }

  // Auto-select effect — picks an active room when reactive `rooms`
  // first loads, or when the previously-selected room disappears.
  useEffect(() => {
    if (!rooms.length) return;
    if (pendingRoomIdRef.current && rooms.some((r) => r.id === pendingRoomIdRef.current))
      pendingRoomIdRef.current = null;
    const next = nextSelectedRoomId({
      rooms,
      selectedRoomId,
      requested: initialRoom,
      pendingRoomId: pendingRoomIdRef.current,
    });
    if (next !== selectedRoomId) setSelectedRoomId(next);
  }, [initialRoom, rooms, selectedRoomId]);

  // Wall-clock tick (1-min) for time-based UI like effective room
  // status. Decoupled from data fetch — Convex pushes data updates
  // over the websocket; this only refreshes "registration closed"
  // math.
  useEffect(() => {
    isMountedRef.current = true;
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => {
      isMountedRef.current = false;
      clearInterval(t);
    };
  }, []);

  const stats = useMemo(() => {
    const valid = players.filter((p) => p.is_valid);
    const ready = valid.filter((p) => p.status === "Ready").length;
    const tentative = valid.filter((p) => p.status === "Tentative").length;
    const cadangan = valid.filter((p) => p.status === "Cadangan").length;
    const eligible = valid.filter((p) => p.status !== "Cadangan").length;
    const complete = Math.floor(eligible / 5);
    const waiting = eligible - complete * 5;
    return {
      total: players.length,
      valid: valid.length,
      ready,
      tentative,
      cadangan,
      complete,
      waiting,
    };
  }, [players]);

  const roomState = useMemo(
    () => (selectedRoom ? getRoomEffectiveStatus(selectedRoom, validCount, now) : null),
    [selectedRoom, validCount, now],
  );

  return (
    <AdminShell
      currentPath="/admin/tournaments"
      selectedRoomCode={selectedRoom?.roomCode}
      adminName={adminLabel}
      onLogout={onLogout}
    >
      <div className="space-y-6">
        <nav aria-label="Breadcrumb" className="text-sm text-[var(--ink-muted)]">
          <Link to="/admin/tournaments">Tournament Management</Link> / Legacy Room Tools
        </nav>
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <p className="text-xs font-semibold uppercase tracking-wide">Legacy Room Tools</p>
          <p className="mt-1 text-sm">
            Jalur kompatibilitas untuk team setup dan operasi room lama. Pengaturan pendaftaran
            aktif sekarang tersedia di Tournament Management → Room Pendaftaran.
          </p>
          <Link
            to="/admin/tournaments/rooms"
            search={selectedRoom ? { room: selectedRoom.roomCode, legacy: true } : { legacy: true }}
            className="mt-3 inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          >
            Buka Room Pendaftaran canonical
          </Link>
        </section>

        {/* Phase 6 — Live ops widgets (member growth, RSVP today,
            push subscribers, bracket pipeline). Reactive via Convex. */}
        <RouteErrorBoundary label="Ringkasan admin">
          <AdminDashboardWidgets />
        </RouteErrorBoundary>

        {/* Room section: create / select / share */}
        <RoomSection
          rooms={rooms}
          selectedRoom={selectedRoom}
          loading={roomsLoading}
          onSelect={setSelectedRoomId}
          onCreated={(id) => {
            void logAdminAction({
              roomId: id,
              action: "room.create",
              actorLabel: adminLabel,
              targetType: "room",
              targetId: id,
            });
            pendingRoomIdRef.current = id;
            setSelectedRoomId(id);
            reload(false);
          }}
          onChanged={() => reload(false)}
        />

        {/* Below sections only render when a room is selected */}
        {roomsLoadError ? (
          <AdminEmptyCard>
            {roomsLoadError} Refresh halaman atau login ulang kalau sesi admin sudah kedaluwarsa.
          </AdminEmptyCard>
        ) : loading && !selectedRoom ? (
          <AdminRoomLoadingCard />
        ) : !selectedRoom ? (
          <AdminEmptyCard>
            Belum ada room aktif. Buat room mabar dulu untuk mulai mengumpulkan player.
          </AdminEmptyCard>
        ) : (
          <>
            {/* Status card */}
            <RoomStatusCard room={selectedRoom} state={roomState} validCount={validCount} />

            {/* Edit room (was: Pengaturan Pendaftaran) */}
            <RoomEditSection
              room={selectedRoom}
              roomState={roomState}
              onSaved={() => reload(false)}
              teamRegistrationCount={teamRegistrationCount}
            />

            {/* Stats */}
            <RoomStatsCards stats={stats} />

            <CompetitiveSelectionPanel
              topN={competitiveTopN}
              onTopNChange={setCompetitiveTopN}
              requested={competitivePreviewRequested}
              onPreview={() => setCompetitivePreviewRequested(true)}
              onRunSelection={() => void runSavedCompetitiveSelection()}
              onResetSelection={() => void resetSavedCompetitiveSelection()}
              onOverride={(playerId, status, resetOverride) =>
                void overrideSavedCompetitiveSelection(playerId, status, resetOverride)
              }
              rows={competitivePreview}
              savedRows={competitiveSaved}
              disabled={!sessionToken}
              saving={competitiveSaving}
            />

            <CompetitiveTeamPanel
              teamCount={competitiveTeamCount}
              teamSize={competitiveTeamSize}
              includeFlex={competitiveIncludeFlex}
              includeWaitlist={competitiveIncludeWaitlist}
              savedSelectionCount={competitiveSaved?.length ?? 0}
              catalogCount={activeTeamCatalog.length}
              generation={competitiveTeamGeneration}
              applyPreview={competitiveApplyPreview}
              disabled={!sessionToken}
              saving={competitiveTeamSaving}
              applying={competitiveApplySaving}
              onTeamCountChange={setCompetitiveTeamCount}
              onTeamSizeChange={setCompetitiveTeamSize}
              onIncludeFlexChange={setCompetitiveIncludeFlex}
              onIncludeWaitlistChange={setCompetitiveIncludeWaitlist}
              onGenerate={() => void generateSavedCompetitiveTeams()}
              onReset={() => void resetSavedCompetitiveTeams()}
              onApply={() => void applySavedCompetitiveTeamsToSplit()}
            />

            {/* Registered Teams (Phase 7.2) — squad registrations,
             * room composition stats, and dissolve. Derived from the
             * existing players list (no extra fetch). */}
            <RegisteredTeamsPanel
              roomCode={selectedRoom.roomCode}
              players={players}
              actorLabel={adminLabel}
              catalog={activeTeamCatalog}
            />

            {/* Room Health — pre-mabar sanity check (admin-only,
             * non-blocking). Hidden when room is empty + no bracket. */}
            <RoomHealthPanel room={selectedRoom} players={players} />

            {/* Riwayat Admin — last 20 audit-log entries for this
             * room. Collapsed by default. Stamps actorLabel from the
             * AdminSessionLabelControl above. */}
            <AdminAuditLogPanel roomId={selectedRoom.id} reloadSignal={players} />

            {/* Potential duplicates — nickname look-alikes (likely one
             * person registered twice). Review + remove before splitting. */}
            <DuplicateReviewPanel players={players} onRemove={removePlayer} />

            <SplitResultSection
              result={result}
              brandedSelection={brandedSelection}
              players={players}
              onAddManualPlayer={() => setManualAddOpen(true)}
              onSplit={() => void handleSplit(false)}
              onReshuffle={() => void handleSplit(true)}
              onReset={() => void handleReset()}
              onCopyWhatsApp={() => void handleCopyWA()}
              onExportCsv={handleExportCsv}
              onAssignSlot={assignPlayerToSlot}
              onReservePlayer={movePlayerBackToReserve}
            />

            {/* Player management */}
            <PlayerRosterSection
              players={players}
              loading={loading}
              refreshing={refreshing}
              playersLoadError={playersLoadError}
              incompleteTeams={incompleteTeams}
              roomCode={selectedRoom.roomCode}
              onRefresh={async () => {
                setRefreshing(true);
                try {
                  await reload(false);
                } finally {
                  setRefreshing(false);
                }
              }}
              onToggleValid={toggleValid}
              onDelete={removePlayer}
              onChangeStatus={changeStatus}
              onPromote={promoteCadangan}
              onSubstituteConfirm={confirmSubstitute}
              onPlayerEdited={(player) => {
                void logAdminAction({
                  roomId: selectedRoom.id,
                  action: "player.edit",
                  actorLabel: adminLabel,
                  targetType: "player",
                  targetId: player.id,
                  targetLabel: player.nickname,
                });
                reload();
              }}
            />
          </>
        )}
      </div>

      {manualAddOpen && selectedRoom && (
        <ManualPlayerDialog
          room={selectedRoom}
          validCount={validCount}
          onClose={() => setManualAddOpen(false)}
          onAdded={() => {
            setManualAddOpen(false);
            if (playerRows === undefined) {
              void refreshPlayerFallbackForRoom(selectedRoom.roomCode);
            }
            void reload(false);
          }}
        />
      )}

      <style>{`
        .btn-primary { background: var(--color-primary); color: var(--color-primary-foreground); border-radius: 8px; padding: 10px 16px; font-size: 14px; font-weight: 600; }
        .btn-primary:hover { opacity: 0.9; }
        .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
        .btn-secondary { background: var(--color-card); color: var(--color-foreground); border: 1px solid var(--color-border); border-radius: 8px; padding: 10px 16px; font-size: 14px; font-weight: 500; }
        .btn-secondary:hover { background: var(--color-secondary); }
        .btn-secondary:disabled { opacity: 0.5; cursor: not-allowed; }
        .btn-danger { background: var(--color-destructive); color: var(--color-destructive-foreground); border-radius: 8px; padding: 8px 12px; font-size: 13px; font-weight: 500; }
      `}</style>
    </AdminShell>
  );
}

export { BracketAdminSection as BracketSection } from "@/features/admin/bracket/BracketAdminSection";
