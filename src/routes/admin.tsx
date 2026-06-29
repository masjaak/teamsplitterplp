import { createFileRoute, Link } from "@tanstack/react-router";
import { RegisteredTeamsPanel } from "@/components/room/RegisteredTeamsPanel";
import { DuplicateReviewPanel } from "@/components/room/DuplicateReviewPanel";
import { AdminDashboardWidgets } from "@/components/admin/AdminDashboardWidgets";
import { AdminNav } from "@/components/admin/AdminNav";
import { RosterLockBadge } from "@/components/admin/RosterLockBadge";
import { CompetitiveSelectionPanel } from "@/features/admin/competitive/CompetitiveSelectionPanel";
import { CompetitiveTeamPanel } from "@/features/admin/competitive/CompetitiveTeamPanel";
import { ManualPlayerDialog } from "@/features/admin/players/ManualPlayerDialog";
import { PlayerRosterSection } from "@/features/admin/players/PlayerRosterSection";
import { RoomEditSection, RoomSection, RoomStatusCard } from "@/features/admin/rooms/RoomSection";
import { RoomStatsCards } from "@/features/admin/rooms/RoomStatsCards";
import { SplitResultSection } from "@/features/admin/split/SplitResultSection";
import type {
  BalancedCompetitiveTeamGeneration,
  CompetitiveApplyPreview,
  CompetitiveSelectionPreviewRow,
  CompetitiveSelectionStatus,
} from "@/features/admin/competitive/types";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { getRoomHealthCheck, type HealthSeverity, type HealthCheck } from "@/lib/room-health-check";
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
import { listAuditLogsByRoom, logAdminAction } from "@/lib/audit-log";
import { formatAuditLine, type AuditLogRow } from "@/lib/audit-log-format";
import { setPortalStatus, fetchMabarSettingsHttp } from "@/lib/mabar-settings";
import {
  PORTAL_DEFAULT_TITLE,
  PORTAL_DEFAULT_SUBTITLE,
  type PortalSettingsLike,
} from "@/lib/portal-gate";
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
  Upload,
  Trash2,
  X,
  Lock,
  Unlock,
  Wrench,
  LogOut,
  Trophy,
  ChevronRight,
} from "lucide-react";
import {
  type BrandedTeam,
  BRANDED_TEAMS,
  findBrandedTeamByName,
  getBrandedTeam,
  pickRandomBrandedTeams,
} from "@/lib/branded-teams";
import { resetTeamsForRoom } from "@/lib/reset-teams";
import { regenerateTeamAssignments } from "@/lib/regenerate-assignments";
import { deriveSplitResultFromPlayers } from "@/lib/derive-split-result";
import { getRoomEffectiveStatus } from "@/lib/roomTime";
import {
  getBracketBoard,
  resetBracket,
  type BracketRow,
  type BracketMatchRow,
} from "@/lib/brackets";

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

const ROOM_ACTION_BUTTON_CLASS =
  "room-action-button inline-flex items-center justify-center rounded-[12px] border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] shadow-sm transition hover:border-[var(--ink-muted)] hover:bg-[var(--surface-frame)] active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)] disabled:cursor-not-allowed disabled:opacity-50";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin — Pak Login Pak Team Splitter" },
      { name: "description", content: "Dashboard admin untuk split team mabar." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminRoute,
});

function AdminRoute() {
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
  return <Dashboard onLogout={() => setUnlocked(false)} />;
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
      <form onSubmit={submit} className="soft-card mx-auto w-full max-w-[420px] p-7">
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

function Dashboard({ onLogout }: { onLogout: () => void }) {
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
      Promise.all([
        fetchPlayersByRoomHttp(roomCode),
        countValidPlayersByRoomHttp(roomCode).catch(() => 0),
      ])
        .then(([fallbackPlayers, fallbackCount]) => {
          if (!cancelled) {
            setManualPlayers(fallbackPlayers);
            setManualValidCount(fallbackCount);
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
  }, [playerRows, selectedRoom]);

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
      const freshRooms = await listRoomsHttp();
      setManualRooms(freshRooms);
      setRoomsLoadError(null);
    } catch (err) {
      setRoomsLoadError(extractErrorMessage(err, "Gagal memuat ulang room staging."));
    } finally {
      setRefreshing(false);
    }
  }

  // Auto-select effect — picks an active room when reactive `rooms`
  // first loads, or when the previously-selected room disappears.
  useEffect(() => {
    if (!rooms.length) return;
    if (selectedRoomId && rooms.some((r) => r.id === selectedRoomId)) return;
    const fallback = rooms.find((r) => r.status !== "Archived") ?? rooms[0] ?? null;
    setSelectedRoomId(fallback?.id ?? null);
  }, [rooms, selectedRoomId]);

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
    setResult(split);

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
    const soloQueue = pickRandomBrandedTeams(BRANDED_TEAMS.length).filter(
      (b) => !regNameSet.has(b.name),
    );
    let qi = 0;
    const branded: BrandedTeam[] = split.teams.map((_, i) =>
      teamRegNames[i]
        ? findBrandedTeamByName(teamRegNames[i] as string)
        : (soloQueue[qi++] ?? getBrandedTeam(i + 1)),
    );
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
      const brandForThisTeam = branded[team.index - 1] ?? getBrandedTeam(team.index);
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
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-6xl">
        <header className="mb-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="hero-display-md">Admin Split Team</h1>
              <p className="mt-2 text-sm text-[var(--ink-secondary)] sm:text-base">
                Buat room mabar, share form link, kurasi player, lalu split team.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <AdminSessionLabelControl value={adminLabel} />
              <button
                type="button"
                onClick={() => {
                  void logoutAdmin();
                  onLogout();
                }}
                className="soft-button-secondary inline-flex items-center gap-1.5"
                title="Keluar dari sesi admin"
              >
                <LogOut className="h-4 w-4" /> Logout
              </button>
            </div>
          </div>
          <nav className="mt-4">
            <AdminNav currentPath="/admin" selectedRoomCode={selectedRoom?.roomCode} />
          </nav>
        </header>

        {/* Phase 6 — Live ops widgets (member growth, RSVP today,
            push subscribers, bracket pipeline). Reactive via Convex. */}
        <AdminDashboardWidgets />

        <PortalToggleCard />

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
          <EmptyCard>
            {roomsLoadError} Refresh halaman atau login ulang kalau sesi admin sudah kedaluwarsa.
          </EmptyCard>
        ) : loading && !selectedRoom ? (
          <div className="mt-4 soft-card p-4">
            <div className="space-y-3">
              <div className="h-3 w-44 rounded bg-[var(--surface-frame)] animate-pulse" />
              <div className="h-3 w-72 rounded bg-[var(--surface-frame)] animate-pulse" />
              <div className="h-3 w-52 rounded bg-[var(--surface-frame)] animate-pulse" />
            </div>
          </div>
        ) : !selectedRoom ? (
          <EmptyCard>
            Belum ada room aktif. Buat room mabar dulu untuk mulai mengumpulkan player.
          </EmptyCard>
        ) : (
          <>
            {/* Status card */}
            <RoomStatusCard room={selectedRoom} state={roomState} validCount={validCount} />

            {/* Edit room (was: Pengaturan Pendaftaran) */}
            <RoomEditSection
              room={selectedRoom}
              roomState={roomState}
              onSaved={() => reload(false)}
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
            />

            {/* Room Health — pre-mabar sanity check (admin-only,
             * non-blocking). Hidden when room is empty + no bracket. */}
            <RoomHealthPanel room={selectedRoom} players={players} />

            {/* Riwayat Admin — last 20 audit-log entries for this
             * room. Collapsed by default. Stamps actorLabel from the
             * AdminSessionLabelControl above. */}
            <AuditLogPanel roomId={selectedRoom.id} reloadSignal={players} />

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
            reload(false);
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
    </main>
  );
}

// ============================================================================
// Portal Toggle: maintenance gate for public homepage + room registration.
// Bracket public view, distribution map, and team detail share routes
// stay open. Admin always has access. Server-side defense-in-depth on
// `submitPlayerToRoom` / `submitTeamToRoom` mirrors the same flag.
// ============================================================================

function PortalToggleCard() {
  const settings = useQuery(anyApi.settings.getSettings, {}) as
    | (PortalSettingsLike & { _id?: string })
    | null
    | undefined;
  const [manualSettings, setManualSettings] = useState<
    (PortalSettingsLike & { _id?: string }) | null | undefined
  >();
  const [draftMessage, setDraftMessage] = useState<string>("");
  const [draftSubtext, setDraftSubtext] = useState<string>("");
  const [busy, setBusy] = useState<"open" | "maintenance" | null>(null);
  const [touched, setTouched] = useState(false);
  const displayedSettings = settings ?? manualSettings;

  useEffect(() => {
    if (settings !== undefined) {
      setManualSettings(undefined);
      return;
    }
    const t = window.setTimeout(() => {
      fetchMabarSettingsHttp()
        .then((s) => setManualSettings(s as PortalSettingsLike & { _id?: string }))
        .catch(() => {
          setManualSettings(null);
        });
    }, 150);
    return () => window.clearTimeout(t);
  }, [settings]);

  // Hydrate draft fields from settings on first arrival, but DON'T
  // overwrite user input mid-typing (admin might be editing the message
  // while a Convex update arrives).
  useEffect(() => {
    if (touched || !displayedSettings) return;
    setDraftMessage(displayedSettings.portalMessage ?? "");
    setDraftSubtext(displayedSettings.portalSubtext ?? "");
  }, [displayedSettings, touched]);

  const isMaintenance = displayedSettings?.portalStatus === "maintenance";
  const canEdit = displayedSettings !== undefined && displayedSettings !== null;

  async function applyStatus(status: "open" | "maintenance") {
    if (!displayedSettings || !displayedSettings._id) return;
    setBusy(status);
    try {
      await setPortalStatus({
        id: displayedSettings._id,
        status,
        message: status === "maintenance" ? draftMessage : undefined,
        subtext: status === "maintenance" ? draftSubtext : undefined,
      });
      toast.success(
        status === "maintenance"
          ? "Portal ditutup. Seluruh app PLP nge-block buat member & public."
          : "Portal dibuka. Member & public bisa akses app PLP lagi.",
      );
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal ubah status portal."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="mb-6">
      <div
        className={`soft-card overflow-hidden p-5 sm:p-6 ${
          isMaintenance ? "ring-1 ring-red-500/40" : ""
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isMaintenance ? "bg-red-500/15 text-red-700" : "bg-emerald-500/15 text-emerald-700"
              }`}
            >
              {isMaintenance ? (
                <Wrench className="h-5 w-5" aria-hidden />
              ) : (
                <Unlock className="h-5 w-5" aria-hidden />
              )}
            </div>
            <div className="min-w-0">
              <p className="eyebrow">Portal · Global Access</p>
              <h2 className="text-lg font-semibold text-[var(--ink)]">
                {isMaintenance ? "Portal Closed" : "Portal Open"}
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                {isMaintenance
                  ? "App PLP sedang ditutup sementara untuk member dan public. Admin tetap bisa akses dashboard."
                  : "Portal mengatur akses seluruh app PLP untuk member dan public, sesuai permission masing-masing."}
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wider ${
              isMaintenance ? "bg-red-500/15 text-red-700" : "bg-emerald-500/15 text-emerald-700"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isMaintenance ? "bg-red-500" : "bg-emerald-500"
              }`}
            />
            {isMaintenance ? "Maintenance" : "Open"}
          </span>
        </div>

        {/* Message editor — visible always so admin can prepare copy
            before flipping. Saved together with the toggle. */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Judul (max 120)
            </span>
            <input
              className="soft-input"
              placeholder={PORTAL_DEFAULT_TITLE}
              maxLength={120}
              value={draftMessage}
              onChange={(e) => {
                setDraftMessage(e.target.value);
                setTouched(true);
              }}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Subtitle (max 240)
            </span>
            <input
              className="soft-input"
              placeholder={PORTAL_DEFAULT_SUBTITLE}
              maxLength={240}
              value={draftSubtext}
              onChange={(e) => {
                setDraftSubtext(e.target.value);
                setTouched(true);
              }}
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-[var(--ink-muted)]">
          Kosongin = pakai pesan default ala bapak-bapak.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!isMaintenance ? (
            <button
              type="button"
              onClick={() => void applyStatus("maintenance")}
              disabled={busy !== null || !canEdit}
              className="soft-button-primary inline-flex items-center gap-2 !bg-red-600 !border-red-600 hover:!bg-red-700 hover:!border-red-700"
            >
              <Lock className="h-4 w-4" aria-hidden />
              {busy === "maintenance" ? "Menutup…" : "Tutup Portal"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void applyStatus("open")}
              disabled={busy !== null || !canEdit}
              className="soft-button-primary inline-flex items-center gap-2 !bg-emerald-600 !border-emerald-600 hover:!bg-emerald-700 hover:!border-emerald-700"
            >
              <Unlock className="h-4 w-4" aria-hidden />
              {busy === "open" ? "Membuka…" : "Buka Portal"}
            </button>
          )}
          {isMaintenance && touched && (
            <button
              type="button"
              onClick={() => void applyStatus("maintenance")}
              disabled={busy !== null || !canEdit}
              className="soft-button-secondary inline-flex items-center gap-2"
              title="Re-apply with the edited message"
            >
              {busy === "maintenance" ? "Update…" : "Update Pesan"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function EmptyCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-6 soft-card border-dashed p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

function SettingField({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

// ============================================================================
// Admin session label + Audit log panel
// ============================================================================
//
// Lightweight accountability layer (NOT auth). The label stamps each
// admin-initiated mutation as an entry in the auditLogs Convex table;
// the panel reads the latest 20 entries scoped to the active room.
// All localStorage / mutation logic lives in src/lib/admin-session.ts
// + src/lib/audit-log.ts; this module is just the UI layer.

function AdminSessionLabelControl({ value }: { value: string }) {
  // Read-only indicator. Identity is driven by the logged-in admin
  // account (synced from the `admins` record via getCurrentAdmin), so
  // it can't be hand-edited here — that keeps Riwayat Admin honest.
  return (
    <div
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--ink-secondary)]"
      title="Identitas admin yang sedang login — tercatat di Riwayat Admin."
    >
      <Lock className="h-3 w-3 text-[var(--ink-muted)]" aria-hidden />
      Admin aktif: <span className="text-[var(--ink)]">{value}</span>
    </div>
  );
}

function AuditLogPanel({
  roomId,
  reloadSignal,
}: {
  roomId: string;
  // Reactivity proxy — when this reference changes the panel re-fetches
  // (admin actions usually mutate the players array, so this is "did
  // anything happen recently?" without a heavy live subscription).
  reloadSignal: unknown;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!open) return;
    setLoading(true);
    (async () => {
      const fetched = await listAuditLogsByRoom(roomId, 20);
      if (cancelled) return;
      setRows(fetched);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, roomId, reloadSignal]);

  return (
    <section className="mb-6 soft-card p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 text-left"
        aria-expanded={open}
      >
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            Riwayat Admin
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            20 aksi admin terakhir di room ini. Bukan login — hanya label dari kolom &ldquo;Admin
            aktif&rdquo;.
          </p>
        </div>
        <span className="shrink-0 text-xs font-semibold text-[var(--ink-secondary)]">
          {open ? "Tutup" : "Buka"}
        </span>
      </button>
      {open && (
        <div className="mt-3 border-t border-[var(--line)] pt-3">
          {loading ? (
            <div className="text-xs text-muted-foreground">Memuat...</div>
          ) : rows.length === 0 ? (
            <div className="text-xs text-muted-foreground">Belum ada aksi admin di room ini.</div>
          ) : (
            <ul className="space-y-1.5">
              {rows.map((r) => (
                <li
                  key={r._id}
                  className="rounded-md bg-[var(--surface-frame)] px-3 py-1.5 text-xs text-[var(--ink-secondary)]"
                >
                  {formatAuditLine(r)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// Room Health panel — pre-mabar sanity check
// ============================================================================
//
// Compact admin-only panel that surfaces invariant violations the
// admin can fix BEFORE a mabar starts. Pure derivation via
// `getRoomHealthCheck` (16 specs); this component is just a thin
// renderer + a one-shot bracket fetch.
//
// Severity ladder mapped to badge tone:
//   ok      → "Sehat" (subtle green)
//   warning → "Perlu dicek" (amber)
//   error   → "Ada masalah" (red, must-fix)

function RoomHealthPanel({
  room,
  players,
}: {
  room: { roomCode: string; maxPlayers: number; status?: string };
  players: Player[];
}) {
  // Reactive bracket — same source the BracketSection subscribes to.
  // Convex de-duplicates identical subscriptions, so this doesn't
  // double the network cost.
  const board = useQuery(
    anyApi.brackets.getBracketBoard,
    room.roomCode ? { roomCode: room.roomCode } : "skip",
  ) as { bracket: BracketRow | null; matches: BracketMatchRow[] } | undefined;
  const matches = board?.matches ?? [];

  const health = useMemo(
    () => getRoomHealthCheck({ room, players, matches }),
    [room, players, matches],
  );

  // Hide the panel entirely when the room is empty AND has no
  // bracket — there's nothing to assess yet.
  if (players.length === 0 && matches.length === 0) return null;

  return (
    <section className="mb-6 soft-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            Room Health
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Cek otomatis sebelum mabar mulai. Tidak memblokir aksi.
          </p>
        </div>
        <HealthBadge severity={health.overall} />
      </div>
      {health.overall !== "ok" && (
        <ul className="mt-3 space-y-2">
          {health.checks
            .filter((c) => c.severity !== "ok")
            .map((c) => (
              <HealthCheckRow key={c.id} check={c} />
            ))}
        </ul>
      )}
    </section>
  );
}

function HealthBadge({ severity }: { severity: HealthSeverity }) {
  const { label, classes } = healthBadgeStyle(severity);
  return (
    <span
      className={
        "inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider " +
        classes
      }
    >
      {label}
    </span>
  );
}

function healthBadgeStyle(severity: HealthSeverity): {
  label: string;
  classes: string;
} {
  if (severity === "error") {
    return {
      label: "Ada masalah",
      classes: "border-destructive/40 bg-destructive/10 text-destructive",
    };
  }
  if (severity === "warning") {
    return {
      label: "Perlu dicek",
      // Amber via inline-safe Tailwind tokens already used elsewhere
      // in the app (status pills). Keeps the visual language calm.
      classes: "border-amber-300/60 bg-amber-50 text-amber-700",
    };
  }
  return {
    label: "Sehat",
    classes: "border-emerald-300/60 bg-emerald-50 text-emerald-700",
  };
}

function HealthCheckRow({ check }: { check: HealthCheck }) {
  const isError = check.severity === "error";
  return (
    <li
      className={
        "rounded-lg border px-3 py-2 text-xs " +
        (isError
          ? "border-destructive/40 bg-destructive/5 text-destructive"
          : "border-amber-200/60 bg-amber-50/60 text-amber-800")
      }
    >
      <div className="font-semibold">{check.message}</div>
      {check.details && check.details.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {check.details.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

export { BracketAdminSection as BracketSection } from "@/features/admin/bracket/BracketAdminSection";
