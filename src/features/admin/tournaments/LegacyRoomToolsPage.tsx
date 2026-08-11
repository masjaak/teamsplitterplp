import { Link } from "@tanstack/react-router";
import { RegisteredTeamsPanel } from "@/components/room/RegisteredTeamsPanel";
import { DuplicateReviewPanel } from "@/components/room/DuplicateReviewPanel";
import { AdminDashboardWidgets } from "@/components/admin/AdminDashboardWidgets";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { AdminShell } from "@/components/admin/AdminNav";
import { RosterLockBadge } from "@/components/admin/RosterLockBadge";
import { AdminAuditLogPanel } from "@/features/admin/audit/AdminAuditLogPanel";
import { CompetitiveSelectionPanel } from "@/features/admin/competitive/CompetitiveSelectionPanel";
import { CompetitiveTeamPanel } from "@/features/admin/competitive/CompetitiveTeamPanel";
import { RoomHealthPanel } from "@/features/admin/dashboard/RoomHealthPanel";
import { ManualPlayerDialog } from "@/features/admin/players/ManualPlayerDialog";
import { PlayerRosterSection } from "@/features/admin/players/PlayerRosterSection";
import { createPlayerFallbackSnapshot } from "@/features/admin/players/playerFallback";
import { RoomEditSection, RoomSection, RoomStatusCard } from "@/features/admin/rooms/RoomSection";
import { RoomStatsCards } from "@/features/admin/rooms/RoomStatsCards";
import { AdminEmptyCard, AdminRoomLoadingCard } from "@/features/admin/shared/AdminEmptyStates";
import { SplitResultSection } from "@/features/admin/split/SplitResultSection";
import type {
  BalancedCompetitiveTeamGeneration,
  CompetitiveApplyPreview,
  CompetitiveSelectionPreviewRow,
  CompetitiveSelectionStatus,
} from "@/features/admin/competitive/types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useQuery, useMutation } from "convex/react";
import { anyApi } from "convex/server";
import {
  updatePlayer,
  deletePlayer,
  assignTeamsToPlayers,
  clearTeamAssignmentsForRoom,
  promotePlayerToTeam,
  substitutePlayer,
  assignRoomPlayerToTeamSlot,
  moveRoomPlayerToReserve,
  fetchPlayersByRoomHttp,
  countValidPlayersByRoomHttp,
  rowToPlayer,
  type ConvexPlayerRow,
  type Player,
  type CoreRole,
  type Status,
} from "@/lib/players";
import { derivePromotionRole, isExcludedFromActive } from "@/lib/player-status";
import {
  ADMIN_LABEL_DEFAULT,
  getAdminLabel,
  setAdminLabel as persistAdminLabel,
} from "@/lib/admin-session";
import {
  loginAdminWithPassword,
  loginAdmin,
  registerAdminAccount,
  getAdminToken,
  logoutAdmin,
  describeAdminAuthError,
} from "@/lib/admin-auth";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { logAdminAction } from "@/lib/audit-log";
import {
  splitTeams,
  splitTeamsIncremental,
  formatWhatsApp,
  exportCsv,
  type SplitResult,
} from "@/lib/team-splitter";
import { listRoomsHttp, rowToRoom, type ConvexRoomRow, type Room } from "@/lib/rooms";
import { extractErrorMessage } from "@/lib/errors";
import {
  type BrandedTeam,
  BRANDED_TEAMS,
  assessTeamCatalog,
  findBrandedTeamByName,
  getBrandedTeam,
  pickRandomBrandedTeams,
} from "@/lib/branded-teams";
import { resetTeamsForRoom } from "@/lib/reset-teams";
import { regenerateTeamAssignments } from "@/lib/regenerate-assignments";
import { deriveSplitResultFromPlayers } from "@/lib/derive-split-result";
import { getRoomEffectiveStatus } from "@/lib/roomTime";
import { getBracketBoard, resetBracket } from "@/lib/brackets";

// PIN constant intentionally removed — credentials are now compared
// server-side via the `auth.verifyAdminPin` Convex action against the
// `ADMIN_PIN` env var. The browser bundle never holds the PIN value.
// `src/lib/admin-auth.ts` handles legacy `pakLoginAdminUnlocked`
// flag clean-up so any tab that opened pre-deploy gets re-prompted
// on first hit.
const SELECTED_ROOM_STORAGE_KEY = "pakLoginAdminSelectedRoom";
// REFRESH_INTERVAL_MS removed — admin now uses Convex `useQuery`
// reactive subscriptions; data updates push over the websocket
// the moment any mutation lands. See `Dashboard()` below.

export function LegacyRoomToolsRoute({ initialRoom }: { initialRoom?: string }) {
  // Initial check + reactive: if a valid session token exists in
  // sessionStorage, render the dashboard immediately. The check
  // re-runs on focus so a token that expires while the tab is in
  // the background bumps the user back to PinGate on return.
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked) return <PinGate onUnlock={() => setUnlocked(true)} />;
  return <LegacyRoomToolsPage initialRoom={initialRoom} onLogout={() => setUnlocked(false)} />;
}

function PinGate({ onUnlock }: { onUnlock: () => void }) {
  // PIN-only login was disabled — the master PIN is now exclusively a
  // setup key for registering new admin accounts. Day-to-day access
  // requires a personal username + password so an attacker who learns
  // the PIN still hits a wall.
  const [mode, setMode] = useState<"login" | "pin" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setError("");
    setPassword("");
    setPin("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (mode === "login") {
        if (!username.trim() || !password) {
          setError("Username & password wajib diisi.");
          return;
        }
        await loginAdminWithPassword(username, password);
        onUnlock();
      } else if (mode === "pin") {
        if (!pin.trim()) {
          setError("PIN master wajib diisi.");
          return;
        }
        await loginAdmin(pin, label.trim() || undefined);
        onUnlock();
      } else {
        // register — gated by master PIN as setupKey
        if (!username.trim() || password.length < 8 || !pin.trim()) {
          setError("Lengkapi: username, password (min 8 karakter), PIN master.");
          return;
        }
        await registerAdminAccount(pin, username, password, label);
        await loginAdminWithPassword(username, password);
        onUnlock();
      }
    } catch (err) {
      setError(describeAdminAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const Tab = ({ m, children }: { m: typeof mode; children: React.ReactNode }) => (
    <button
      type="button"
      onClick={() => {
        setMode(m);
        reset();
      }}
      className={
        "flex-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors " +
        (mode === m
          ? "bg-[var(--surface-frame)] text-[var(--ink)]"
          : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
      }
    >
      {children}
    </button>
  );

  return (
    <main className="page-shell calm flex items-center justify-center">
      <form
        onSubmit={submit}
        className="soft-card mx-auto w-full p-6 sm:p-7"
        style={{ maxWidth: "min(420px, calc(100vw - 32px))" }}
      >
        <h1 className="hero-display-md" style={{ color: "var(--card-text)" }}>
          Admin Dashboard
        </h1>
        <p className="mt-2 text-sm" style={{ color: "var(--card-muted)" }}>
          {mode === "register"
            ? "Daftarkan akun admin baru (butuh PIN master)."
            : mode === "pin"
              ? "Masuk cepat pakai PIN master staging."
              : "Masuk ke admin Pak Login Pak."}
        </p>

        <div className="mt-4 inline-flex w-full rounded-full border border-[color:var(--line-strong)] bg-[var(--surface)] p-0.5">
          <Tab m="login">Login</Tab>
          <Tab m="pin">PIN</Tab>
          <Tab m="register">Daftar</Tab>
        </div>

        {mode === "pin" ? (
          <>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="soft-input mt-4"
              placeholder="Nama admin (opsional)"
              autoFocus
              disabled={submitting}
            />
            <input
              type="password"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                setError("");
              }}
              className="soft-input mt-2"
              placeholder="PIN master"
              autoComplete="off"
              disabled={submitting}
            />
          </>
        ) : (
          <>
            <input
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setError("");
              }}
              className="soft-input mt-4"
              placeholder="Username"
              autoComplete="username"
              autoFocus
              disabled={submitting}
            />
            <input
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError("");
              }}
              className="soft-input mt-2"
              placeholder={mode === "register" ? "Password baru (min 8)" : "Password"}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              disabled={submitting}
            />
            {mode === "register" && (
              <>
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="soft-input mt-2"
                  placeholder="Nama tampilan (opsional)"
                  disabled={submitting}
                />
                <input
                  type="password"
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    setError("");
                  }}
                  className="soft-input mt-2"
                  placeholder="PIN master (untuk otorisasi)"
                  disabled={submitting}
                />
              </>
            )}
          </>
        )}

        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
        <button type="submit" className="soft-button-primary mt-5" disabled={submitting}>
          {submitting
            ? "Memproses..."
            : mode === "pin"
              ? "Masuk dengan PIN"
              : mode === "register"
                ? "Daftar & Masuk"
                : "Masuk Dashboard"}
        </button>
      </form>
    </main>
  );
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
  const [result, setResult] = useState<SplitResult | null>(null);
  // Holds the randomly-selected branded identities for the current
  // result.teams[0..N-1]. Re-rolled on every Split / Reshuffle so the
  // same teams aren't always picked. Cleared on Reset.
  const [brandedSelection, setBrandedSelection] = useState<BrandedTeam[]>([]);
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
  // to the local label when there's no link (PIN-only sessions).
  const sessionToken = typeof window !== "undefined" ? getAdminToken() : null;
  const teamCatalogSettings = useQuery(anyApi.teams.getTeamCatalogSettings, {}) as
    | { catalog: Array<BrandedTeam & { active: boolean }> }
    | undefined;
  const activeTeamCatalog = useMemo(
    () =>
      teamCatalogSettings?.catalog.length
        ? teamCatalogSettings.catalog
            .filter((team) => team.active)
            .map(({ active: _active, ...team }) => team)
        : BRANDED_TEAMS,
    [teamCatalogSettings],
  );
  const [competitiveTopN, setCompetitiveTopN] = useState(3);
  const [competitivePreviewRequested, setCompetitivePreviewRequested] = useState(false);
  const [competitiveSaving, setCompetitiveSaving] = useState(false);
  const [competitiveTeamCount, setCompetitiveTeamCount] = useState(2);
  const [competitiveTeamSize, setCompetitiveTeamSize] = useState(5);
  const [competitiveIncludeFlex, setCompetitiveIncludeFlex] = useState(true);
  const [competitiveIncludeWaitlist, setCompetitiveIncludeWaitlist] = useState(false);
  const [competitiveTeamSaving, setCompetitiveTeamSaving] = useState(false);
  const [competitiveApplySaving, setCompetitiveApplySaving] = useState(false);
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
  const competitivePreview = useQuery(
    anyApi.competitive_selection.previewByRoom,
    selectedRoom && sessionToken && competitivePreviewRequested
      ? {
          adminToken: sessionToken,
          roomCode: selectedRoom.roomCode,
          topNPerRole: competitiveTopN,
        }
      : "skip",
  ) as CompetitiveSelectionPreviewRow[] | undefined;
  const competitiveSaved = useQuery(
    anyApi.competitive_selection.getSavedSelectionByRoom,
    selectedRoom && sessionToken
      ? {
          adminToken: sessionToken,
          roomCode: selectedRoom.roomCode,
        }
      : "skip",
  ) as CompetitiveSelectionPreviewRow[] | undefined;
  const runCompetitiveSelection = useMutation(anyApi.competitive_selection.runSelectionByRoom);
  const resetCompetitiveSelection = useMutation(anyApi.competitive_selection.resetSelectionByRoom);
  const overrideCompetitiveSelection = useMutation(
    anyApi.competitive_selection.overridePlayerSelection,
  );
  const competitiveTeamGeneration = useQuery(
    anyApi.competitive_selection.getBalancedTeamsByRoom,
    selectedRoom && sessionToken
      ? {
          adminToken: sessionToken,
          roomCode: selectedRoom.roomCode,
        }
      : "skip",
  ) as BalancedCompetitiveTeamGeneration | null | undefined;
  const competitiveApplyPreview = useQuery(
    anyApi.competitive_selection.getApplyPreviewByRoom,
    selectedRoom && sessionToken
      ? {
          adminToken: sessionToken,
          roomCode: selectedRoom.roomCode,
        }
      : "skip",
  ) as CompetitiveApplyPreview | undefined;
  const generateCompetitiveTeams = useMutation(
    anyApi.competitive_selection.generateBalancedTeamsByRoom,
  );
  const resetCompetitiveTeams = useMutation(anyApi.competitive_selection.resetBalancedTeamsByRoom);
  const applyCompetitiveTeams = useMutation(anyApi.competitive_selection.applyBalancedTeamsToSplit);

  async function runSavedCompetitiveSelection() {
    if (!selectedRoom || !sessionToken) return;
    setCompetitiveSaving(true);
    try {
      await runCompetitiveSelection({
        adminToken: sessionToken,
        roomCode: selectedRoom.roomCode,
        topNPerRole: competitiveTopN,
      });
      setCompetitivePreviewRequested(true);
      toast.success("Seleksi kompetitif tersimpan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal menyimpan seleksi."));
    } finally {
      setCompetitiveSaving(false);
    }
  }

  async function resetSavedCompetitiveSelection() {
    if (!selectedRoom || !sessionToken) return;
    setCompetitiveSaving(true);
    try {
      await resetCompetitiveSelection({
        adminToken: sessionToken,
        roomCode: selectedRoom.roomCode,
      });
      toast.success("Seleksi kompetitif direset.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal reset seleksi."));
    } finally {
      setCompetitiveSaving(false);
    }
  }

  async function overrideSavedCompetitiveSelection(
    playerId: string,
    selectionStatus: CompetitiveSelectionStatus,
    resetOverride = false,
  ) {
    if (!selectedRoom || !sessionToken) return;
    try {
      await overrideCompetitiveSelection({
        adminToken: sessionToken,
        roomCode: selectedRoom.roomCode,
        playerId,
        selectionStatus,
        resetOverride,
      });
      toast.success(resetOverride ? "Override direset." : "Status seleksi diubah.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal override seleksi."));
    }
  }

  async function generateSavedCompetitiveTeams() {
    if (!selectedRoom || !sessionToken) return;
    setCompetitiveTeamSaving(true);
    try {
      await generateCompetitiveTeams({
        adminToken: sessionToken,
        roomCode: selectedRoom.roomCode,
        teamCount: competitiveTeamCount,
        teamSize: competitiveTeamSize,
        includeFlex: competitiveIncludeFlex,
        includeWaitlist: competitiveIncludeWaitlist,
      });
      toast.success("Team kompetitif tersimpan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal generate team kompetitif."));
    } finally {
      setCompetitiveTeamSaving(false);
    }
  }

  async function resetSavedCompetitiveTeams() {
    if (!selectedRoom || !sessionToken) return;
    setCompetitiveTeamSaving(true);
    try {
      await resetCompetitiveTeams({
        adminToken: sessionToken,
        roomCode: selectedRoom.roomCode,
      });
      toast.success("Team kompetitif direset.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal reset team kompetitif."));
    } finally {
      setCompetitiveTeamSaving(false);
    }
  }

  async function applySavedCompetitiveTeamsToSplit() {
    if (!selectedRoom || !sessionToken) return;
    const confirmed = window.confirm(
      "Tindakan ini akan mengganti Hasil Split Team utama untuk room ini dengan Team Kompetitif yang sedang aktif.",
    );
    if (!confirmed) return;

    setCompetitiveApplySaving(true);
    try {
      const result = (await applyCompetitiveTeams({
        adminToken: sessionToken,
        roomCode: selectedRoom.roomCode,
        confirmReplaceExisting: true,
      })) as {
        appliedPlayerCount: number;
        clearedPreviousAssignmentCount: number;
        teamCount: number;
        warnings: string[];
        appliedAt: number;
      };
      toast.success(
        `Team kompetitif diterapkan: ${result.appliedPlayerCount} player, ${result.teamCount} team.`,
      );
      if (result.warnings.length > 0) {
        toast.warning(result.warnings.join(" "));
      }
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal menerapkan team kompetitif."));
    } finally {
      setCompetitiveApplySaving(false);
    }
  }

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
  }, [selectedRoomId]);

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
  }, [players, result]);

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
    const requested = initialRoom
      ? rooms.find((room) => room.roomCode === initialRoom || room.id === initialRoom)
      : null;
    if (requested) {
      if (requested.id !== selectedRoomId) setSelectedRoomId(requested.id);
      return;
    }
    if (selectedRoomId && rooms.some((r) => r.id === selectedRoomId)) return;
    const fallback = rooms.find((r) => r.status !== "Archived") ?? rooms[0] ?? null;
    setSelectedRoomId(fallback?.id ?? null);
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

  // Phase 7.2 — keep self-registered squads intact during Split (default off).
  async function handleSplit(reshuffle = false) {
    const eligible = players.filter((p) => p.is_valid);
    if (eligible.filter((p) => p.status !== "Cadangan").length < 5) {
      toast.error("Minimal butuh 5 player valid untuk split team.");
      return;
    }
    // Registered squads are ALWAYS kept intact when present — no manual
    // toggle. Solo-only rooms fall through to the normal balancer.
    const hasRegisteredTeams = eligible.some((p) => (p.registered_team_name ?? "").trim() !== "");
    // Split Team = incremental (existing teams frozen, only new players placed).
    // Acak Ulang (reshuffle) = full re-split (registered squads still kept intact).
    const split = reshuffle
      ? splitTeams(eligible, true, { preserveRegisteredTeams: hasRegisteredTeams })
      : splitTeamsIncremental(eligible, false);
    // Identity per team:
    //  - a preserved registered squad KEEPS its claimed branded identity
    //    (registered_team_name = a branded name they picked at signup);
    //  - solo-balanced teams get fresh random identities that don't
    //    collide with the claimed ones.
    const teamRegNames = split.teams.map((team) => {
      // Frozen team keeps its already-assigned identity…
      const assigned = team.slots.map((s) => (s.player?.team_name ?? "").trim()).filter(Boolean);
      if (assigned.length > 0 && assigned.every((n) => n === assigned[0])) return assigned[0];
      // …else a registered squad keeps the identity it claimed at signup.
      const names = team.slots
        .map((s) => (s.player?.registered_team_name ?? "").trim())
        .filter(Boolean);
      return names.length > 0 && names.every((n) => n === names[0]) ? names[0] : null;
    });
    const regNameSet = new Set(teamRegNames.filter((n): n is string => !!n));
    const generatedTeamCount = split.teams.length - teamRegNames.filter(Boolean).length;
    const catalogReadiness = assessTeamCatalog(
      generatedTeamCount,
      activeTeamCatalog.filter((team) => !regNameSet.has(team.name)),
    );
    if (!catalogReadiness.canAssignCatalog) {
      toast.error(catalogReadiness.blocker ?? "Catalog team belum cukup untuk split ini.");
      return;
    }
    const soloQueue = pickRandomBrandedTeams(
      activeTeamCatalog.length,
      Math.random,
      activeTeamCatalog,
    ).filter(
      (b) => !regNameSet.has(b.name),
    );
    let qi = 0;
    const branded: BrandedTeam[] = split.teams.map((_, i) =>
      teamRegNames[i]
        ? findBrandedTeamByName(teamRegNames[i] as string)
        : (soloQueue[qi++] ?? getBrandedTeam(i + 1)),
    );
    if (branded.some((team) => !team)) {
      toast.error("Catalog team belum cukup untuk split ini.");
      return;
    }
    setResult(split);
    setBrandedSelection(branded);

    // Persist branded team assignments for the public room view.
    // Non-fatal: admin's local result is still usable if Convex fails.
    if (!selectedRoom) return;
    const assignments: Array<{
      playerId: string;
      teamName: string;
      assignedRole: string;
    }> = [];
    for (const team of split.teams) {
      const brandForThisTeam = branded[team.index - 1];
      if (!brandForThisTeam) {
        toast.error("Catalog team belum cukup untuk split ini.");
        return;
      }
      for (const slot of team.slots) {
        if (slot.player) {
          assignments.push({
            playerId: slot.player.id,
            teamName: brandForThisTeam.name,
            // The role the splitter actually slotted them into. After
            // this persists, the public roster shows ONE role per
            // player instead of "Main / Secondary".
            assignedRole: slot.role,
          });
        }
      }
    }
    try {
      await regenerateTeamAssignments(selectedRoom.roomCode, assignments, {
        clearAssignments: clearTeamAssignmentsForRoom,
        assignAssignments: (rc, list) => assignTeamsToPlayers(rc, list),
      });
      void logAdminAction({
        roomId: selectedRoom.id,
        action: reshuffle ? "team.regenerate" : "team.split",
        actorLabel: adminLabel,
        targetType: "room",
        targetId: selectedRoom.id,
        targetLabel: `${split.teams.length} team`,
      });
      reload(false);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal simpan team ke Convex."));
    }
  }

  async function handleReset() {
    setResult(null);
    setBrandedSelection([]);
    if (!selectedRoom) return;
    try {
      // Reset Teams must clear BOTH player.teamName values AND the
      // existing bracket so the next Split + Generate Bracket starts
      // fresh with the new random team identities. Bug history: previous
      // version only cleared player.teamName, so the bracket kept the
      // old 4 names forever — making it look like Split always picked
      // the same teams.
      await resetTeamsForRoom(selectedRoom.roomCode, {
        clearAssignments: clearTeamAssignmentsForRoom,
        resetBracket,
      });
      void logAdminAction({
        roomId: selectedRoom.id,
        action: "team.reset",
        actorLabel: adminLabel,
        targetType: "room",
        targetId: selectedRoom.id,
      });
      reload(false);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal reset team di Convex."));
    }
  }

  async function handleCopyWA() {
    if (!result || !selectedRoom) return;
    try {
      await navigator.clipboard.writeText(
        formatWhatsApp(result, {
          title: selectedRoom.title,
          mabarTime: `${selectedRoom.matchTime} WIB`,
          // Pass the actual shuffled selection so the WhatsApp text
          // matches what's shown in the UI / persisted on players.
          teamNames: brandedSelection.map((b) => b.name),
        }),
      );
      toast.success("Format WhatsApp berhasil dicopy.");
    } catch {
      toast.error("Gagal copy ke clipboard.");
    }
  }

  function handleExportCsv() {
    const csv = exportCsv(players);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pak-login-${selectedRoom?.roomCode ?? "all"}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function toggleValid(p: Player) {
    try {
      const wasValid = p.is_valid;
      await updatePlayer(p.id, { is_valid: !wasValid });
      if (selectedRoom) {
        void logAdminAction({
          roomId: selectedRoom.id,
          action: wasValid ? "player.invalidate" : "player.restore_valid",
          actorLabel: adminLabel,
          targetType: "player",
          targetId: p.id,
          targetLabel: p.nickname,
        });
      }
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal update."));
    }
  }

  async function removePlayer(p: Player) {
    if (!confirm(`Hapus ${p.name} (${p.nickname})?`)) return;
    try {
      await deletePlayer(p.id);
      if (selectedRoom) {
        void logAdminAction({
          roomId: selectedRoom.id,
          action: "player.delete",
          actorLabel: adminLabel,
          targetType: "player",
          targetId: p.id,
          targetLabel: `${p.nickname} (${p.name})`,
        });
      }
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal hapus."));
    }
  }

  async function changeStatus(p: Player, nextStatus: string) {
    if (p.status === nextStatus) return;
    try {
      await updatePlayer(p.id, { status: nextStatus as Status });
      if (selectedRoom) {
        void logAdminAction({
          roomId: selectedRoom.id,
          action: "player.status",
          actorLabel: adminLabel,
          targetType: "player",
          targetId: p.id,
          targetLabel: `${p.nickname}: ${p.status} → ${nextStatus}`,
          before: p.status,
          after: nextStatus,
        });
      }
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal ubah status."));
    }
  }

  async function promoteCadangan(p: Player, teamName: string) {
    if (!selectedRoom) return;
    const role = derivePromotionRole(missingRolesByTeam[teamName] ?? "", p);
    try {
      await promotePlayerToTeam({
        roomCode: selectedRoom.roomCode,
        playerId: p.id,
        teamName,
        assignedRole: role,
      });
      void logAdminAction({
        roomId: selectedRoom.id,
        action: "player.promote",
        actorLabel: adminLabel,
        targetType: "player",
        targetId: p.id,
        targetLabel: `${p.nickname} → ${teamName}${role ? ` (${role})` : ""}`,
      });
      toast.success(`Promote ${p.nickname} ke ${teamName}.`);
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal promote cadangan."));
    }
  }

  async function assignPlayerToSlot(
    player: Player,
    teamName: string,
    role: CoreRole,
    knownTeamNames: string[],
  ) {
    if (!selectedRoom) return;
    try {
      await assignRoomPlayerToTeamSlot({
        roomId: selectedRoom.id,
        playerId: player.id,
        teamName,
        assignedRole: role,
        knownTeamNames,
      });
      toast.success(`${player.nickname} masuk ${teamName} (${role}).`);
      setResult(null);
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal assign player ke slot."));
      throw e;
    }
  }

  async function movePlayerBackToReserve(player: Player) {
    if (!selectedRoom) return;
    try {
      await moveRoomPlayerToReserve({
        roomId: selectedRoom.id,
        playerId: player.id,
      });
      toast.success(`${player.nickname} dipindah ke Cadangan.`);
      setResult(null);
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal pindah player ke Cadangan."));
      throw e;
    }
  }

  // Live Ganti Pemain — admin replaces an active team player with a
  // reserve in one mutation. Server-side validation in
  // `convex/substitute_guard.ts`. Bracket structure / match rows are
  // never touched.
  async function confirmSubstitute(
    outgoing: Player,
    incoming: Player,
    outgoingStatus: "Batal" | "No-show",
  ): Promise<boolean> {
    if (!selectedRoom) return false;
    try {
      await substitutePlayer({
        outgoingPlayerId: outgoing.id,
        incomingPlayerId: incoming.id,
        outgoingStatus,
      });
      void logAdminAction({
        roomId: selectedRoom.id,
        action: "player.substitute",
        actorLabel: adminLabel,
        targetType: "player",
        targetId: incoming.id,
        targetLabel: `${outgoing.nickname} → ${incoming.nickname} (team ${outgoing.team_name || "—"}, ${outgoingStatus})`,
        before: outgoing.nickname,
        after: incoming.nickname,
      });
      toast.success(
        `Ganti ${outgoing.nickname} → ${incoming.nickname} di team ${outgoing.team_name}.`,
      );
      reload();
      return true;
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal ganti pemain."));
      return false;
    }
  }

  // Teams with < 5 active players (where some Batal/No-show happened
  // after Split Team). Surface a "Promote ke <Team>" pill on each
  // Cadangan row in PlayerList.
  const { incompleteTeams, missingRolesByTeam } = useMemo(() => {
    if (!result || brandedSelection.length === 0) {
      return {
        incompleteTeams: [] as string[],
        missingRolesByTeam: {} as Record<string, string>,
      };
    }
    const incomplete: string[] = [];
    const missing: Record<string, string> = {};
    // Use the splitter's own team.slots structure as the source of
    // truth for which roles each team should have.
    for (const team of result.teams) {
      const branded = brandedSelection[team.index - 1] ?? getBrandedTeam(team.index);
      const teamPlayers = players.filter(
        (pl) => pl.team_name === branded.name && !isExcludedFromActive(pl.status),
      );
      if (teamPlayers.length < 5) {
        incomplete.push(branded.name);
        // Find which canonical role is missing — the first role from
        // team.slots.role that nobody on the active team is filling.
        const filledRoles = new Set(teamPlayers.map((pl) => pl.assigned_role).filter(Boolean));
        const slot = team.slots.find((s) => !filledRoles.has(s.role));
        missing[branded.name] = slot ? slot.role : "";
      }
    }
    return { incompleteTeams: incomplete, missingRolesByTeam: missing };
  }, [result, brandedSelection, players]);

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
