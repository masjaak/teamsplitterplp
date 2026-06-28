import { createFileRoute, Link } from "@tanstack/react-router";
import { RegisteredTeamsPanel } from "@/components/room/RegisteredTeamsPanel";
import { DuplicateReviewPanel } from "@/components/room/DuplicateReviewPanel";
import { AdminDashboardWidgets } from "@/components/admin/AdminDashboardWidgets";
import { AdminNav } from "@/components/admin/AdminNav";
import { RosterLockBadge } from "@/components/admin/RosterLockBadge";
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
  listEligibleSubstitutes,
  searchManualRoomPlayerCandidates,
  addManualPlayerToRoom,
  fetchPlayersByRoomHttp,
  countValidPlayersByRoomHttp,
  ROLES,
  CORE_ROLES,
  RANKS,
  STATUSES,
  ADMIN_STATUS_OPTIONS,
  rowToPlayer,
  type ConvexPlayerRow,
  type Player,
  type Role,
  type CoreRole,
  type Rank,
  type Status,
  type ManualRoomPlayerCandidate,
} from "@/lib/players";
import { derivePromotionRole, isExcludedFromActive } from "@/lib/player-status";
import { planAutoAssignRoomPlayersToTeamSlots } from "@/lib/auto-assign-team-slots";
import { getMvpCandidates } from "@/lib/mvp-candidates";
import { getRoomHealthCheck, type HealthSeverity, type HealthCheck } from "@/lib/room-health-check";
import { canConfirmRoomDelete } from "@/lib/room-delete-confirm";
import { BracketBoardView } from "@/components/bracket/BracketBoardView";
import { DoubleElimBoard } from "@/components/bracket/DoubleElimBoard";
import { TournamentBuilderPanel } from "@/components/bracket/TournamentBuilderPanel";
import { TeamLineupSheet } from "@/components/bracket/TeamLineupSheet";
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
import { MOODS, type Mood } from "@/lib/mood";
import { cleanRankStarsValue, formatRankWithStars, isMythicRank } from "@/lib/rank-stars";
import {
  splitTeams,
  splitTeamsIncremental,
  formatWhatsApp,
  exportCsv,
  type SplitResult,
  type Team,
} from "@/lib/team-splitter";
import {
  listRoomsHttp,
  createRoom,
  updateRoom,
  closeRoom,
  openRoom,
  archiveRoom,
  finishRoom,
  deleteRoomWithCascade,
  buildRoomFormUrl,
  rowToRoom,
  type ConvexRoomRow,
  type Room,
} from "@/lib/rooms";
import { normalizeRoomSlug, validateRoomSlug } from "@/lib/room-slug";
import { extractErrorMessage } from "@/lib/errors";
import { compressImageToOgSize } from "@/lib/compress-image";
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
  ChevronDown,
  UserPlus,
  Search,
  Check,
} from "lucide-react";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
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
import { TeamBadge } from "@/components/ui/team-badge";
import {
  formatRoomSchedule,
  getRoomEffectiveStatus,
  nextDefaultSchedule,
  tzOffsetForLabel,
  type TzLabel,
  type EffectiveStatus,
} from "@/lib/roomTime";
import {
  getBracketBoard,
  createBracketFromGeneratedTeams,
  resetBracket,
  updateMatchResult,
  setMatchTime,
  setMatchTimesBulk,
  resetMatchResult,
  setMatchMvp,
  groupByRound,
  roundLabel,
  formatBracketWhatsApp,
  type BracketRow,
  type BracketMatchRow,
} from "@/lib/brackets";
import { computeAutoSchedule, isoToLocalInput } from "@/lib/match-schedule";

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

const DEFAULT_CLOSED_MESSAGE =
  "Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.";

const ROOM_ACTION_BUTTON_CLASS =
  "room-action-button inline-flex items-center justify-center rounded-[12px] border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] shadow-sm transition hover:border-[var(--ink-muted)] hover:bg-[var(--surface-frame)] active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)] disabled:cursor-not-allowed disabled:opacity-50";
const ROOM_ACTION_DESTRUCTIVE_BUTTON_CLASS =
  "room-action-button-destructive inline-flex items-center justify-center rounded-[12px] border border-red-500/40 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 shadow-sm transition hover:border-red-600/60 hover:bg-red-100 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)] disabled:cursor-not-allowed disabled:opacity-50";

// ---------------------------------------------------------------------------
// datetime-local <-> ISO helpers
//
// We treat the datetime-local input value ("YYYY-MM-DDTHH:mm") as the wall-
// clock time IN THE ROOM'S CHOSEN TIMEZONE — independent of the admin's
// browser timezone. That's the simplest mental model for admins entering
// "Mabar jam 21:00 WIB" while traveling on WITA time.
// ---------------------------------------------------------------------------

function isoToLocalDatetime(iso: string | undefined): string {
  if (!iso) return "";
  // Strip everything after the minute. Works because all our ISO strings
  // are "YYYY-MM-DDTHH:mm:ss±HH:MM".
  return iso.length >= 16 ? iso.slice(0, 16) : "";
}

function localDatetimeToIso(local: string, tzLabel: TzLabel): string {
  if (!local) return "";
  // local is "YYYY-MM-DDTHH:mm". Append seconds + the room's tz offset.
  return `${local}:00${tzOffsetForLabel(tzLabel)}`;
}

function localTimeOnly(local: string): string {
  // Extract "HH.MM" from "YYYY-MM-DDTHH:mm". Used to keep the legacy
  // matchTime / registrationDeadline columns populated for backward compat.
  if (local.length < 16) return "";
  const hh = local.slice(11, 13);
  const mm = local.slice(14, 16);
  return `${hh}.${mm}`;
}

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

type FilterTab = "all" | Status | "Invalid";

type CompetitiveSelectionStatus = "Selected" | "Waitlist" | "Needs Review" | "Eliminated";

type CompetitiveSelectionPreviewRow = {
  playerId: string;
  name: string;
  nickname: string;
  mainRole: string | null;
  secondaryRole?: string | null;
  roleUsed?: string | null;
  fallbackUsed?: boolean;
  mainRoleSnapshot?: string | null;
  secondaryRoleSnapshot?: string | null;
  rank: string | null;
  rankStars: number;
  rankScore: number | null;
  selectionStatus: CompetitiveSelectionStatus;
  selectionReason: string;
  rankPositionInRole: number | null;
  manualOverride?: boolean;
  overrideReason?: string | null;
  manualEntrySource?: string | null;
};

type BalancedCompetitiveTeamGeneration = {
  generationId: string;
  teamCount: number;
  teamSize: number;
  includeFlex: boolean;
  includeWaitlist: boolean;
  generatedAt: number;
  generatedByAdmin: string;
  teams: Array<{
    teamName: string;
    teamIndex: number;
    totalScore: number;
    averageScore: number;
    scoreGapFromAverage: number;
    roleCoverage: string[];
    players: Array<{
      playerId: string;
      name: string;
      nickname: string;
      mainRole: string;
      rank: string;
      rankStars: number;
      rankScore: number;
      assignedCompetitiveRole: string;
      competitiveRole?: string | null;
      fallbackUsed?: boolean;
      mainRoleSnapshot?: string | null;
      secondaryRoleSnapshot?: string | null;
    }>;
  }>;
  warnings: string[];
  averageScore: number;
  scoreGap: number;
};

type CompetitiveApplyPreview = {
  hasActiveGeneration: boolean;
  existingAssignments: number;
  appliedPlayerCount: number;
  teamCount: number;
  warnings: string[];
};

function CompetitiveSelectionPreviewPanel({
  topN,
  onTopNChange,
  requested,
  onPreview,
  onRunSelection,
  onResetSelection,
  onOverride,
  rows,
  savedRows,
  disabled,
  saving,
}: {
  topN: number;
  onTopNChange: (value: number) => void;
  requested: boolean;
  onPreview: () => void;
  onRunSelection: () => void;
  onResetSelection: () => void;
  onOverride: (
    playerId: string,
    status: CompetitiveSelectionStatus,
    resetOverride?: boolean,
  ) => void;
  rows: CompetitiveSelectionPreviewRow[] | undefined;
  savedRows: CompetitiveSelectionPreviewRow[] | undefined;
  disabled: boolean;
  saving: boolean;
}) {
  const roleOrder = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner", "Flex"];
  const displayRows = savedRows && savedRows.length > 0 ? savedRows : rows;
  const grouped = useMemo(() => {
    const map = new Map<string, CompetitiveSelectionPreviewRow[]>();
    for (const row of displayRows ?? []) {
      const key =
        row.selectionStatus === "Needs Review"
          ? "Needs Review"
          : (row.roleUsed ?? row.mainRole ?? "Needs Review");
      map.set(key, [...(map.get(key) ?? []), row]);
    }
    return map;
  }, [displayRows]);
  const orderedGroups = [
    ...roleOrder.filter((role) => grouped.has(role)),
    ...(grouped.has("Needs Review") ? ["Needs Review"] : []),
  ];

  return (
    <section className="mb-6">
      <div className="mb-3 grid gap-3 lg:grid-cols-[minmax(260px,1fr)_auto] lg:items-start">
        <div className="max-w-xl">
          <h2 className="text-lg font-semibold text-[var(--ink)]">Seleksi Kompetitif</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Sortir pemain dari rank, role utama, dan role cadangan.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Role cadangan dipakai kalau slot role utama penuh.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-[auto_1fr] lg:flex lg:items-end lg:justify-end">
          <label className="text-xs font-semibold text-muted-foreground">
            Top per role
            <input
              type="number"
              min={1}
              max={10}
              value={topN}
              onChange={(e) => onTopNChange(Math.max(1, Number(e.target.value) || 1))}
              className="soft-input mt-1 h-10 w-24 px-3 py-2 text-sm"
              disabled={disabled}
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-3 lg:flex lg:items-center lg:justify-end">
            <button
              type="button"
              onClick={onPreview}
              disabled={disabled}
              className="btn-secondary h-10 w-full !px-4 text-sm disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              Preview Seleksi
            </button>
            <button
              type="button"
              onClick={onRunSelection}
              disabled={disabled || saving}
              className="soft-button-primary !min-h-10 w-full !px-4 !py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50 sm:!w-auto"
            >
              {saving ? "Menyimpan..." : "Simpan / Jalankan Seleksi"}
            </button>
            <button
              type="button"
              onClick={onResetSelection}
              disabled={disabled || saving || !savedRows?.length}
              className="btn-secondary h-9 w-full !px-3 !py-2 text-xs text-destructive disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              Reset Seleksi
            </button>
          </div>
        </div>
      </div>

      {!requested && !savedRows?.length ? (
        <EmptyCard>Klik Preview Seleksi untuk melihat kandidat per role.</EmptyCard>
      ) : displayRows === undefined ? (
        <div className="soft-card p-4">
          <div className="space-y-3">
            <div className="h-3 w-52 animate-pulse rounded bg-[var(--surface-frame)]" />
            <div className="h-3 w-80 max-w-full animate-pulse rounded bg-[var(--surface-frame)]" />
          </div>
        </div>
      ) : displayRows.length === 0 ? (
        <EmptyCard>Tidak ada player valid untuk preview seleksi.</EmptyCard>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {orderedGroups.map((role) => {
            const groupRows = grouped.get(role) ?? [];
            return (
              <div
                key={role}
                className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4"
              >
                <h3 className="text-sm font-semibold text-[var(--ink)]">{role}</h3>
                <ol className="mt-3 space-y-2">
                  {groupRows.map((row, index) => (
                    <CompetitiveSelectionRowItem
                      key={row.playerId}
                      row={row}
                      index={index}
                      hasSavedRows={Boolean(savedRows?.length)}
                      onOverride={onOverride}
                    />
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CompetitiveSelectionRowItem({
  row,
  index,
  hasSavedRows,
  onOverride,
}: {
  row: CompetitiveSelectionPreviewRow;
  index: number;
  hasSavedRows: boolean;
  onOverride: (
    playerId: string,
    status: CompetitiveSelectionStatus,
    resetOverride?: boolean,
  ) => void;
}) {
  const usedRoleLabel = row.selectionStatus === "Selected" ? (row.roleUsed ?? "—") : "—";
  const fallbackNote = row.fallbackUsed ? " · Masuk lewat role cadangan" : "";

  return (
    <li className="flex min-w-0 items-start justify-between gap-3 text-sm">
      <div className="min-w-0">
        <span className="text-muted-foreground">{row.rankPositionInRole ?? index + 1}.</span>{" "}
        <span className="font-medium text-[var(--ink)]">{row.nickname}</span>
        <span className="text-muted-foreground">
          {" "}
          - {formatRankWithStars(row.rank ?? "Rank belum diisi", row.rankStars)}
        </span>
        {row.manualEntrySource ? (
          <span className="ml-1 text-xs text-muted-foreground">({row.manualEntrySource})</span>
        ) : null}
        <div className="mt-0.5 text-xs text-muted-foreground">
          Main: {row.mainRoleSnapshot ?? row.mainRole ?? "—"} · Backup:{" "}
          {row.secondaryRoleSnapshot ?? row.secondaryRole ?? "—"} · Dipakai sebagai: {usedRoleLabel}
        </div>
        <div className="mt-0.5 text-xs text-muted-foreground">
          {row.selectionReason}
          {fallbackNote}
          {row.manualOverride ? " · override admin" : ""}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <SelectionStatusBadge status={row.selectionStatus} />
        {hasSavedRows ? (
          <SoftSelect
            value={row.selectionStatus}
            onValueChange={(value) => onOverride(row.playerId, value as CompetitiveSelectionStatus)}
            size="sm"
            align="end"
            triggerClassName="min-w-[104px]"
          >
            <SoftSelectItem value="Selected">Selected</SoftSelectItem>
            <SoftSelectItem value="Waitlist">Waitlist</SoftSelectItem>
            <SoftSelectItem value="Needs Review">Needs Review</SoftSelectItem>
          </SoftSelect>
        ) : null}
        {row.manualOverride ? (
          <button
            type="button"
            onClick={() => onOverride(row.playerId, row.selectionStatus, true)}
            className="text-[11px] font-semibold text-muted-foreground underline"
          >
            Reset Override
          </button>
        ) : null}
      </div>
    </li>
  );
}

function SelectionStatusBadge({ status }: { status: CompetitiveSelectionStatus }) {
  const className =
    status === "Selected"
      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
      : status === "Waitlist"
        ? "border-amber-300 bg-amber-50 text-amber-800"
        : "border-rose-300 bg-rose-50 text-rose-700";
  return (
    <span
      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${className}`}
    >
      {status}
    </span>
  );
}

function BalancedCompetitiveTeamsPanel({
  teamCount,
  teamSize,
  includeFlex,
  includeWaitlist,
  generation,
  applyPreview,
  disabled,
  saving,
  applying,
  onTeamCountChange,
  onTeamSizeChange,
  onIncludeFlexChange,
  onIncludeWaitlistChange,
  onGenerate,
  onReset,
  onApply,
}: {
  teamCount: number;
  teamSize: number;
  includeFlex: boolean;
  includeWaitlist: boolean;
  generation: BalancedCompetitiveTeamGeneration | null | undefined;
  applyPreview: CompetitiveApplyPreview | undefined;
  disabled: boolean;
  saving: boolean;
  applying: boolean;
  onTeamCountChange: (value: number) => void;
  onTeamSizeChange: (value: number) => void;
  onIncludeFlexChange: (value: boolean) => void;
  onIncludeWaitlistChange: (value: boolean) => void;
  onGenerate: () => void;
  onReset: () => void;
  onApply: () => void;
}) {
  return (
    <section className="mb-6">
      <div className="mb-3 grid gap-3 xl:grid-cols-[minmax(280px,1fr)_auto] xl:items-start">
        <div className="max-w-xl">
          <h2 className="text-lg font-semibold text-[var(--ink)] lg:whitespace-nowrap">
            Generate Team Kompetitif
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Bagi pemain Selected ke team yang lebih rata.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Preview dulu, belum mengubah bracket.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-4 xl:flex xl:items-end xl:justify-end">
          <label className="text-xs font-semibold text-muted-foreground">
            Team count
            <input
              type="number"
              min={1}
              max={32}
              value={teamCount}
              onChange={(e) => onTeamCountChange(Math.max(1, Number(e.target.value) || 1))}
              className="soft-input mt-1 h-10 w-24 px-3 py-2 text-sm"
              disabled={disabled}
            />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">
            Team size
            <input
              type="number"
              min={1}
              max={10}
              value={teamSize}
              onChange={(e) => onTeamSizeChange(Math.max(1, Number(e.target.value) || 5))}
              className="soft-input mt-1 h-10 w-24 px-3 py-2 text-sm"
              disabled={disabled}
            />
          </label>
          <label className="flex h-10 items-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-muted-foreground">
            <input
              type="checkbox"
              checked={includeFlex}
              onChange={(e) => onIncludeFlexChange(e.target.checked)}
              disabled={disabled}
            />
            Flex fill
          </label>
          <label className="flex h-10 items-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-muted-foreground">
            <input
              type="checkbox"
              checked={includeWaitlist}
              onChange={(e) => onIncludeWaitlistChange(e.target.checked)}
              disabled={disabled}
            />
            Waitlist
          </label>
          <div className="grid gap-2 sm:col-span-4 sm:grid-cols-[auto_auto] sm:justify-end xl:col-span-1 xl:flex xl:items-center xl:justify-end">
            <button
              type="button"
              onClick={onGenerate}
              disabled={disabled || saving || applying}
              className="soft-button-primary !min-h-10 w-full !px-5 !py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50 sm:!w-auto"
            >
              {saving ? "Generate..." : "Generate Team"}
            </button>
            <button
              type="button"
              onClick={onReset}
              disabled={disabled || saving || applying || !generation}
              className="btn-secondary h-9 w-full !px-3 !py-2 text-xs text-destructive disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              Reset Team Kompetitif
            </button>
          </div>
        </div>
      </div>

      <div className="mb-3 rounded-[12px] border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-900">
        Team Kompetitif masih preview. Tekan apply untuk mengganti Hasil Split Team utama.
      </div>

      {generation === undefined ? (
        <div className="soft-card p-4">
          <div className="space-y-3">
            <div className="h-3 w-52 animate-pulse rounded bg-[var(--surface-frame)]" />
            <div className="h-3 w-80 max-w-full animate-pulse rounded bg-[var(--surface-frame)]" />
          </div>
        </div>
      ) : !generation ? (
        <EmptyCard>Belum ada hasil team kompetitif tersimpan.</EmptyCard>
      ) : (
        <div className="space-y-3">
          <div className="rounded-[12px] border border-amber-300/70 bg-amber-50/80 p-4">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
              <div>
                <h3 className="text-sm font-semibold text-amber-950">
                  Terapkan ke Hasil Split Team utama
                </h3>
                <p className="mt-1 text-sm text-amber-900">
                  Ganti Hasil Split Team utama dengan Team Kompetitif yang aktif.
                </p>
                <p className="mt-1 text-xs text-amber-800">
                  {applyPreview
                    ? `${applyPreview.appliedPlayerCount} player siap diterapkan dari ${applyPreview.teamCount} team.${
                        applyPreview.existingAssignments > 0
                          ? ` ${applyPreview.existingAssignments} assignment lama akan diganti.`
                          : ""
                      }`
                    : "Memeriksa status apply..."}
                </p>
              </div>
              <button
                type="button"
                onClick={onApply}
                disabled={disabled || saving || applying || !generation}
                className="h-10 rounded-[10px] bg-amber-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50 md:justify-self-end"
              >
                {applying ? "Menerapkan..." : "Terapkan ke Hasil Split Team"}
              </button>
            </div>
          </div>
          {generation.warnings.length > 0 ? (
            <div className="rounded-[12px] border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-900">
              <div className="font-semibold">Warnings</div>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {generation.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="grid gap-3 lg:grid-cols-2">
            {generation.teams.map((team) => (
              <div
                key={team.teamIndex}
                className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--ink)]">{team.teamName}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Total score {team.totalScore.toLocaleString("id-ID")} · gap{" "}
                      {team.scoreGapFromAverage.toLocaleString("id-ID")}
                    </p>
                  </div>
                  <span className="rounded-full border border-[var(--line)] px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                    {team.roleCoverage.length}/5 role
                  </span>
                </div>
                <ol className="mt-3 space-y-2">
                  {team.players.map((player) => (
                    <li
                      key={player.playerId}
                      className="flex min-w-0 items-start justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-[var(--ink)]">{player.nickname}</span>
                        <span className="text-muted-foreground"> · {player.name}</span>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {player.assignedCompetitiveRole} ·{" "}
                          {formatRankWithStars(player.rank, player.rankStars)}
                          {player.fallbackUsed ? " · via role cadangan" : ""}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {player.rankScore.toLocaleString("id-ID")}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** One team's lineup as a collapsible card. Collapsed shows just the
 *  badge + player count so 20 teams don't force endless scrolling; click
 *  the header to reveal the full roster. */
function CollapsibleTeamCard({ team, branded }: { team: Team; branded: BrandedTeam }) {
  const [open, setOpen] = useState(false);
  const filled = team.slots.filter((s) => s.player).length;
  return (
    <div className="soft-card overflow-hidden self-start">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 p-4 text-left transition-colors hover:bg-[var(--surface-frame)]"
        aria-expanded={open}
      >
        <TeamBadge team={branded} size="md" />
        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          {open ? team.note : `${filled} pemain`}
          <ChevronDown
            className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
            aria-hidden
          />
        </span>
      </button>
      {open && (
        <ul className="space-y-1.5 border-t border-[var(--line)] px-4 pb-4 pt-3 text-sm">
          {team.slots.map((slot, i) => (
            <li key={i} className="flex justify-between gap-2">
              <span className="font-medium text-muted-foreground">{slot.role}</span>
              <span className="truncate text-right">
                {slot.player ? (
                  <>
                    {slot.player.name}{" "}
                    <span className="text-muted-foreground">/ {slot.player.nickname}</span>{" "}
                    <span className="text-xs text-muted-foreground">· {slot.player.rank}</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TeamSlotManager({
  result,
  brandedSelection,
  players,
  onAssign,
  onReserve,
}: {
  result: SplitResult | null;
  brandedSelection: BrandedTeam[];
  players: Player[];
  onAssign: (
    player: Player,
    teamName: string,
    role: CoreRole,
    knownTeamNames: string[],
  ) => Promise<void>;
  onReserve: (player: Player) => Promise<void>;
}) {
  const [draftBySlot, setDraftBySlot] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [autoBusy, setAutoBusy] = useState(false);
  const availablePlayers = useMemo(
    () =>
      players
        .filter((p) => p.is_valid && !isExcludedFromActive(p.status) && !p.team_name)
        .sort((a, b) => a.nickname.localeCompare(b.nickname)),
    [players],
  );
  const teamNames = useMemo(
    () =>
      result?.teams.map((team) => {
        const branded = brandedSelection[team.index - 1] ?? getBrandedTeam(team.index);
        return branded.name;
      }) ?? [],
    [brandedSelection, result],
  );

  async function autoAssignSlots() {
    const plan = planAutoAssignRoomPlayersToTeamSlots({
      result,
      teamNames,
      players,
    });
    if (plan.assignments.length === 0) {
      toast.error(plan.message);
      return;
    }

    setAutoBusy(true);
    try {
      for (const assignment of plan.assignments) {
        const player = players.find((p) => p.id === assignment.playerId);
        if (!player) continue;
        await onAssign(player, assignment.teamName, assignment.assignedRole, teamNames);
      }
      toast.success(plan.message);
    } catch {
      // onAssign already surfaces the Convex error; stop the batch.
    } finally {
      setAutoBusy(false);
    }
  }

  if (!result) {
    return (
      <section className="mb-6">
        <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">Kelola Slot Team</h2>
        <EmptyCard>
          Belum ada team/slot untuk room ini. Generate/split team dulu sebelum assign slot.
        </EmptyCard>
      </section>
    );
  }

  async function submitSlot(slotKey: string, teamName: string, role: CoreRole) {
    const playerId = draftBySlot[slotKey] ?? "";
    const player = availablePlayers.find((p) => p.id === playerId);
    if (!player) {
      toast.error("Pilih player dulu.");
      return;
    }
    setBusyKey(slotKey);
    try {
      await onAssign(player, teamName, role, teamNames);
      setDraftBySlot((current) => ({ ...current, [slotKey]: "" }));
    } finally {
      setBusyKey(null);
    }
  }

  async function moveToReserve(slotKey: string, player: Player) {
    setBusyKey(slotKey);
    try {
      await onReserve(player);
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section className="mb-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[var(--ink)]">Kelola Slot Team</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Assign player ke slot kosong atau pindahkan kembali ke Cadangan.
          </p>
        </div>
        <span className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-muted-foreground">
          {availablePlayers.length} cadangan tersedia
        </span>
        <button
          type="button"
          onClick={() => void autoAssignSlots()}
          disabled={autoBusy || availablePlayers.length === 0}
          className="soft-button-primary inline-flex items-center justify-center text-xs disabled:cursor-not-allowed disabled:opacity-50"
        >
          {autoBusy ? "Auto assign..." : "Auto Assign Slot"}
        </button>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {result.teams.map((team) => {
          const branded = brandedSelection[team.index - 1] ?? getBrandedTeam(team.index);
          const teamName = teamNames[team.index - 1] ?? branded.name;
          return (
            <div key={team.index} className="soft-card overflow-hidden">
              <div className="border-b border-[var(--line)] p-4">
                <TeamBadge team={branded} size="md" />
              </div>
              <div className="divide-y divide-[var(--line)]">
                {team.slots.map((slot) => {
                  const role = (CORE_ROLES as readonly string[]).includes(slot.role)
                    ? (slot.role as CoreRole)
                    : null;
                  const slotKey = `${teamName}:${slot.role}`;
                  const busy = busyKey === slotKey;
                  return (
                    <div
                      key={slotKey}
                      className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {slot.role}
                        </div>
                        {slot.player ? (
                          <div className="mt-1 min-w-0">
                            <div className="truncate text-sm font-semibold text-[var(--ink)]">
                              {slot.player.nickname}
                            </div>
                            <div className="truncate text-xs text-muted-foreground">
                              {slot.player.name} · {slot.player.rank}
                            </div>
                          </div>
                        ) : (
                          <div className="mt-1 text-sm text-muted-foreground">Slot kosong</div>
                        )}
                      </div>

                      {slot.player ? (
                        <button
                          type="button"
                          onClick={() => void moveToReserve(slotKey, slot.player as Player)}
                          disabled={busy}
                          className="soft-button-secondary shrink-0 text-xs"
                        >
                          {busy ? "Memindahkan..." : "Jadikan Cadangan"}
                        </button>
                      ) : role ? (
                        <div className="flex w-full gap-2 sm:w-auto">
                          <select
                            value={draftBySlot[slotKey] ?? ""}
                            onChange={(e) =>
                              setDraftBySlot((current) => ({
                                ...current,
                                [slotKey]: e.target.value,
                              }))
                            }
                            disabled={busy || availablePlayers.length === 0}
                            className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15 disabled:cursor-not-allowed disabled:opacity-60 sm:w-56"
                          >
                            <option value="">
                              {availablePlayers.length ? "Pilih cadangan" : "Tidak ada cadangan"}
                            </option>
                            {availablePlayers.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nickname} · {p.main_role} · {p.status}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void submitSlot(slotKey, teamName, role)}
                            disabled={busy || !draftBySlot[slotKey]}
                            className="btn-secondary shrink-0 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {busy ? "Assign..." : "Assign"}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-destructive">Role tidak valid</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 soft-card p-4">
        <div className="mb-2 text-sm font-semibold text-[var(--ink)]">
          Cadangan / Belum Masuk Slot
        </div>
        {availablePlayers.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Tidak ada player valid yang belum masuk team.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {availablePlayers.map((p) => (
              <span
                key={p.id}
                className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs text-muted-foreground"
              >
                <span className="font-medium text-[var(--ink)]">{p.nickname}</span> · {p.main_role}{" "}
                · {p.status}
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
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
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [result, setResult] = useState<SplitResult | null>(null);
  // Holds the randomly-selected branded identities for the current
  // result.teams[0..N-1]. Re-rolled on every Split / Reshuffle so the
  // same teams aren't always picked. Cleared on Reset.
  const [brandedSelection, setBrandedSelection] = useState<BrandedTeam[]>([]);
  const [editing, setEditing] = useState<Player | null>(null);
  const [manualAddOpen, setManualAddOpen] = useState(false);
  // Active player being substituted out (admin clicked Ganti on
  // their row). Null when the substitute dialog is closed.
  const [subbingOut, setSubbingOut] = useState<Player | null>(null);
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (filter === "Invalid" && p.is_valid) return false;
      if (filter !== "all" && filter !== "Invalid" && (p.status !== filter || !p.is_valid))
        return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.nickname.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [players, search, filter]);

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
  ) {
    if (!selectedRoom) return;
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
      setSubbingOut(null);
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal ganti pemain."));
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
            <section className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
              <Stat label="Total Submit" value={stats.total} />
              <Stat label="Valid" value={stats.valid} />
              <Stat label="Ready" value={stats.ready} />
              <Stat label="Tentative" value={stats.tentative} />
              <Stat label="Cadangan" value={stats.cadangan} />
              <Stat label="Tim Lengkap" value={stats.complete} />
              <Stat label="Waiting List" value={stats.waiting} />
            </section>

            <CompetitiveSelectionPreviewPanel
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

            <BalancedCompetitiveTeamsPanel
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

            {/* Actions */}
            <section className="mb-6 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setManualAddOpen(true)}
                className="btn-secondary inline-flex items-center gap-2"
              >
                <UserPlus className="h-4 w-4" aria-hidden />
                Tambah Player Manual
              </button>
              <button onClick={() => handleSplit(false)} className="btn-primary">
                Split Team
              </button>
              <button
                onClick={() => handleSplit(true)}
                className="btn-secondary"
                disabled={!result}
              >
                Acak Ulang
              </button>
              <button onClick={handleReset} className="btn-secondary" disabled={!result}>
                Reset Teams
              </button>
              <button onClick={handleCopyWA} className="btn-secondary" disabled={!result}>
                Copy ke WhatsApp
              </button>
              <button onClick={handleExportCsv} className="btn-secondary">
                Export Player List
              </button>
              {(() => {
                const regCount = new Set(
                  players.map((p) => (p.registered_team_name ?? "").trim()).filter(Boolean),
                ).size;
                if (regCount === 0) return null;
                return (
                  <span className="ml-1 inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900">
                    🔒 {regCount} tim terdaftar otomatis dijaga utuh saat split
                  </span>
                );
              })()}
            </section>

            <TeamSlotManager
              result={result}
              brandedSelection={brandedSelection}
              players={players}
              onAssign={assignPlayerToSlot}
              onReserve={movePlayerBackToReserve}
            />

            {/* Team result */}
            <section className="mb-8">
              <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">Hasil Split Team</h2>
              {!result ? (
                <EmptyCard>
                  Belum ada team yang digenerate. Klik Split Team setelah data player siap.
                </EmptyCard>
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {result.teams.map((team) => (
                      <CollapsibleTeamCard
                        key={team.index}
                        team={team}
                        branded={brandedSelection[team.index - 1] ?? getBrandedTeam(team.index)}
                      />
                    ))}
                  </div>
                  <div className="mt-6">
                    <h3 className="mb-2 text-base font-semibold text-[var(--ink)]">Waiting List</h3>
                    {result.waitingList.length === 0 ? (
                      <EmptyCard>Belum ada waiting list.</EmptyCard>
                    ) : (
                      <div className="soft-card p-4">
                        <ul className="space-y-1.5 text-sm">
                          {result.waitingList.map((p, i) => (
                            <li key={p.id} className="flex justify-between gap-2">
                              <span>
                                {i + 1}. {p.name}{" "}
                                <span className="text-muted-foreground">/ {p.nickname}</span>
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {p.main_role} · {p.status} · {p.rank}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>

            {/* Player management */}
            <section>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-[var(--ink)]">Daftar Player</h2>
                <button
                  type="button"
                  onClick={async () => {
                    setRefreshing(true);
                    try {
                      await reload(false);
                    } finally {
                      setRefreshing(false);
                    }
                  }}
                  disabled={refreshing || loading}
                  className={ROOM_ACTION_BUTTON_CLASS}
                  aria-label="Refresh daftar player"
                >
                  {refreshing ? "Memperbarui..." : "Refresh"}
                </button>
              </div>
              <div className="mb-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <input
                  type="search"
                  placeholder="Cari nama atau nickname..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary md:max-w-xs"
                />
                <div className="flex flex-wrap gap-1.5">
                  {(["all", "Ready", "Tentative", "Cadangan", "Invalid"] as FilterTab[]).map(
                    (tab) => (
                      <button
                        key={tab}
                        onClick={() => setFilter(tab)}
                        className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                          filter === tab
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-foreground hover:bg-secondary"
                        }`}
                      >
                        {tab === "all" ? "Semua" : tab}
                      </button>
                    ),
                  )}
                </div>
              </div>

              {playersLoadError ? (
                <EmptyCard>
                  {playersLoadError} Coba refresh halaman kalau koneksi staging lagi lambat.
                </EmptyCard>
              ) : loading ? (
                <div className="soft-card p-4">
                  <div className="space-y-3">
                    <div className="h-3 w-36 rounded bg-[var(--surface-frame)] animate-pulse" />
                    <div className="h-3 w-64 rounded bg-[var(--surface-frame)] animate-pulse" />
                    <div className="h-3 w-52 rounded bg-[var(--surface-frame)] animate-pulse" />
                  </div>
                </div>
              ) : filtered.length === 0 ? (
                <EmptyCard>
                  {players.length === 0
                    ? "Belum ada player yang masuk list room ini."
                    : "Player tidak ditemukan."}
                </EmptyCard>
              ) : (
                <PlayerList
                  players={filtered}
                  onEdit={setEditing}
                  onToggleValid={toggleValid}
                  onDelete={removePlayer}
                  onChangeStatus={changeStatus}
                  onPromote={promoteCadangan}
                  onSubstitute={setSubbingOut}
                  incompleteTeams={incompleteTeams}
                />
              )}
            </section>
          </>
        )}
      </div>

      {editing && (
        <EditDialog
          player={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            if (selectedRoom && editing) {
              void logAdminAction({
                roomId: selectedRoom.id,
                action: "player.edit",
                actorLabel: adminLabel,
                targetType: "player",
                targetId: editing.id,
                targetLabel: editing.nickname,
              });
            }
            setEditing(null);
            reload();
          }}
        />
      )}
      {subbingOut && (
        <SubstituteDialog
          outgoing={subbingOut}
          allPlayers={players}
          roomCode={selectedRoom?.roomCode ?? ""}
          onCancel={() => setSubbingOut(null)}
          onConfirm={(incoming, outgoingStatus) =>
            confirmSubstitute(subbingOut, incoming, outgoingStatus)
          }
        />
      )}
      {manualAddOpen && selectedRoom && (
        <ManualAddPlayerDialog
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

type ManualAddTab = "database" | "profile" | "manual";

function ManualAddPlayerDialog({
  room,
  validCount,
  onClose,
  onAdded,
}: {
  room: Room;
  validCount: number;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [tab, setTab] = useState<ManualAddTab>("database");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ManualRoomPlayerCandidate[]>([]);
  const [selected, setSelected] = useState<ManualRoomPlayerCandidate | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<"Ready" | "Tentative" | "Cadangan">("Cadangan");
  const [roleOverride, setRoleOverride] = useState("");
  const [note, setNote] = useState("");
  const [allowQuotaOverride, setAllowQuotaOverride] = useState(false);
  const [manual, setManual] = useState({
    displayName: "",
    nickname: "",
    mlbbId: "",
    rank: "Mythic",
    rankStars: "",
    mainRole: "Jungler",
    secondaryRole: "Goldlaner",
  });
  const [submitting, setSubmitting] = useState(false);
  const quotaFull = validCount >= room.maxPlayers;

  useEffect(() => {
    setSelected(null);
    setError("");
  }, [tab]);

  useEffect(() => {
    if (tab === "manual") {
      setResults([]);
      setSearching(false);
      return;
    }
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = window.setTimeout(() => {
      searchManualRoomPlayerCandidates(q)
        .then((rows) => {
          if (!cancelled) setResults(rows);
        })
        .catch((err) => {
          if (!cancelled) {
            setResults([]);
            setError(extractErrorMessage(err, "Gagal cari player."));
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [query, tab]);

  const filteredResults = useMemo(() => {
    if (tab === "profile") return results.filter((row) => row.source === "profile");
    if (tab === "database") return results.filter((row) => row.source === "member_database");
    return [];
  }, [results, tab]);

  async function submit() {
    setError("");
    if (tab !== "manual" && !selected) {
      setError("Pilih satu player dulu.");
      return;
    }
    const manualRankStars = cleanRankStarsValue(manual.rankStars, manual.rank);
    if (tab === "manual") {
      if (!manual.displayName.trim() || !manual.nickname.trim()) {
        setError("Nama player dan nickname ML wajib diisi.");
        return;
      }
      if (!manual.rank.trim()) {
        setError("Rank wajib diisi.");
        return;
      }
      if (!manual.mainRole.trim()) {
        setError("Role utama wajib diisi.");
        return;
      }
      if (manual.secondaryRole && manual.secondaryRole === manual.mainRole) {
        setError("Role cadangan tidak boleh sama dengan role utama.");
        return;
      }
      if (manualRankStars === null) {
        setError("Jumlah Bintang harus angka bulat 0-9999.");
        return;
      }
    }
    setSubmitting(true);
    try {
      const role = roleOverride.trim() ? roleOverride : undefined;
      const common = {
        roomId: room.id,
        status,
        roleOverride: role,
        note: note.trim() ? note : undefined,
        allowQuotaOverride,
      };
      if (tab === "manual") {
        await addManualPlayerToRoom({
          ...common,
          source: "admin_manual",
          manual: {
            displayName: manual.displayName,
            nickname: manual.nickname,
            mlbbId: manual.mlbbId || undefined,
            rank: manual.rank,
            rankStars: manualRankStars ?? undefined,
            mainRole: manual.mainRole,
            secondaryRole: manual.secondaryRole || undefined,
          },
        });
      } else if (selected?.source === "profile") {
        await addManualPlayerToRoom({
          ...common,
          source: "profile",
          profileId: selected.id,
        });
      } else if (selected?.source === "member_database") {
        await addManualPlayerToRoom({
          ...common,
          source: "member_database",
          memberRowId: selected.id,
        });
      }
      toast.success("Player ditambahkan ke roster room.");
      onAdded();
    } catch (err) {
      setError(extractErrorMessage(err, "Gagal tambah player."));
    } finally {
      setSubmitting(false);
    }
  }

  const TabButton = ({ value, children }: { value: ManualAddTab; children: React.ReactNode }) => (
    <button
      type="button"
      onClick={() => setTab(value)}
      className={`min-h-9 flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 sm:flex-none ${
        tab === value
          ? "bg-primary text-primary-foreground shadow-sm"
          : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );

  const sourceLabel = (source: ManualRoomPlayerCandidate["source"]) =>
    source === "profile" ? "Profile App" : "Database Member";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-card p-5 md:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-[var(--ink)]">Tambah Player ke Room</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Room {room.roomCode} · {validCount}/{room.maxPlayers} player valid
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border bg-card p-2 hover:bg-secondary"
            aria-label="Tutup modal tambah player"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-1 rounded-xl border border-border/70 bg-secondary/25 p-1">
          <TabButton value="database">Dari Database Member</TabButton>
          <TabButton value="profile">Dari Profile App</TabButton>
          <TabButton value="manual">Manual Sementara</TabButton>
        </div>

        {tab !== "manual" ? (
          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="sr-only">Cari player</span>
              <div className="group flex items-center gap-2 rounded-xl border border-border/80 bg-secondary/20 px-3 py-2.5 transition focus-within:border-primary/50 focus-within:bg-card focus-within:shadow-[0_0_0_3px_rgba(30,36,48,0.08)]">
                <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-sm font-medium text-foreground outline-none placeholder:text-muted-foreground"
                  placeholder="Cari nama, nickname, atau MLBB ID"
                  autoFocus
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setSelected(null);
                    }}
                    className="rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
                    aria-label="Bersihkan pencarian"
                  >
                    Clear
                  </button>
                ) : null}
              </div>
            </label>

            <div className="min-h-40 rounded-xl border border-border/70 bg-secondary/15 p-2">
              {query.trim().length < 2 ? (
                <div className="flex min-h-32 items-center justify-center rounded-lg border border-dashed border-border/80 bg-card/60 p-4 text-center">
                  <p className="text-sm text-muted-foreground">
                    Cari member dari database atau profile app.
                  </p>
                </div>
              ) : searching ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="rounded-lg border border-border/60 bg-card p-3">
                      <div className="h-3 w-36 animate-pulse rounded bg-secondary" />
                      <div className="mt-2 h-2.5 w-56 animate-pulse rounded bg-secondary/80" />
                    </div>
                  ))}
                </div>
              ) : filteredResults.length === 0 ? (
                <div className="flex min-h-32 items-center justify-center rounded-lg bg-card/60 p-4 text-center">
                  <p className="text-sm text-muted-foreground">Tidak ada player yang cocok.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredResults.map((row) => {
                    const active = selected?.id === row.id && selected.source === row.source;
                    return (
                      <button
                        key={`${row.source}:${row.id}`}
                        type="button"
                        onClick={() => setSelected(row)}
                        className={`group relative w-full rounded-xl border py-3 pl-4 pr-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 ${
                          active
                            ? "border-primary/35 bg-primary/10 shadow-sm"
                            : "border-border/70 bg-card hover:border-primary/25 hover:bg-secondary/35"
                        }`}
                      >
                        {active ? (
                          <span className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-primary" />
                        ) : null}
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-foreground">
                              {row.displayName || row.nickname}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
                              <span className="font-medium text-foreground/80">{row.nickname}</span>
                              {row.mlbbId ? <span>MLBB {row.mlbbId}</span> : null}
                              {row.role ? <span>{row.role}</span> : null}
                              {row.rank ? <span>{row.rank}</span> : null}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="rounded-full border border-border/60 bg-secondary/35 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                              {sourceLabel(row.source)}
                            </span>
                            {active ? (
                              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                <Check className="h-3 w-3" aria-hidden />
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 rounded-xl border border-border/70 bg-secondary/15 p-3 md:grid-cols-2">
            <p className="text-xs text-muted-foreground md:col-span-2">
              Untuk test fitur seleksi, sparring, dan team kompetitif.
            </p>
            <SettingField label="Nama">
              <input
                value={manual.displayName}
                onChange={(e) => setManual({ ...manual, displayName: e.target.value })}
                className="soft-input bg-card"
                maxLength={80}
                autoFocus
              />
            </SettingField>
            <SettingField label="Nickname Ingame">
              <input
                value={manual.nickname}
                onChange={(e) => setManual({ ...manual, nickname: e.target.value })}
                className="soft-input bg-card"
                maxLength={32}
              />
            </SettingField>
            <SettingField label="MLBB ID">
              <input
                value={manual.mlbbId}
                onChange={(e) => setManual({ ...manual, mlbbId: e.target.value })}
                className="soft-input bg-card"
                maxLength={32}
              />
            </SettingField>
            <SettingField label="Rank">
              <SoftSelect
                value={manual.rank}
                onValueChange={(v) =>
                  setManual({
                    ...manual,
                    rank: v,
                    rankStars: isMythicRank(v) ? manual.rankStars : "",
                  })
                }
              >
                {RANKS.map((rank) => (
                  <SoftSelectItem key={rank} value={rank}>
                    {rank}
                  </SoftSelectItem>
                ))}
              </SoftSelect>
            </SettingField>
            {isMythicRank(manual.rank) && (
              <SettingField label="Jumlah Bintang">
                <input
                  type="number"
                  min={0}
                  max={9999}
                  step={1}
                  value={manual.rankStars}
                  onChange={(e) => setManual({ ...manual, rankStars: e.target.value })}
                  className="soft-input bg-card"
                  placeholder="0"
                />
              </SettingField>
            )}
            <SettingField label="Role Utama">
              <SoftSelect
                value={manual.mainRole}
                onValueChange={(v) => setManual({ ...manual, mainRole: v })}
              >
                {ROLES.map((role) => (
                  <SoftSelectItem key={role} value={role}>
                    {role}
                  </SoftSelectItem>
                ))}
              </SoftSelect>
            </SettingField>
            <SettingField label="Role Cadangan">
              <SoftSelect
                value={manual.secondaryRole || undefined}
                onValueChange={(v) => setManual({ ...manual, secondaryRole: v })}
                placeholder="Opsional"
              >
                {ROLES.map((role) => (
                  <SoftSelectItem key={role} value={role}>
                    {role}
                  </SoftSelectItem>
                ))}
              </SoftSelect>
            </SettingField>
          </div>
        )}

        {selected && tab !== "manual" && (
          <div className="mt-3 rounded-xl border border-primary/25 bg-primary/10 p-3 text-sm">
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-primary" aria-hidden />
              <div className="font-semibold">{selected.displayName || selected.nickname}</div>
            </div>
            <div className="mt-1 pl-6 text-xs text-muted-foreground">
              {selected.nickname}
              {selected.mlbbId ? ` · MLBB ${selected.mlbbId}` : ""}
              {selected.role ? ` · ${selected.role}` : ""}
              {selected.rank ? ` · ${selected.rank}` : ""}
            </div>
          </div>
        )}

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <SettingField label="Status">
            <SoftSelect value={status} onValueChange={(v) => setStatus(v as typeof status)}>
              <SoftSelectItem value="Cadangan">Cadangan</SoftSelectItem>
              <SoftSelectItem value="Ready">Ready</SoftSelectItem>
              <SoftSelectItem value="Tentative">Tentative</SoftSelectItem>
            </SoftSelect>
          </SettingField>
          {tab !== "manual" && (
            <SettingField label="Role Override (opsional)">
              <SoftSelect
                value={roleOverride || undefined}
                onValueChange={(v) => setRoleOverride(v)}
                placeholder="Auto dari data"
              >
                {ROLES.map((role) => (
                  <SoftSelectItem key={role} value={role}>
                    {role}
                  </SoftSelectItem>
                ))}
              </SoftSelect>
            </SettingField>
          )}
          <SettingField label="Catatan (opsional)" className="md:col-span-2">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="soft-input min-h-[72px]"
              maxLength={240}
            />
          </SettingField>
        </div>

        {quotaFull && (
          <label className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-950">
            <input
              type="checkbox"
              checked={allowQuotaOverride}
              onChange={(e) => setAllowQuotaOverride(e.target.checked)}
              className="mt-1"
            />
            <span>
              Kuota room sudah penuh. Izinkan admin override untuk menambahkan player melebihi
              kuota.
            </span>
          </label>
        )}

        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg border border-border bg-card px-4 py-2 text-sm disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={submitting || (quotaFull && !allowQuotaOverride)}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Menambahkan..." : "Tambahkan ke Room"}
          </button>
        </div>
      </div>
    </div>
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

// ============================================================================
// Room Section: create / select / share / control
// ============================================================================

function RoomSection({
  rooms,
  selectedRoom,
  loading,
  onSelect,
  onCreated,
  onChanged,
}: {
  rooms: Room[];
  selectedRoom: Room | null;
  loading: boolean;
  onSelect: (id: string) => void;
  onCreated: (id: string) => void;
  onChanged: () => void;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  // Targets the destructive cascade-delete confirm dialog. Null when
  // the dialog is closed.
  const [deleteConfirmFor, setDeleteConfirmFor] = useState<Room | null>(null);

  const liveRooms = rooms.filter((r) => r.status !== "Archived" && r.status !== "Finished");
  const finishedRooms = rooms.filter((r) => r.status === "Finished");
  const archivedRooms = rooms.filter((r) => r.status === "Archived");

  async function copy(text: string, successMsg: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(successMsg);
    } catch {
      toast.error("Gagal copy ke clipboard.");
    }
  }

  async function handleStatus(action: "open" | "close" | "archive" | "finish") {
    if (!selectedRoom) return;
    if (
      action === "archive" &&
      !confirm(`Archive room "${selectedRoom.title}"? Data tetap tersimpan.`)
    ) {
      return;
    }
    setBusy(true);
    try {
      if (action === "open") await openRoom(selectedRoom.id);
      else if (action === "close") await closeRoom(selectedRoom.id);
      else if (action === "finish") await finishRoom(selectedRoom.id);
      else await archiveRoom(selectedRoom.id);
      toast.success(
        action === "open"
          ? "Room dibuka."
          : action === "close"
            ? "Room ditutup."
            : action === "finish"
              ? "Room ditandai selesai."
              : "Room di-archive.",
      );
      onChanged();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal update room."));
    } finally {
      setBusy(false);
    }
  }

  const formUrl = selectedRoom ? buildRoomFormUrl(selectedRoom.roomCode) : "";

  function buildAnnouncement(room: Room): string {
    const tz = room.timezoneLabel ?? "WIB";
    const matchLine = room.matchAt
      ? formatRoomSchedule(room.matchAt, tz)
      : `${room.matchTime} ${tz}`;
    const deadlineLine = room.registrationDeadlineAt
      ? formatRoomSchedule(room.registrationDeadlineAt, tz)
      : `${room.registrationDeadline} ${tz}`;
    return [
      "ROOM MABAR PAK LOGIN PAK",
      "",
      "Isi list mabar di sini:",
      buildRoomFormUrl(room.roomCode),
      "",
      `Jadwal mabar: ${matchLine}`,
      `Form ditutup: ${deadlineLine}`,
      `Zona waktu: ${tz}`,
      `Kuota: ${room.maxPlayers} player`,
      "",
      "Isi nama, nickname ML, role, rank, dan status ready.",
      "Nanti admin split team dari data yang masuk.",
    ].join("\n");
  }

  return (
    <section className="mb-6 soft-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Room Mabar</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Setiap mabar punya room sendiri. Player submit lewat link room, data tidak bercampur.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((s) => !s)}
          className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"
        >
          {showCreate ? "Tutup" : "Buat Room Baru"}
        </button>
      </div>

      {showCreate && (
        <RoomCreateForm
          onCancel={() => setShowCreate(false)}
          onCreated={(id) => {
            setShowCreate(false);
            onCreated(id);
          }}
        />
      )}

      {/* Room selector */}
      {!loading && rooms.length > 0 && (
        <div className="mt-4 flex flex-col gap-2 md:flex-row md:items-center">
          <label className="text-xs text-muted-foreground md:w-32">Pilih room</label>
          <SoftSelect
            value={selectedRoom?.id ?? undefined}
            onValueChange={(v) => onSelect(v)}
            placeholder="Pilih room"
            triggerClassName="md:flex-1"
          >
            {liveRooms.map((r) => (
              <SoftSelectItem key={r.id} value={r.id}>
                {r.title} · {r.roomCode} · {r.status}
              </SoftSelectItem>
            ))}
            {finishedRooms.map((r) => (
              <SoftSelectItem key={r.id} value={r.id}>
                {r.title} · {r.roomCode} · Finished
              </SoftSelectItem>
            ))}
            {archivedRooms.map((r) => (
              <SoftSelectItem key={r.id} value={r.id}>
                {r.title} · {r.roomCode} · Archived
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </div>
      )}

      {/* Selected room card */}
      {selectedRoom && (
        <div className="mt-4 rounded-lg border border-border bg-secondary/30 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">
                ROOM {selectedRoom.roomCode.toUpperCase()}
              </div>
              <div className="mt-0.5 text-base font-semibold">{selectedRoom.title}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                Match {selectedRoom.matchTime} WIB · Form tutup {selectedRoom.registrationDeadline}{" "}
                WIB · Kuota {selectedRoom.maxPlayers}
              </div>
              <div className="mt-2">
                {/* Phase 7 — roster lock badge. Bracket status not
                    in scope here; the dedicated /admin/bracket page
                    shows the bracket-aware variant. */}
                <RosterLockBadge roomStatus={selectedRoom.status} bracketStatus={null} compact />
              </div>
            </div>
            <span
              className={`text-xs font-medium ${
                selectedRoom.status === "Open"
                  ? "text-foreground"
                  : selectedRoom.status === "Closed"
                    ? "text-destructive"
                    : "text-muted-foreground"
              }`}
            >
              {selectedRoom.status}
            </span>
          </div>

          <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center">
            <input
              readOnly
              className="soft-input md:flex-1 truncate"
              value={formUrl}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              type="button"
              onClick={() => copy(formUrl, "Link room dicopy.")}
              className={ROOM_ACTION_BUTTON_CLASS}
            >
              Copy Link Form
            </button>
            <button
              type="button"
              onClick={() => copy(buildAnnouncement(selectedRoom), "Pengumuman WhatsApp dicopy.")}
              className={ROOM_ACTION_BUTTON_CLASS}
            >
              Copy Pengumuman WhatsApp
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {selectedRoom.status === "Archived" ? (
              <button
                type="button"
                onClick={() => handleStatus("open")}
                disabled={busy}
                className={ROOM_ACTION_BUTTON_CLASS}
              >
                Unarchive
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleStatus("open")}
                disabled={busy || selectedRoom.status === "Open"}
                className={ROOM_ACTION_BUTTON_CLASS}
              >
                Open Registration
              </button>
            )}
            <button
              type="button"
              onClick={() => handleStatus("close")}
              disabled={busy || selectedRoom.status !== "Open"}
              className={ROOM_ACTION_BUTTON_CLASS}
            >
              Close Registration
            </button>
            <button
              type="button"
              onClick={() => handleStatus("finish")}
              disabled={
                busy || selectedRoom.status === "Archived" || selectedRoom.status === "Finished"
              }
              className={ROOM_ACTION_BUTTON_CLASS}
            >
              Tandai Selesai
            </button>
            <button
              type="button"
              onClick={() => handleStatus("archive")}
              disabled={busy || selectedRoom.status === "Archived"}
              className={ROOM_ACTION_BUTTON_CLASS}
            >
              Archive Room
            </button>
            <button
              type="button"
              onClick={() => setDeleteConfirmFor(selectedRoom)}
              disabled={busy}
              className={ROOM_ACTION_DESTRUCTIVE_BUTTON_CLASS}
              title="Hapus room + semua data terkait (player, bracket, hasil match, audit log). Konfirmasi diperlukan."
            >
              Hapus Room
            </button>
          </div>
        </div>
      )}
      {deleteConfirmFor && (
        <RoomDeleteConfirmDialog
          room={deleteConfirmFor}
          onCancel={() => setDeleteConfirmFor(null)}
          onDeleted={() => {
            setDeleteConfirmFor(null);
            onChanged();
          }}
        />
      )}
    </section>
  );
}

// Destructive cascade-delete dialog. Admin must type the room's
// roomCode exactly to enable the destructive button. Logs nothing
// to the audit table on success because the cascade also wipes
// the audit rows for this room (per spec, test-room cleanup is
// supposed to fully erase the room's data).
function RoomDeleteConfirmDialog({
  room,
  onCancel,
  onDeleted,
}: {
  room: Room;
  onCancel: () => void;
  onDeleted: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const canDelete = canConfirmRoomDelete({
    typed,
    expected: room.roomCode,
  });

  async function confirmDelete() {
    if (!canDelete || busy) return;
    setBusy(true);
    try {
      const summary = await deleteRoomWithCascade(room.id);
      const parts: string[] = [];
      if (summary.playersDeleted) parts.push(`${summary.playersDeleted} player`);
      if (summary.bracketMatchesDeleted) parts.push(`${summary.bracketMatchesDeleted} match`);
      if (summary.bracketsDeleted) parts.push(`${summary.bracketsDeleted} bracket`);
      if (summary.auditLogsDeleted) parts.push(`${summary.auditLogsDeleted} audit log`);
      const tail = parts.length > 0 ? ` (ikut terhapus: ${parts.join(", ")})` : "";
      toast.success(`Room ${room.roomCode} dihapus${tail}.`);
      onDeleted();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal hapus room."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-t-2xl bg-card p-5 md:rounded-2xl">
        <h3 className="text-lg font-semibold text-destructive">Hapus Room</h3>
        <p className="mt-3 text-sm text-muted-foreground">
          Aksi ini akan menghapus room <strong>{room.title}</strong> (<code>{room.roomCode}</code>){" "}
          <strong>beserta semua player, bracket, hasil match, MVP, mood, dan audit log</strong> yang
          terkait. Aksi ini tidak bisa di-undo.
        </p>
        <p className="mt-3 text-sm">
          Untuk konfirmasi, ketik <code>{room.roomCode}</code> di bawah:
        </p>
        <input
          autoFocus
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={room.roomCode}
          className="soft-input mt-2"
          aria-label="Ketik kode room untuk konfirmasi hapus"
        />
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-border bg-card px-4 py-2 text-sm disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={confirmDelete}
            disabled={!canDelete || busy}
            className="rounded-lg bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Menghapus..." : "Hapus permanen"}
          </button>
        </div>
      </div>
    </div>
  );
}

function RoomCreateForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (id: string) => void;
}) {
  // Smart default: schedule the next 21:00 WIB that hasn't happened yet.
  const initialSchedule = nextDefaultSchedule(new Date(), "WIB");
  const [form, setForm] = useState({
    title: "Mabar Pak Login Pak",
    timezoneLabel: "WIB" as TzLabel,
    matchAtLocal: isoToLocalDatetime(initialSchedule.matchAt),
    deadlineAtLocal: isoToLocalDatetime(initialSchedule.registrationDeadlineAt),
    maxPlayers: 50,
    closedMessage: DEFAULT_CLOSED_MESSAGE,
    customRoomCode: "",
  });
  const [saving, setSaving] = useState(false);
  const CREATE_ROOM_TIMEOUT_MS = 20_000;

  // Live preview for the slug field.
  const normalizedSlug = normalizeRoomSlug(form.customRoomCode);
  const slugValidation =
    form.customRoomCode.trim() === "" ? { ok: true as const } : validateRoomSlug(normalizedSlug);
  const slugError = slugValidation.ok ? "" : slugValidation.error;

  const previewBase =
    typeof window !== "undefined"
      ? `${window.location.origin}/room/`
      : "https://teamsplitterplp.vercel.app/room/";

  async function submit() {
    if (!form.title.trim() || !form.matchAtLocal.trim() || !form.deadlineAtLocal.trim()) {
      toast.error("Title, jadwal mabar, dan deadline wajib diisi.");
      return;
    }
    if (form.maxPlayers < 5) {
      toast.error("Max players minimal 5.");
      return;
    }
    if (form.customRoomCode.trim() !== "" && !slugValidation.ok) {
      toast.error(slugError);
      return;
    }
    const matchAtIso = localDatetimeToIso(form.matchAtLocal, form.timezoneLabel);
    const deadlineAtIso = localDatetimeToIso(form.deadlineAtLocal, form.timezoneLabel);
    if (new Date(deadlineAtIso).getTime() >= new Date(matchAtIso).getTime()) {
      toast.error("Deadline harus sebelum jadwal mabar.");
      return;
    }
    setSaving(true);
    try {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        throw new Error("Koneksi internet sedang offline.");
      }
      let settled = false;
      const createPromise = createRoom({
        title: form.title,
        maxPlayers: form.maxPlayers,
        closedMessage: form.closedMessage,
        customRoomCode: form.customRoomCode.trim() === "" ? undefined : normalizedSlug,
        matchAt: matchAtIso,
        registrationDeadlineAt: deadlineAtIso,
        timezoneLabel: form.timezoneLabel,
        // Keep legacy text fields populated for backward compat with any
        // older code paths that still read them.
        matchTime: localTimeOnly(form.matchAtLocal),
        registrationDeadline: localTimeOnly(form.deadlineAtLocal),
      });
      const timeoutId = window.setTimeout(() => {
        if (settled) return;
        setSaving(false);
        toast.info(
          "Create room masih diproses di staging. Tunggu sebentar, room akan muncul begitu selesai.",
        );
      }, CREATE_ROOM_TIMEOUT_MS);
      const settle = createPromise
        .then(({ id, roomCode }) => {
          settled = true;
          window.clearTimeout(timeoutId);
          toast.success(`Room ${roomCode} dibuat.`);
          onCreated(id);
        })
        .catch((e) => {
          settled = true;
          window.clearTimeout(timeoutId);
          toast.error(extractErrorMessage(e, "Gagal buat room."));
        });
      await Promise.race([
        settle,
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, CREATE_ROOM_TIMEOUT_MS + 50);
        }),
      ]);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal buat room."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 grid gap-3 md:grid-cols-2">
      <SettingField label="Room Title">
        <input
          className="soft-input"
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />
      </SettingField>
      <SettingField label="Zona Waktu">
        <SoftSelect
          value={form.timezoneLabel}
          onValueChange={(v) => setForm({ ...form, timezoneLabel: v as TzLabel })}
        >
          <SoftSelectItem value="WIB">WIB (Jakarta, +07:00)</SoftSelectItem>
          <SoftSelectItem value="WITA">WITA (Makassar, +08:00)</SoftSelectItem>
          <SoftSelectItem value="WIT">WIT (Jayapura, +09:00)</SoftSelectItem>
        </SoftSelect>
      </SettingField>
      <SettingField label="Jadwal Mabar">
        <input
          type="datetime-local"
          className="soft-input"
          value={form.matchAtLocal}
          onChange={(e) => setForm({ ...form, matchAtLocal: e.target.value })}
        />
      </SettingField>
      <SettingField label="Deadline Pendaftaran">
        <input
          type="datetime-local"
          className="soft-input"
          value={form.deadlineAtLocal}
          onChange={(e) => setForm({ ...form, deadlineAtLocal: e.target.value })}
        />
      </SettingField>
      <SettingField label="Max Players">
        <input
          type="number"
          min={5}
          className="soft-input"
          value={form.maxPlayers}
          onChange={(e) => setForm({ ...form, maxPlayers: Number(e.target.value) || 0 })}
        />
      </SettingField>
      <SettingField label="Custom Room Link" className="md:col-span-2">
        <input
          className="soft-input"
          value={form.customRoomCode}
          onChange={(e) => {
            setForm({ ...form, customRoomCode: e.target.value });
          }}
          placeholder="mabar-malam-ini (opsional)"
          autoComplete="off"
          spellCheck={false}
        />
        <span className="mt-1 block text-xs text-muted-foreground">
          Opsional. Pakai huruf kecil, angka, dan tanda strip. Contoh: mabar-malam-ini.
        </span>
        <span className="mt-1 block text-xs">
          {form.customRoomCode.trim() === "" ? (
            <span className="text-muted-foreground">
              Kosongkan untuk pakai link random otomatis.
            </span>
          ) : slugError ? (
            <span className="text-destructive">{slugError}</span>
          ) : (
            <span className="text-muted-foreground">
              Preview:{" "}
              <span className="text-foreground">
                {previewBase}
                {normalizedSlug}
              </span>
            </span>
          )}
        </span>
      </SettingField>
      <SettingField label="Closed Message" className="md:col-span-2">
        <textarea
          className="soft-input min-h-[72px]"
          value={form.closedMessage}
          onChange={(e) => setForm({ ...form, closedMessage: e.target.value })}
        />
      </SettingField>
      <div className="md:col-span-2 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-border bg-card px-4 py-2 text-sm"
        >
          Batal
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={saving}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {saving ? "Membuat..." : "Buat Room"}
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// Room status card (mirrors old RegistrationStatusCard)
// ============================================================================

function RoomStatusCard({
  room,
  state,
  validCount,
}: {
  room: Room;
  state: EffectiveStatus | null;
  validCount: number;
}) {
  const isOpen = state?.effectiveStatus === "Open";
  const reasonLabel: Record<string, string> = {
    open: "Pendaftaran terbuka.",
    manual_closed: "Ditutup manual oleh admin.",
    archived: "Room sudah di-archive.",
    quota_full: "Slot mabar sudah penuh.",
    deadline_passed: "Sudah lewat deadline pendaftaran.",
    match_started: "Jam main sudah dimulai.",
  };

  return (
    <section className="mb-6 soft-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Status Pendaftaran
          </div>
          <div className="mt-1 text-lg font-semibold">
            <span className={isOpen ? "text-foreground" : "text-destructive"}>
              {isOpen ? "Open" : "Closed"}
            </span>
          </div>
          {state && (
            <div className="mt-1 text-xs text-muted-foreground">
              {reasonLabel[state.reason] ?? "—"}
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        <StatusItem label="Kuota" value={`${validCount} / ${room.maxPlayers} player`} />
        <StatusItem
          label="Deadline"
          value={
            room.registrationDeadlineAt
              ? formatRoomSchedule(room.registrationDeadlineAt, room.timezoneLabel)
              : `${room.registrationDeadline} WIB`
          }
        />
        <StatusItem
          label="Jam Main"
          value={
            room.matchAt
              ? formatRoomSchedule(room.matchAt, room.timezoneLabel)
              : `${room.matchTime} WIB`
          }
        />
        <StatusItem label="Zona Waktu" value={room.timezoneLabel ?? "WIB"} />
      </div>
      {!room.matchAt && (
        <p className="mt-3 text-xs text-muted-foreground">
          Room lama belum memakai jadwal real-time. Update jadwal room agar status lebih akurat.
        </p>
      )}
    </section>
  );
}

// ============================================================================
// Room edit panel (replaces SettingsSection)
// ============================================================================

function RoomEditSection({
  room,
  roomState,
  onSaved,
}: {
  room: Room;
  roomState: EffectiveStatus | null;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(room);
  // Mirror the room's matchAt / registrationDeadlineAt as datetime-local
  // strings for editing.
  const [tzLabel, setTzLabel] = useState<TzLabel>((room.timezoneLabel as TzLabel) ?? "WIB");
  const [matchAtLocal, setMatchAtLocal] = useState(isoToLocalDatetime(room.matchAt));
  const [deadlineAtLocal, setDeadlineAtLocal] = useState(
    isoToLocalDatetime(room.registrationDeadlineAt),
  );
  const [saving, setSaving] = useState(false);

  // NOTE: We intentionally do NOT auto-resync the form from the
  // `room` prop on every reference change. Reactive useQuery in
  // the parent will replace the room reference whenever ANY field
  // changes (even fields the user is currently editing), which
  // would otherwise wipe in-progress edits ("muncul terus kereset
  // lagi" bug). The form initializes from props on mount and stays
  // local-only until save. Parent uses `key={room.id}` to remount
  // this component when the user switches rooms.
  // The `setForm(room)` call below is preserved for room.id changes
  // ONLY (mount path), but as a defense-in-depth no-op after mount.
  useEffect(() => {
    setForm(room);
    setTzLabel((room.timezoneLabel as TzLabel) ?? "WIB");
    setMatchAtLocal(isoToLocalDatetime(room.matchAt));
    setDeadlineAtLocal(isoToLocalDatetime(room.registrationDeadlineAt));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id]);

  async function save() {
    if (!form.title.trim()) {
      toast.error("Title wajib diisi.");
      return;
    }
    if (form.maxPlayers < 5) {
      toast.error("Max players minimal 5.");
      return;
    }
    if (!form.closedMessage.trim()) {
      toast.error("Closed message tidak boleh kosong.");
      return;
    }
    if (matchAtLocal && deadlineAtLocal) {
      const m = new Date(localDatetimeToIso(matchAtLocal, tzLabel)).getTime();
      const d = new Date(localDatetimeToIso(deadlineAtLocal, tzLabel)).getTime();
      if (d >= m) {
        toast.error("Deadline harus sebelum jadwal mabar.");
        return;
      }
    }
    setSaving(true);
    try {
      await updateRoom(room.id, {
        title: form.title.trim(),
        maxPlayers: form.maxPlayers,
        closedMessage: form.closedMessage,
        timezoneLabel: tzLabel,
        matchAt: matchAtLocal ? localDatetimeToIso(matchAtLocal, tzLabel) : undefined,
        registrationDeadlineAt: deadlineAtLocal
          ? localDatetimeToIso(deadlineAtLocal, tzLabel)
          : undefined,
        // Keep legacy text fields in sync.
        matchTime: matchAtLocal ? localTimeOnly(matchAtLocal) : form.matchTime,
        registrationDeadline: deadlineAtLocal
          ? localTimeOnly(deadlineAtLocal)
          : form.registrationDeadline,
      });
      toast.success("Pengaturan room disimpan.");
      onSaved();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal simpan settings."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mb-6 soft-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Pengaturan Pendaftaran</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Atur settings room ini. Status (Open/Closed/Archived) diatur via tombol di atas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"
        >
          {open ? "Tutup" : "Edit"}
        </button>
      </div>

      {roomState?.reason && roomState.reason !== "open" && (
        <p className="mt-2 text-xs text-muted-foreground">
          Status efektif:{" "}
          <span className="text-destructive">{roomState.reason.replace("_", " ")}</span>
        </p>
      )}

      {open && (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <SettingField label="Room Title">
            <input
              className="soft-input"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </SettingField>
          <SettingField label="Zona Waktu">
            <SoftSelect value={tzLabel} onValueChange={(v) => setTzLabel(v as TzLabel)}>
              <SoftSelectItem value="WIB">WIB (Jakarta, +07:00)</SoftSelectItem>
              <SoftSelectItem value="WITA">WITA (Makassar, +08:00)</SoftSelectItem>
              <SoftSelectItem value="WIT">WIT (Jayapura, +09:00)</SoftSelectItem>
            </SoftSelect>
          </SettingField>
          <SettingField label="Jadwal Mabar">
            <input
              type="datetime-local"
              className="soft-input"
              value={matchAtLocal}
              onChange={(e) => setMatchAtLocal(e.target.value)}
            />
          </SettingField>
          <SettingField label="Deadline Pendaftaran">
            <input
              type="datetime-local"
              className="soft-input"
              value={deadlineAtLocal}
              onChange={(e) => setDeadlineAtLocal(e.target.value)}
            />
          </SettingField>
          <SettingField label="Max Players">
            <input
              type="number"
              min={5}
              className="soft-input"
              value={form.maxPlayers}
              onChange={(e) => setForm({ ...form, maxPlayers: Number(e.target.value) || 0 })}
            />
          </SettingField>
          <SettingField label="OG Image (Share Preview)" className="md:col-span-2">
            <RoomOgImageField room={room} />
          </SettingField>
          <SettingField label="Foto Juara (Champion)" className="md:col-span-2">
            <RoomWinnerPhotoField room={room} />
          </SettingField>
          <SettingField label="Closed Message" className="md:col-span-2">
            <textarea
              className="soft-input min-h-[72px]"
              value={form.closedMessage}
              onChange={(e) => setForm({ ...form, closedMessage: e.target.value })}
            />
          </SettingField>
          <div className="md:col-span-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setForm(room);
                setOpen(false);
              }}
              className="rounded-lg border border-border bg-card px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {saving ? "Menyimpan..." : "Save Settings"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// Preserved helpers (verbatim from previous admin.tsx)
// ============================================================================

function RoomWinnerPhotoField({ room }: { room: Room }) {
  const generateUploadUrl = useAdminMutation(anyApi.rooms.generateRoomOgUploadUrl);
  const setPhoto = useAdminMutation(anyApi.rooms.setRoomWinnerPhoto);
  const clearPhoto = useAdminMutation(anyApi.rooms.clearRoomWinnerPhoto);
  const [busy, setBusy] = useState<string | null>(null);

  async function upload(slot: "landscape" | "portrait", file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar.");
      return;
    }
    if (file.size > 1024 * 1024 * 5) {
      toast.error("Ukuran foto maks 5 MB.");
      return;
    }
    setBusy(slot);
    try {
      const uploadUrl = (await generateUploadUrl({})) as string;
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error(`Upload gagal (HTTP ${res.status}).`);
      const json = (await res.json()) as { storageId: string };
      await setPhoto({ roomCode: room.roomCode, slot, storageId: json.storageId });
      toast.success(`Foto juara (${slot}) diupdate.`);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal upload foto."));
    } finally {
      setBusy(null);
    }
  }

  async function clear(slot: "landscape" | "portrait") {
    if (!confirm(`Hapus foto juara (${slot})?`)) return;
    try {
      await clearPhoto({ roomCode: room.roomCode, slot });
      toast.success("Foto dihapus.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal hapus foto."));
    }
  }

  const slots = [
    {
      key: "landscape" as const,
      label: "Landscape (desktop)",
      url: room.winnerPhotoLandscapeUrl,
      box: "h-20 w-36",
    },
    {
      key: "portrait" as const,
      label: "Portrait (mobile)",
      url: room.winnerPhotoPortraitUrl,
      box: "h-28 w-20",
    },
  ];

  return (
    <div className="space-y-3">
      <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
        Foto juara tampil di bagian <strong>Juara</strong> room (saat bracket Finished). Portrait
        otomatis dipakai di HP, landscape di desktop.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {slots.map((s) => (
          <div
            key={s.key}
            className="space-y-2 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3"
          >
            <p className="text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              {s.label}
            </p>
            {s.url ? (
              <img
                src={s.url}
                alt={s.label}
                className={`${s.box} rounded-lg border border-[var(--line)] bg-[var(--surface)] object-cover`}
              />
            ) : (
              <div
                className={`${s.box} flex items-center justify-center rounded-lg border border-dashed border-[var(--line)] text-[10px] text-[var(--ink-muted)]`}
              >
                Belum ada
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <label
                className={
                  "soft-button-secondary inline-flex cursor-pointer items-center gap-1.5 text-xs " +
                  (busy === s.key ? "pointer-events-none opacity-60" : "")
                }
              >
                <Upload className="h-3.5 w-3.5" />
                {s.url ? "Ganti" : "Upload"}
                <input
                  type="file"
                  accept="image/*"
                  disabled={busy === s.key}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) upload(s.key, f);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>
              {s.url && (
                <button
                  type="button"
                  onClick={() => clear(s.key)}
                  className="soft-button-secondary inline-flex items-center gap-1.5 text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </button>
              )}
              {busy === s.key && (
                <span className="text-xs text-[var(--ink-muted)]">Mengupload…</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function RoomOgImageField({ room }: { room: Room }) {
  const generateUploadUrl = useAdminMutation(anyApi.rooms.generateRoomOgUploadUrl);
  const setOgImage = useAdminMutation(anyApi.rooms.setRoomOgImage);
  const clearOgImage = useAdminMutation(anyApi.rooms.clearRoomOgImage);
  const [uploading, setUploading] = useState(false);
  // Two-phase status indicator so admin sees what the slow part is:
  // (1) compressing on the client (canvas redraw can take ~500 ms
  // for big PNGs), then (2) uploading the compressed JPEG to Convex.
  const [compressing, setCompressing] = useState(false);
  // Filename of the most recent upload IN THIS SESSION. Lost on
  // page reload because Convex storage doesn't preserve original
  // filenames — we fall back to a generic label after refresh.
  const [recentFilename, setRecentFilename] = useState<string | null>(null);

  async function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar.");
      e.target.value = "";
      return;
    }
    // 10 MB hard cap on the RAW input. The compressor downsizes any
    // image to a 1200×630 JPEG ~250-300 KB before sending to Convex,
    // but we still bound the source so the canvas doesn't OOM the
    // browser tab on a phone-camera RAW.
    if (file.size > 1024 * 1024 * 10) {
      toast.error("Ukuran source max 10 MB. Compress dulu di luar.");
      e.target.value = "";
      return;
    }
    setCompressing(true);
    let blob: Blob;
    try {
      // Auto-compress to the canonical OG size + JPEG quality so the
      // resulting URL serves <300KB to WhatsApp / Discord crawlers.
      // See `compress-image.ts` for the cover-fit math + quality
      // rationale.
      blob = await compressImageToOgSize(file);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal kompres gambar."));
      e.target.value = "";
      setCompressing(false);
      return;
    }
    setCompressing(false);
    setUploading(true);
    try {
      // 3-step Convex storage upload: generate one-shot URL, POST
      // the bytes directly, then patch the room with the returned
      // storageId. Convex docs: https://docs.convex.dev/file-storage/upload-files
      const uploadUrl = (await generateUploadUrl({})) as string;
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body: blob,
      });
      if (!res.ok) {
        throw new Error(`Upload gagal (HTTP ${res.status}).`);
      }
      const json = (await res.json()) as { storageId: string };
      await setOgImage({
        roomCode: room.roomCode,
        storageId: json.storageId,
      });
      setRecentFilename(file.name);
      const kb = Math.round(blob.size / 1024);
      toast.success(`OG image diupdate: ${file.name} (${kb} KB).`);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal upload OG image."));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function onClear() {
    if (!confirm("Hapus OG image custom untuk room ini?")) return;
    try {
      await clearOgImage({ roomCode: room.roomCode });
      setRecentFilename(null);
      toast.success("OG image dihapus. Room akan pakai preview default.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal hapus OG image."));
    }
  }

  const hasImage = !!room.ogImageUrl;
  // Truncate long filenames so the button doesn't blow up the form.
  // Visible in tooltip via title attribute; full name still reachable.
  const shortenName = (name: string) => (name.length > 28 ? name.slice(0, 25) + "…" : name);

  return (
    <div className="space-y-3">
      {hasImage ? (
        <div className="flex items-start gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3">
          <img
            src={room.ogImageUrl ?? undefined}
            alt="OG preview"
            className="h-20 w-36 shrink-0 rounded-lg border border-[var(--line)] bg-[var(--surface)] object-cover"
          />
          <div className="flex-1 space-y-1.5 min-w-0">
            <p className="text-xs font-semibold text-[var(--ink)] truncate">
              {recentFilename ?? "Image custom aktif"}
            </p>
            <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
              WhatsApp / Discord cache preview ~7 hari — share link dengan{" "}
              <code className="rounded bg-[var(--surface)] px-1 py-0.5 text-[10px]">?v=N</code> baru
              untuk force refresh.
            </p>
          </div>
        </div>
      ) : (
        <p className="rounded-[12px] border border-dashed border-[var(--line)] bg-[var(--surface-frame)] p-3 text-xs text-[var(--ink-muted)]">
          Belum ada OG image custom untuk room ini. Upload PNG/JPG biar share preview di WhatsApp /
          Discord nyesuain banner room.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label
          title={recentFilename ?? undefined}
          className={
            "soft-button-secondary inline-flex cursor-pointer items-center gap-1.5 text-xs " +
            (uploading || compressing ? "pointer-events-none opacity-60" : "")
          }
        >
          <Upload className="h-3.5 w-3.5" />
          {hasImage
            ? recentFilename
              ? `Ganti: ${shortenName(recentFilename)}`
              : "Ganti Image"
            : "Upload OG Image"}
          <input
            type="file"
            accept="image/*"
            disabled={uploading || compressing}
            onChange={onFileSelected}
            className="hidden"
          />
        </label>
        {hasImage && (
          <button
            type="button"
            onClick={onClear}
            disabled={uploading || compressing}
            className="soft-button-secondary inline-flex items-center gap-1.5 text-xs"
            title="Hapus OG image custom (kembalikan ke preview default)"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
        )}
        {compressing && <span className="text-xs text-[var(--ink-muted)]">Mengompres…</span>}
        {uploading && <span className="text-xs text-[var(--ink-muted)]">Mengupload…</span>}
      </div>

      <p className="text-[11px] leading-relaxed text-[var(--ink-muted)]">
        Drop gambar apapun (PNG / JPG, max 10 MB). Auto-compress ke <strong>1200×630px</strong> JPG
        biar WhatsApp render preview-nya. Title &amp; description otomatis nyesuain dari{" "}
        <code className="rounded bg-[var(--surface-frame)] px-1 py-0.5">room.title</code>.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="soft-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold">{value}</div>
    </div>
  );
}

function EmptyCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-6 soft-card border-dashed p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

function StatusItem({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "destructive";
}) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-0.5 font-medium ${tone === "destructive" ? "text-destructive" : ""}`}>
        {value}
      </div>
    </div>
  );
}

function PlayerList({
  players,
  onEdit,
  onToggleValid,
  onDelete,
  onChangeStatus,
  onPromote,
  onSubstitute,
  incompleteTeams,
}: {
  players: Player[];
  onEdit: (p: Player) => void;
  onToggleValid: (p: Player) => void;
  onDelete: (p: Player) => void;
  onChangeStatus: (p: Player, nextStatus: string) => void;
  onPromote: (p: Player, teamName: string) => void;
  /** Open the Ganti Pemain dialog with this player as outgoing.
   *  Only relevant for active players that have a `team_name`. */
  onSubstitute: (p: Player) => void;
  /** Team names with < 5 active players. When non-empty, Cadangan
   *  rows show a "Promote ke <Team>" select. */
  incompleteTeams: string[];
}) {
  // Cap the list so a 100-player room doesn't force endless scrolling.
  // Search/filter (applied by the parent) usually narrows below the cap;
  // when there's still more, a toggle reveals the rest.
  const [showAll, setShowAll] = useState(false);
  const LIMIT = 10;
  const visible = showAll ? players : players.slice(0, LIMIT);
  const hiddenCount = players.length - visible.length;
  return (
    <>
      <div className="hidden overflow-hidden soft-card md:block">
        <table className="w-full text-sm">
          <thead className="bg-secondary text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5">Nama</th>
              <th className="px-3 py-2.5">Nickname</th>
              <th className="px-3 py-2.5">Main</th>
              <th className="px-3 py-2.5">Secondary</th>
              <th className="px-3 py-2.5">Rank</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Valid</th>
              <th className="px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => {
              const excluded = isExcludedFromActive(p.status);
              const showPromote = p.status === "Cadangan" && incompleteTeams.length > 0;
              return (
                <tr key={p.id} className="border-t border-border">
                  <td className="px-3 py-2.5">{p.name}</td>
                  <td className="px-3 py-2.5">{p.nickname}</td>
                  <td className="px-3 py-2.5">{p.main_role}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">{p.secondary_role ?? "—"}</td>
                  <td className="px-3 py-2.5">{p.rank}</td>
                  <td className="px-3 py-2.5">
                    {/* Status dropdown — primary admin control on
                     * desktop too. Tints destructive when the value
                     * is excluded (Batal / No-show) or the player
                     * is hard-marked Invalid. */}
                    <SoftSelect
                      size="sm"
                      tone={excluded || !p.is_valid ? "destructive" : "default"}
                      value={p.is_valid ? p.status : "Invalid"}
                      onValueChange={(v) => onChangeStatus(p, v)}
                      disabled={!p.is_valid}
                      placeholder="Status"
                    >
                      {!p.is_valid ? (
                        <SoftSelectItem value="Invalid">Invalid</SoftSelectItem>
                      ) : null}
                      {ADMIN_STATUS_OPTIONS.map((s) => (
                        <SoftSelectItem key={s} value={s}>
                          {s}
                        </SoftSelectItem>
                      ))}
                    </SoftSelect>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className={p.is_valid ? "text-foreground" : "text-destructive"}>
                      {p.is_valid ? "Valid" : "Invalid"}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      <button
                        onClick={() => onEdit(p)}
                        className="rounded-md border border-border bg-card px-2.5 py-1 text-xs hover:bg-secondary"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => onToggleValid(p)}
                        className="rounded-md border border-border bg-card px-2.5 py-1 text-xs hover:bg-secondary"
                      >
                        {p.is_valid ? "Mark Invalid" : "Mark Valid"}
                      </button>
                      <button
                        onClick={() => onDelete(p)}
                        className="rounded-md border border-destructive/40 bg-card px-2.5 py-1 text-xs text-destructive hover:bg-destructive/10"
                      >
                        Hapus
                      </button>
                      {p.is_valid && p.team_name && !isExcludedFromActive(p.status) && (
                        <button
                          onClick={() => onSubstitute(p)}
                          className="rounded-md border border-amber-300/60 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          title="Ganti pemain ini dengan cadangan"
                        >
                          Ganti
                        </button>
                      )}
                      {showPromote && (
                        <SoftSelect
                          size="sm"
                          value={undefined}
                          onValueChange={(v) => {
                            if (v) onPromote(p, v);
                          }}
                          placeholder="Promote ke..."
                        >
                          {incompleteTeams.map((tn) => (
                            <SoftSelectItem key={tn} value={tn}>
                              {tn}
                            </SoftSelectItem>
                          ))}
                        </SoftSelect>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="md:hidden">
        {players.length === 0 ? null : (
          // PERF: One soft-card-flat container with divide-y rows
          // instead of one .soft-card per player. Repeated raised
          // shadows on every row caused noticeable scroll lag on
          // mobile when the room had 20+ registered players. Same
          // visual language as the public Daftar Player accordion
          // (rows inside a single rounded surface). Logic / actions
          // unchanged.
          <ul className="soft-card-flat divide-y divide-[var(--line)]">
            {visible.map((p) => {
              const excluded = isExcludedFromActive(p.status);
              const showPromote = p.status === "Cadangan" && incompleteTeams.length > 0;
              return (
                <li key={p.id} className="px-4 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold" style={{ overflowWrap: "anywhere" }}>
                        {p.name}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">{p.nickname}</div>
                    </div>
                    {/* Status dropdown — primary admin control. Tints
                     * destructive when the player is in an excluded
                     * status (Batal / No-show) or marked invalid. */}
                    <SoftSelect
                      size="sm"
                      tone={excluded || !p.is_valid ? "destructive" : "default"}
                      value={p.is_valid ? p.status : "Invalid"}
                      onValueChange={(v) => onChangeStatus(p, v)}
                      disabled={!p.is_valid}
                      placeholder="Status"
                      className="shrink-0"
                      align="end"
                    >
                      {!p.is_valid ? (
                        <SoftSelectItem value="Invalid">Invalid</SoftSelectItem>
                      ) : null}
                      {ADMIN_STATUS_OPTIONS.map((s) => (
                        <SoftSelectItem key={s} value={s}>
                          {s}
                        </SoftSelectItem>
                      ))}
                    </SoftSelect>
                  </div>
                  <div className="mt-2 text-xs text-muted-foreground">
                    {p.main_role}
                    {p.secondary_role ? ` / ${p.secondary_role}` : ""} · {p.rank}
                    {p.team_name ? (
                      <>
                        {" · "}
                        <span className="text-foreground">{p.team_name}</span>
                      </>
                    ) : null}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <button
                      onClick={() => onEdit(p)}
                      className="rounded-md border border-border bg-card px-2.5 py-1 text-xs"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => onToggleValid(p)}
                      className="rounded-md border border-border bg-card px-2.5 py-1 text-xs"
                    >
                      {p.is_valid ? "Mark Invalid" : "Mark Valid"}
                    </button>
                    <button
                      onClick={() => onDelete(p)}
                      className="rounded-md border border-destructive/40 bg-card px-2.5 py-1 text-xs text-destructive hover:bg-destructive/10"
                    >
                      Hapus
                    </button>
                    {p.is_valid && p.team_name && !isExcludedFromActive(p.status) && (
                      <button
                        onClick={() => onSubstitute(p)}
                        className="rounded-md border border-amber-300/60 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                        title="Ganti pemain ini dengan cadangan"
                      >
                        Ganti
                      </button>
                    )}
                    {/* Promote ke Team — only for Cadangan rows when
                     * at least one active team is short of 5. Tap a
                     * team in the select to promote this cadangan
                     * into that team with derived role assignment. */}
                    {showPromote && (
                      <SoftSelect
                        size="sm"
                        value={undefined}
                        onValueChange={(v) => {
                          if (v) onPromote(p, v);
                        }}
                        placeholder="Promote ke..."
                      >
                        {incompleteTeams.map((tn) => (
                          <SoftSelectItem key={tn} value={tn}>
                            {tn}
                          </SoftSelectItem>
                        ))}
                      </SoftSelect>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {players.length > LIMIT && (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-1.5 text-xs font-medium text-foreground transition hover:bg-secondary"
          >
            {showAll
              ? "Tampilkan lebih sedikit"
              : `Tampilkan semua (${players.length}) · ${hiddenCount} lainnya`}
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showAll ? "rotate-180" : ""}`}
              aria-hidden
            />
          </button>
        </div>
      )}
    </>
  );
}

function EditDialog({
  player,
  onClose,
  onSaved,
}: {
  player: Player;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    name: player.name,
    nickname: player.nickname,
    main_role: player.main_role,
    secondary_role: player.secondary_role ?? "",
    rank: player.rank,
    status: player.status,
    mood: (player.mood ?? "") as Mood | "",
  });
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!form.name.trim() || !form.nickname.trim()) {
      toast.error("Nama dan nickname wajib diisi.");
      return;
    }
    setSaving(true);
    try {
      await updatePlayer(player.id, {
        name: form.name.trim(),
        nickname: form.nickname.trim(),
        main_role: form.main_role as Role,
        secondary_role: (form.secondary_role || null) as Role | null,
        rank: form.rank as Rank,
        status: form.status as Status,
        mood: form.mood ? (form.mood as Mood) : "",
      });
      toast.success("Data player diupdate.");
      onSaved();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal update."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 md:items-center md:p-4">
      <div className="w-full max-w-md rounded-t-2xl bg-card p-5 md:rounded-2xl">
        <h3 className="text-lg font-semibold">Edit Player</h3>
        <div className="mt-4 space-y-3">
          <DialogField label="Nama">
            <input
              className="soft-input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </DialogField>
          <DialogField label="Nickname ML">
            <input
              className="soft-input"
              value={form.nickname}
              onChange={(e) => setForm({ ...form, nickname: e.target.value })}
            />
          </DialogField>
          <DialogField label="Main Role">
            <SoftSelect
              value={form.main_role}
              onValueChange={(v) => setForm({ ...form, main_role: v as Role })}
            >
              {ROLES.map((r) => (
                <SoftSelectItem key={r} value={r}>
                  {r}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </DialogField>
          <DialogField label="Secondary Role">
            {/* Radix Select forbids item value="", so we use a sentinel
                __none for the "no secondary role" option. */}
            <SoftSelect
              value={form.secondary_role || "__none"}
              onValueChange={(v) =>
                setForm({
                  ...form,
                  secondary_role: v === "__none" ? "" : (v as Role),
                })
              }
            >
              <SoftSelectItem value="__none">—</SoftSelectItem>
              {ROLES.map((r) => (
                <SoftSelectItem key={r} value={r}>
                  {r}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </DialogField>
          <DialogField label="Rank">
            <SoftSelect
              value={form.rank}
              onValueChange={(v) => setForm({ ...form, rank: v as Rank })}
            >
              {RANKS.map((r) => (
                <SoftSelectItem key={r} value={r}>
                  {r}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </DialogField>
          <DialogField label="Status">
            <SoftSelect
              value={form.status}
              onValueChange={(v) => setForm({ ...form, status: v as Status })}
            >
              {STATUSES.map((s) => (
                <SoftSelectItem key={s} value={s}>
                  {s}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </DialogField>
          <DialogField label="Mood (opsional)">
            <SoftSelect
              value={form.mood || undefined}
              onValueChange={(v) =>
                setForm({
                  ...form,
                  mood: (v === "__none__" ? "" : v) as Mood | "",
                })
              }
              placeholder="Tidak diisi"
            >
              <SoftSelectItem value="__none__">— Tidak diisi —</SoftSelectItem>
              {MOODS.map((m) => (
                <SoftSelectItem key={m} value={m}>
                  {m}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </DialogField>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-border bg-card px-4 py-2 text-sm"
          >
            Batal
          </button>
          <button
            onClick={save}
            disabled={saving}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {saving ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Admin Ganti Pemain (substitute) modal. Lists eligible reserve
// players (valid, active-eligible status, no team_name) so admin
// can pick one to slot into the outgoing player's team. Outgoing's
// teamName + assignedRole are inherited by incoming server-side.
//
// Dropdowns use SoftSelect (project standard — never a native OS
// picker). Server-side validation in convex/substitute_guard.ts
// (12 specs) guards the same rules even if the client UI is bypassed.
function SubstituteDialog({
  outgoing,
  allPlayers,
  roomCode,
  onCancel,
  onConfirm,
}: {
  outgoing: Player;
  allPlayers: Player[];
  /** Used as a hint only — server-side query is the source of truth. */
  roomCode: string;
  onCancel: () => void;
  onConfirm: (incoming: Player, outgoingStatus: "Batal" | "No-show") => void;
}) {
  const [incomingId, setIncomingId] = useState<string | "">("");
  const [outStatus, setOutStatus] = useState<"Batal" | "No-show">("Batal");
  // Server-computed eligible substitutes. Includes:
  //   - true reserves (no team_name)
  //   - players whose team has no remaining Upcoming matches
  // Fetched once on mount; the substitutePlayer mutation re-validates.
  const [serverCandidates, setServerCandidates] = useState<Player[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setServerCandidates(null);
    setLoadError(null);
    (async () => {
      try {
        const list = await listEligibleSubstitutes(outgoing.id);
        if (!cancelled) setServerCandidates(list);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Gagal memuat daftar pengganti");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [outgoing.id]);

  // Fallback path: while the server query is in-flight, derive a
  // local candidate list from `allPlayers` so the modal isn't blank.
  // Local fallback is conservative (only valid + active-eligible
  // status + not the outgoing player); it does NOT exclude players
  // who are still in active teams. The server query replaces this
  // as soon as it returns.
  const localFallback = useMemo(() => {
    return allPlayers.filter((p) => {
      if (p.id === outgoing.id) return false;
      if (!p.is_valid) return false;
      if (isExcludedFromActive(p.status)) return false;
      return true;
    });
  }, [allPlayers, outgoing.id]);

  const candidates = serverCandidates ?? localFallback;
  // Marker so the empty-state text reflects whether the server has
  // responded yet.
  const isLoading = serverCandidates === null && !loadError;
  // Suppress unused-prop warning; roomCode is kept as a hint that may
  // be used in future client-side fallback paths.
  void roomCode;

  const incoming = candidates.find((p) => p.id === incomingId) ?? null;
  const canSubmit = !!incoming;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-t-2xl bg-card p-5 md:rounded-2xl">
        <h3 className="text-lg font-semibold">Ganti Pemain</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Pilih pengganti untuk menggantikan{" "}
          <strong className="text-foreground">{outgoing.nickname}</strong>
          {outgoing.team_name ? (
            <>
              {" "}
              di team <strong className="text-foreground">{outgoing.team_name}</strong>
            </>
          ) : null}
          {outgoing.assigned_role ? (
            <>
              . Role akan mengikuti slot lama:{" "}
              <strong className="text-foreground">{outgoing.assigned_role}</strong>.
            </>
          ) : (
            "."
          )}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Pilih player yang belum masuk roster aktif (cadangan, atau dari team yang sudah
          tereliminasi).
        </p>
        {loadError ? (
          <p className="mt-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            Gagal load daftar dari server: {loadError}. Menampilkan fallback lokal — server tetap
            akan validasi pada saat submit.
          </p>
        ) : null}

        <div className="mt-4 space-y-3">
          <DialogField label="Pengganti">
            <SoftSelect
              value={incomingId || undefined}
              onValueChange={(v) => setIncomingId(v)}
              placeholder={
                isLoading
                  ? "Memuat daftar pengganti..."
                  : candidates.length === 0
                    ? "Tidak ada pengganti eligible"
                    : `Pilih pengganti (${candidates.length} eligible)`
              }
              disabled={candidates.length === 0}
            >
              {candidates.map((c) => {
                const parts = [
                  c.nickname || c.name || "(tanpa nickname)",
                  c.name && c.name !== c.nickname ? c.name : null,
                  c.status || null,
                  c.assigned_role || c.main_role || null,
                  c.team_name ? `ex-${c.team_name}` : "Cadangan",
                ].filter((x): x is string => Boolean(x));
                return (
                  <SoftSelectItem key={c.id} value={c.id}>
                    {parts.join(" · ")}
                  </SoftSelectItem>
                );
              })}
            </SoftSelect>
          </DialogField>
          <DialogField label="Status pemain lama">
            <SoftSelect
              value={outStatus}
              onValueChange={(v) => setOutStatus(v as "Batal" | "No-show")}
            >
              <SoftSelectItem value="Batal">Batal</SoftSelectItem>
              <SoftSelectItem value="No-show">No-show</SoftSelectItem>
            </SoftSelect>
          </DialogField>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-border bg-card px-4 py-2 text-sm"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => incoming && onConfirm(incoming, outStatus)}
            disabled={!canSubmit}
            className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Konfirmasi Ganti
          </button>
        </div>
      </div>
    </div>
  );
}

function DialogField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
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

// ============================================================================
// Bracket Match section
// ============================================================================

export function BracketSection({
  roomCode,
  roomId,
  roomTitle,
  splitResult,
  brandedSelection,
  players,
  actorLabel,
  roomMatchAt,
  roomTz,
}: {
  roomCode: string;
  roomId: string;
  roomTitle: string;
  splitResult: SplitResult | null;
  brandedSelection: BrandedTeam[];
  /** Room player list — used to populate the per-match MVP select. */
  players: Player[];
  /** Admin session label for audit-log stamps. */
  actorLabel: string;
  roomMatchAt?: string;
  roomTz?: string;
}) {
  // Reactive: bracket + matches via useQuery. Convex pushes updates
  // the moment any admin mutation lands (updateMatchResult,
  // resetMatchResult, setMatchMvp, etc.) — eliminates the prior
  // race where polling fetched data BEFORE the save committed and
  // its stale response clobbered the just-saved values.
  const board = useQuery(anyApi.brackets.getBracketBoard, roomCode ? { roomCode } : "skip") as
    | { bracket: BracketRow | null; matches: BracketMatchRow[] }
    | undefined;
  const bracket = board?.bracket ?? null;
  const matches = board?.matches ?? [];
  // Auto-schedule controls (admin): bulk-fill date+time for every match,
  // then fine-tune any match manually on its card.
  const [schedStart, setSchedStart] = useState("");
  const [schedParallel, setSchedParallel] = useState(2);
  const [schedBusy, setSchedBusy] = useState(false);
  // Schedule mode toggle. "auto" runs the formula across every match in
  // one click + cascades downstream times after each result save;
  // "manual" hides the auto controls so admin sets times per match via
  // each card's calendar input — useful when the tournament spans
  // uneven days, custom breaks, or reschedules after a result is in.
  //
  // Persisted in localStorage per-room so once admin picks "manual",
  // those manually-set times don't get clobbered by an autoSchedule
  // run on the next session/tab. Default = "manual" so brand-new
  // brackets don't auto-overwrite times the moment admin saves a
  // result before they've explicitly opted into Auto mode.
  const scheduleModeStorageKey = `plp-schedule-mode-${roomCode}`;
  const [scheduleMode, setScheduleModeState] = useState<"auto" | "manual">(() => {
    if (typeof window === "undefined") return "manual";
    try {
      const v = window.localStorage.getItem(scheduleModeStorageKey);
      return v === "auto" || v === "manual" ? v : "manual";
    } catch {
      return "manual";
    }
  });
  const setScheduleMode = (next: "auto" | "manual") => {
    setScheduleModeState(next);
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(scheduleModeStorageKey, next);
    } catch {
      // localStorage disabled / quota — non-blocking, mode just won't
      // survive reload but in-memory still works.
    }
  };
  // Selected team for the bottom-sheet roster preview. Tap a team row
  // in the Bracket Board → opens TeamLineupSheet with that team's
  // mains + reserves. Mobile-first; gracefully scales to desktop.
  const [lineupTeam, setLineupTeam] = useState<string | null>(null);
  useEffect(() => {
    setSchedStart((s) => s || isoToLocalInput(roomMatchAt, roomTz));
  }, [roomMatchAt, roomTz]);
  const autoSchedule = async () => {
    if (!schedStart) {
      toast.error("Isi tanggal & jam mulai dulu.");
      return;
    }
    const items = computeAutoSchedule(
      matches,
      {
        startLocal: schedStart,
        parallelPerSlot: schedParallel,
        slotGapMinutes: 30,
      },
      roomTz,
    );
    if (items.length === 0) {
      toast.error("Belum ada match buat dijadwalin.");
      return;
    }
    setSchedBusy(true);
    try {
      await setMatchTimesBulk(items);
      toast.success(`Jadwal ${items.length} match diisi otomatis.`);
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal auto-jadwal."));
    } finally {
      setSchedBusy(false);
    }
  };
  // Schedule LOCK: finishing or resetting a match must NEVER change any
  // match's date/time — not the finished match, not the "next" match,
  // nothing. The schedule is owned entirely by the explicit "Auto
  // Jadwal" button (bulk compute over every match incl. placeholders)
  // and per-match manual edits. Match results never touch it.
  const autoRescheduleIfNeeded = () => {
    // intentionally no-op — schedule is locked against match results.
  };
  const loading = board === undefined;
  const [busy, setBusy] = useState(false);
  // Phase 8 — bracket creation controls.
  const [creationMode, setCreationMode] = useState<"random" | "manual">("random");
  const [seedOrder, setSeedOrder] = useState<string[]>([]);

  // No-op stub kept for compatibility with onChanged call sites.
  // Reactive useQuery handles the refresh automatically.
  async function reload() {
    // Tiny yield so any caller awaiting reload() doesn't return
    // synchronously (matches old async semantics).
    await Promise.resolve();
  }

  const teamNames = useMemo(() => {
    if (!splitResult) return [] as string[];
    // Use the random branded selection from the parent if available;
    // fall back to canonical pool position so older flows still work.
    return splitResult.teams.map((t) => {
      const branded = brandedSelection[t.index - 1];
      if (branded) return branded.name;
      return getBrandedTeam(t.index).name;
    });
  }, [splitResult, brandedSelection]);

  // Keep the manual seed order in sync with the generated team list.
  useEffect(() => {
    setSeedOrder(teamNames);
  }, [teamNames]);

  const dePow2 = (n: number) => n >= 4 && (n & (n - 1)) === 0;

  async function handleGenerate() {
    if (teamNames.length < 2) {
      toast.error("Split team dulu (minimal 2 team) sebelum generate bracket.");
      return;
    }
    if (!dePow2(teamNames.length)) {
      toast.error(
        "Bracket butuh 4, 8, 16, 32, atau 64 team. Untuk jumlah lain pakai Build Tournament di atas.",
      );
      return;
    }
    if (bracket && !confirm("Bracket lama akan dihapus. Lanjut buat bracket baru?")) {
      return;
    }
    // Manual seeding uses the admin-arranged order; random uses the
    // split output order (server seeds by array position either way).
    const orderedTeams =
      creationMode === "manual" && seedOrder.length === teamNames.length ? seedOrder : teamNames;
    setBusy(true);
    try {
      await createBracketFromGeneratedTeams({
        roomCode,
        title: `Bracket ${roomTitle}`,
        teamNames: orderedTeams,
        bracketMode: "double_elimination",
        creationMode,
      });
      toast.success("Bracket dibuat.");
      await reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal buat bracket."));
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    if (!confirm("Reset semua match dan hapus bracket ini?")) return;
    setBusy(true);
    try {
      await resetBracket(roomCode);
      toast.success("Bracket di-reset.");
      await reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal reset."));
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/room/${roomCode}/bracket`
        : `/room/${roomCode}/bracket`;
    const text = formatBracketWhatsApp(roomTitle, bracket, matches, url);
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Jadwal match dicopy.");
    } catch {
      toast.error("Gagal copy.");
    }
  }

  const grouped = useMemo(() => groupByRound(matches), [matches]);
  const totalRounds = matches.length === 0 ? 0 : Math.max(...grouped.keys());
  const isDE = bracket?.bracketMode === "double_elimination";
  const isDraftBuilder = bracket?.status === "Draft";
  // Editor (state value: "list") = full edit cards per round (default;
  // preserves existing edit muscle-memory). Bracket Board (state
  // value: "bracket") = read-only column-per-round overview.
  // Persisted in component state only — view choice doesn't need to
  // survive reloads.
  const [bracketView, setBracketView] = useState<"list" | "bracket">("list");

  return (
    <section className="mb-6">
      <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">
        Bracket Match
        {bracket && (
          <span className="ml-2 inline-flex items-center rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-2 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
            {bracket.bracketMode === "double_elimination"
              ? "Double Elimination"
              : "Single Elimination"}
          </span>
        )}
      </h2>

      {/* Phase 8.1 — Tournament Builder: create empty structure + assign teams.
       *  Self-gates: create form when no bracket, assignment panel when Draft,
       *  renders nothing once the tournament is Active (existing editor takes over). */}
      <TournamentBuilderPanel
        roomCode={roomCode}
        roomTitle={roomTitle}
        bracket={bracket}
        matches={matches}
        players={players}
        brandedTeamNames={teamNames}
        onChanged={reload}
      />

      {/* Creation controls — DEPRECATED. The Phase 8.1 Tournament
       *  Builder above (CreatePanel + AssignmentPanel) is now the
       *  canonical "no bracket yet" path. The old legacy block below
       *  surfaced double-elim seeding controls when a Split Team had
       *  produced a team list; it duplicated functionality and made
       *  admin unsure which button to press. Kept as a comment for
       *  history. The `handleGenerate` mutation itself is still
       *  invoked by the "Buat Ulang Bracket" button below for
       *  rebuilding an existing Active/Finished bracket. */}
      {/* Legacy block intentionally removed — see Tournament Builder above. */}

      <div className={"mb-3 flex-wrap gap-2 " + (isDraftBuilder ? "hidden" : "flex")}>
        {bracket && (
          <button
            type="button"
            onClick={handleGenerate}
            disabled={busy || teamNames.length < 2}
            className="soft-button-secondary !border-amber-500/40 !bg-amber-500/10 !text-amber-800 hover:!bg-amber-500/20"
            title="Buat ulang bracket dari hasil split team (overwrite bracket lama)"
          >
            Buat Ulang Bracket
          </button>
        )}
        <button
          type="button"
          onClick={handleCopy}
          disabled={busy || !bracket}
          className="soft-button-secondary"
        >
          Copy Jadwal Match
        </button>
        <button
          type="button"
          onClick={handleReset}
          disabled={busy || !bracket}
          className="soft-button-secondary"
        >
          Reset Bracket
        </button>
      </div>

      {/* View toggle. Two-button pill — NOT a native <select>.
       *  Tabs: [Editor] (form cards, default; preserves admin's
       *  existing edit muscle-memory) and [Bracket Board]
       *  (read-only visual overview).
       */}
      {bracket && bracket.status !== "Draft" && matches.length > 0 && (
        <div
          role="tablist"
          aria-label="Tampilan bracket"
          className="mb-3 inline-flex rounded-full border border-[color:var(--line-strong)] bg-[var(--surface)] p-0.5 text-xs font-semibold"
        >
          <button
            role="tab"
            type="button"
            aria-selected={bracketView === "list"}
            onClick={() => setBracketView("list")}
            className={
              "rounded-full px-3 py-1 transition-colors " +
              (bracketView === "list"
                ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
            }
          >
            Editor
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={bracketView === "bracket"}
            onClick={() => setBracketView("bracket")}
            className={
              "rounded-full px-3 py-1 transition-colors " +
              (bracketView === "bracket"
                ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
            }
          >
            Bracket Board
          </button>
        </div>
      )}

      {loading ? (
        <EmptyCard>Memuat bracket...</EmptyCard>
      ) : !bracket ? (
        <EmptyCard>
          {teamNames.length < 2
            ? "Split team dulu, lalu klik Generate Match untuk buat bracket."
            : "Belum ada bracket. Klik Generate Match untuk buat dari hasil split team."}
        </EmptyCard>
      ) : bracket.status === "Draft" ? null : (
        <div className="space-y-4">
          {matches.length > 0 && (
            <div className="soft-card !p-3 space-y-3">
              {/* Mode toggle: Auto fills the whole bracket from a formula;
               *  Manual hides the auto controls so admin sets time per
               *  match via each card's calendar input. */}
              <div
                role="tablist"
                aria-label="Mode penjadwalan"
                className="inline-flex rounded-full border border-[color:var(--line-strong)] bg-[var(--surface)] p-0.5 text-xs font-semibold"
              >
                <button
                  role="tab"
                  type="button"
                  aria-selected={scheduleMode === "auto"}
                  onClick={() => setScheduleMode("auto")}
                  className={
                    "rounded-full px-3 py-1 transition-colors " +
                    (scheduleMode === "auto"
                      ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
                  }
                >
                  Auto Jadwal
                </button>
                <button
                  role="tab"
                  type="button"
                  aria-selected={scheduleMode === "manual"}
                  onClick={() => setScheduleMode("manual")}
                  className={
                    "rounded-full px-3 py-1 transition-colors " +
                    (scheduleMode === "manual"
                      ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
                  }
                >
                  Set Manual
                </button>
              </div>

              {scheduleMode === "auto" ? (
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                      Mulai (hari 1)
                    </label>
                    <input
                      type="datetime-local"
                      value={schedStart}
                      onChange={(e) => setSchedStart(e.target.value)}
                      className="soft-input !py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                      Paralel/slot
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={schedParallel}
                      onChange={(e) => setSchedParallel(Number(e.target.value) || 1)}
                      className="soft-input !py-1.5 w-20 text-sm"
                    />
                  </div>
                  <button
                    onClick={autoSchedule}
                    disabled={schedBusy}
                    className="soft-button-secondary !bg-[var(--ink)] !text-white !border-[var(--ink)] hover:!bg-[var(--ink-secondary)] hover:!border-[var(--ink-secondary)]"
                  >
                    {schedBusy ? "Mengisi…" : "Isi Otomatis"}
                  </button>
                  <p className="w-full text-[11px] leading-relaxed text-[var(--ink-muted)]">
                    Tiap ronde = 1 hari, mulai jam yang sama (match paralel barengan, slot
                    berikutnya +30 menit). Winner Bracket dulu, lalu tiap ronde Lower Bracket di
                    hari sendiri jam sama, terus Grand Final. BYE di-skip. Bisa diubah per match di
                    kartunya.
                  </p>
                </div>
              ) : (
                <p className="text-[11px] leading-relaxed text-[var(--ink-muted)]">
                  Mode manual aktif — set tanggal &amp; jam tiap match langsung di kartu match-nya
                  (klik kalender di tiap kartu). Berguna kalau jadwal turnamen lu ada hari kosong,
                  jam break, atau reschedule pas hasil match udah masuk.
                </p>
              )}
            </div>
          )}
          {bracket.status === "Finished" && bracket.championTeamName && (
            <div className="soft-card bg-secondary/40 p-4">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Juara</div>
              <div className="mt-1 text-lg font-semibold">{bracket.championTeamName}</div>
            </div>
          )}
          {isDE ? (
            bracketView === "list" ? (
              <DoubleElimEditor
                matches={matches}
                players={players}
                onChanged={reload}
                onResultChanged={autoRescheduleIfNeeded}
                roomId={roomId}
                actorLabel={actorLabel}
              />
            ) : (
              <DoubleElimBoard
                matches={matches}
                players={players}
                mode="admin"
                scheduleTz={roomTz}
                onSetMatchTime={
                  scheduleMode === "auto"
                    ? undefined
                    : (matchId, time) =>
                        setMatchTime(matchId, time)
                          .then(() => reload())
                          .catch((e) => toast.error(extractErrorMessage(e, "Gagal set jam match.")))
                }
                onEditMatch={(matchId) => {
                  setBracketView("list");
                  requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                      const el = document.getElementById("editor-match-" + matchId);
                      if (el) {
                        el.scrollIntoView({ behavior: "smooth", block: "center" });
                      }
                    });
                  });
                }}
                onTeamClick={setLineupTeam}
              />
            )
          ) : bracketView === "list" ? (
            [...grouped.keys()]
              .sort((a, b) => a - b)
              .map((round) => (
                <div key={round} className="soft-card p-4">
                  <h3 className="mb-3 text-base font-semibold">{roundLabel(round, totalRounds)}</h3>
                  <div className="grid gap-3 md:grid-cols-2">
                    {(grouped.get(round) ?? []).map((m) => (
                      <BracketMatchCard
                        key={m._id}
                        match={m}
                        players={players}
                        onChanged={reload}
                        onResultChanged={autoRescheduleIfNeeded}
                        roomId={roomId}
                        actorLabel={actorLabel}
                      />
                    ))}
                  </div>
                </div>
              ))
          ) : (
            <BracketBoardView
              matches={matches}
              players={players}
              mode="admin"
              scheduleTz={roomTz}
              onSetMatchTime={
                scheduleMode === "auto"
                  ? undefined
                  : (matchId, time) =>
                      setMatchTime(matchId, time)
                        .then(() => reload())
                        .catch((e) => toast.error(extractErrorMessage(e, "Gagal set jam match.")))
              }
              onEditMatch={(matchId) => {
                setBracketView("list");
                // Two rAF: first for the view-flip render, second so
                // BracketMatchCard exists in the DOM before we scroll.
                requestAnimationFrame(() => {
                  requestAnimationFrame(() => {
                    const el = document.getElementById("editor-match-" + matchId);
                    if (el) {
                      el.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      });
                    }
                  });
                });
              }}
              onTeamClick={setLineupTeam}
            />
          )}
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

function DoubleElimEditor({
  matches,
  players,
  onChanged,
  onResultChanged,
  roomId,
  actorLabel,
}: {
  matches: BracketMatchRow[];
  players: Player[];
  onChanged: () => void;
  onResultChanged?: () => void;
  roomId: string;
  actorLabel: string;
}) {
  const sections: { key: string; label: string }[] = [
    { key: "winner", label: "Winner Bracket" },
    { key: "loser", label: "Lower Bracket" },
    { key: "grand_final", label: "Grand Final" },
  ];
  return (
    <>
      {sections.map((s) => {
        const inSection = matches
          .filter((m) => (m.bracketSection ?? "winner") === s.key)
          .sort((a, b) => a.round - b.round || a.matchNumber - b.matchNumber);
        if (inSection.length === 0) return null;
        return (
          <div key={s.key} className="soft-card p-4">
            <h3 className="mb-3 text-base font-semibold">{s.label}</h3>
            <div className="grid gap-3 md:grid-cols-2">
              {inSection.map((m) => (
                <BracketMatchCard
                  key={m._id}
                  match={m}
                  players={players}
                  onChanged={onChanged}
                  onResultChanged={onResultChanged}
                  roomId={roomId}
                  actorLabel={actorLabel}
                />
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}

function BracketMatchCard({
  match,
  players,
  onChanged,
  onResultChanged,
  roomId,
  actorLabel,
}: {
  match: BracketMatchRow;
  players: Player[];
  onChanged: () => void;
  /** Fires after a match RESULT changes (Save / Reset). Used by the
   *  parent to re-run autoSchedule when scheduleMode === "auto" so
   *  downstream matches' times stay in sync as winners advance. */
  onResultChanged?: () => void;
  roomId: string;
  actorLabel: string;
}) {
  const [scoreA, setScoreA] = useState(match.teamAScore?.toString() ?? "");
  const [scoreB, setScoreB] = useState(match.teamBScore?.toString() ?? "");
  const [winner, setWinner] = useState(match.winnerTeamName ?? "");
  const [mvp, setMvp] = useState(match.mvpPlayerId ?? "");
  const [saving, setSaving] = useState(false);

  // Resync from props only when switching to a DIFFERENT match
  // (match._id change). Field-level deps (teamAScore, etc.) are
  // intentionally NOT in the dep list — they would wipe an
  // in-progress admin edit the moment another admin saved a
  // different match (reactive cross-tab updates).
  useEffect(() => {
    setScoreA(match.teamAScore?.toString() ?? "");
    setScoreB(match.teamBScore?.toString() ?? "");
    setWinner(match.winnerTeamName ?? "");
    setMvp(match.mvpPlayerId ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match._id]);

  // MVP candidates filtered to teamA + teamB members, excluding
  // Cadangan / Batal / No-show / Mark-Invalid players. Pure helper
  // (`getMvpCandidates`) covered by 8 specs.
  const mvpCandidates = useMemo(() => getMvpCandidates(match, players), [match, players]);

  if (match.status === "Bye") {
    return (
      <div className="rounded-lg border border-border bg-secondary/30 p-3 text-sm">
        <div className="text-xs uppercase tracking-wide text-muted-foreground">
          Match {match.matchNumber}
        </div>
        <div className="mt-1 font-medium">
          {match.byeTeamName} mendapat BYE dan otomatis lanjut.
        </div>
      </div>
    );
  }

  async function save() {
    if (!winner) {
      toast.error("Pilih pemenang dulu.");
      return;
    }
    const a = Number(scoreA);
    const b = Number(scoreB);
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      toast.error("Skor harus angka.");
      return;
    }
    setSaving(true);
    try {
      await updateMatchResult({
        matchId: match._id,
        teamAScore: a,
        teamBScore: b,
        winnerTeamName: winner,
      });
      void logAdminAction({
        roomId,
        action: "match.result",
        actorLabel,
        targetType: "match",
        targetId: match._id,
        targetLabel: `Match ${match.matchNumber}: ${match.teamAName} ${a} - ${b} ${match.teamBName} (W: ${winner})`,
      });
      toast.success("Hasil disimpan.");
      onChanged();
      onResultChanged?.();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal simpan."));
    } finally {
      setSaving(false);
    }
  }

  async function reset() {
    setSaving(true);
    try {
      await resetMatchResult(match._id);
      void logAdminAction({
        roomId,
        action: "match.reset",
        actorLabel,
        targetType: "match",
        targetId: match._id,
        targetLabel: `Match ${match.matchNumber}`,
      });
      toast.success("Hasil di-reset.");
      onChanged();
      onResultChanged?.();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal reset."));
    } finally {
      setSaving(false);
    }
  }

  const isFinished = match.status === "Finished";

  return (
    <div
      id={`editor-match-${match._id}`}
      className="rounded-lg border border-border bg-card p-3 scroll-mt-4"
    >
      <div className="text-xs uppercase tracking-wide text-muted-foreground">
        Match {match.matchNumber}
      </div>
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
        <span className="font-medium truncate">{match.teamAName}</span>
        <span className="text-xs text-muted-foreground">vs</span>
        <span className="font-medium truncate text-right">{match.teamBName}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <input
          type="number"
          min={0}
          inputMode="numeric"
          className="soft-input"
          placeholder="Skor A"
          value={scoreA}
          onChange={(e) => setScoreA(e.target.value)}
        />
        <input
          type="number"
          min={0}
          inputMode="numeric"
          className="soft-input"
          placeholder="Skor B"
          value={scoreB}
          onChange={(e) => setScoreB(e.target.value)}
        />
      </div>
      <div className="mt-2">
        <SoftSelect
          value={winner || undefined}
          onValueChange={(v) => setWinner(v)}
          placeholder="Pilih pemenang"
        >
          {match.teamAName && (
            <SoftSelectItem value={match.teamAName}>{match.teamAName}</SoftSelectItem>
          )}
          {match.teamBName && (
            <SoftSelectItem value={match.teamBName}>{match.teamBName}</SoftSelectItem>
          )}
        </SoftSelect>
      </div>
      {/* MVP (opsional) — saved immediately on change so admin can
       * pick / change / clear independently of the score Save flow.
       * Disabled when no candidates exist (no Cadangan-only or empty
       * teams). Native <select> here keeps the picker tight; the
       * winner above stays SoftSelect to match the existing style.
       */}
      <div className="mt-2">
        <label className="text-xs text-muted-foreground">MVP (opsional)</label>
        <SoftSelect
          size="md"
          className="mt-1 w-full"
          value={mvp || undefined}
          disabled={saving || mvpCandidates.length === 0}
          placeholder="Belum dipilih"
          onValueChange={async (v) => {
            // Sentinel '__clear__' ⇢ clear (Radix Select disallows
            // an item with value="").
            const next = v === "__clear__" ? "" : v;
            setMvp(next);
            setSaving(true);
            try {
              await setMatchMvp(match._id, next || null);
              const mvpPlayer = next ? players.find((p) => p.id === next) : null;
              void logAdminAction({
                roomId,
                action: next ? "match.mvp_set" : "match.mvp_clear",
                actorLabel,
                targetType: "match",
                targetId: match._id,
                targetLabel: next
                  ? `Match ${match.matchNumber} MVP: ${mvpPlayer?.nickname ?? next}`
                  : `Match ${match.matchNumber}`,
              });
              toast.success(next ? "MVP disimpan." : "MVP dihapus.");
              onChanged();
            } catch (err) {
              toast.error(extractErrorMessage(err, "Gagal simpan MVP."));
              // Roll back local state on failure.
              setMvp(match.mvpPlayerId ?? "");
            } finally {
              setSaving(false);
            }
          }}
        >
          <SoftSelectItem value="__clear__">Belum dipilih</SoftSelectItem>
          {mvpCandidates.map((p) => (
            <SoftSelectItem key={p.id} value={p.id}>
              {p.nickname || p.name} · {p.team_name}
            </SoftSelectItem>
          ))}
        </SoftSelect>
      </div>
      <div className="mt-2 flex justify-end gap-2">
        <button
          type="button"
          onClick={reset}
          disabled={saving || !isFinished}
          className="rounded-md border border-border bg-card px-2.5 py-1 text-xs hover:bg-secondary disabled:opacity-50"
        >
          Reset
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-50"
        >
          {saving ? "Menyimpan..." : "Save Result"}
        </button>
      </div>
    </div>
  );
}
