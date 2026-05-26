import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  fetchPlayersByRoom,
  updatePlayer,
  deletePlayer,
  countValidPlayersByRoom,
  assignTeamsToPlayers,
  clearTeamAssignmentsForRoom,
  promotePlayerToTeam,
  ROLES,
  RANKS,
  STATUSES,
  ADMIN_STATUS_OPTIONS,
  type Player,
  type Role,
  type Rank,
  type Status,
} from "@/lib/players";
import {
  derivePromotionRole,
  isExcludedFromActive,
} from "@/lib/player-status";
import { getMvpCandidates } from "@/lib/mvp-candidates";
import {
  getRoomHealthCheck,
  type HealthSeverity,
  type HealthCheck,
} from "@/lib/room-health-check";
import { canConfirmRoomDelete } from "@/lib/room-delete-confirm";
import {
  getMatchNodeView,
  type MatchNodeView,
} from "@/lib/bracket-node-view";
import { pairMatchesByNext } from "@/lib/bracket-pairs";
import { isLegacyBracket } from "@/lib/legacy-bracket";
import {
  ADMIN_LABEL_DEFAULT,
  ADMIN_LABEL_MAX_LENGTH,
  getAdminLabel,
  setAdminLabel as persistAdminLabel,
} from "@/lib/admin-session";
import { listAuditLogsByRoom, logAdminAction } from "@/lib/audit-log";
import { formatAuditLine, type AuditLogRow } from "@/lib/audit-log-format";
import { MOODS, type Mood } from "@/lib/mood";
import {
  splitTeams,
  formatWhatsApp,
  exportCsv,
  type SplitResult,
} from "@/lib/team-splitter";
import {
  listRooms,
  createRoom,
  updateRoom,
  closeRoom,
  openRoom,
  archiveRoom,
  deleteRoomWithCascade,
  buildRoomFormUrl,
  type Room,
} from "@/lib/rooms";
import { normalizeRoomSlug, validateRoomSlug } from "@/lib/room-slug";
import { extractErrorMessage } from "@/lib/errors";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { type BrandedTeam, findBrandedTeamByName, getBrandedTeam, pickRandomBrandedTeams } from "@/lib/branded-teams";
import { resetTeamsForRoom } from "@/lib/reset-teams";
import { regenerateTeamAssignments } from "@/lib/regenerate-assignments";
import { deriveSplitResultFromPlayers } from "@/lib/derive-split-result";
import { TeamBadge, TeamLogo } from "@/components/ui/team-badge";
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
  resetMatchResult,
  setMatchMvp,
  groupByRound,
  roundLabel,
  formatBracketWhatsApp,
  type BracketRow,
  type BracketMatchRow,
} from "@/lib/brackets";

const PIN = "paklogin21";
const STORAGE_KEY = "pakLoginAdminUnlocked";
const SELECTED_ROOM_STORAGE_KEY = "pakLoginAdminSelectedRoom";
const REFRESH_INTERVAL_MS = 30_000;

const DEFAULT_CLOSED_MESSAGE =
  "Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.";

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
  const [unlocked, setUnlocked] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined" && sessionStorage.getItem(STORAGE_KEY) === "1") {
      setUnlocked(true);
    }
  }, []);
  if (!unlocked) return <PinGate onUnlock={() => setUnlocked(true)} />;
  return <Dashboard />;
}

function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pin === PIN) {
      sessionStorage.setItem(STORAGE_KEY, "1");
      onUnlock();
    } else {
      setError("PIN salah. Coba lagi.");
    }
  }
  return (
    <main className="page-shell calm flex items-center justify-center">
      <form
        onSubmit={submit}
        className="soft-card mx-auto w-full max-w-[420px] p-7"
      >
        <h1
          className="hero-display-md"
          style={{ color: "var(--card-text)" }}
        >
          Admin Dashboard
        </h1>
        <p className="mt-2 text-sm" style={{ color: "var(--card-muted)" }}>
          Masukkan PIN untuk masuk ke admin Pak Login Pak.
        </p>
        <input
          type="password"
          value={pin}
          onChange={(e) => {
            setPin(e.target.value);
            setError("");
          }}
          className="soft-input mt-5"
          placeholder="PIN"
          autoFocus
        />
        {error && (
          <p className="mt-2 text-xs text-destructive">{error}</p>
        )}
        <button type="submit" className="soft-button-primary mt-5">
          Masuk Dashboard
        </button>
      </form>
    </main>
  );
}

type FilterTab = "all" | Status | "Invalid";

function Dashboard() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [validCount, setValidCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [result, setResult] = useState<SplitResult | null>(null);
  // Holds the randomly-selected branded identities for the current
  // result.teams[0..N-1]. Re-rolled on every Split / Reshuffle so the
  // same teams aren't always picked. Cleared on Reset.
  const [brandedSelection, setBrandedSelection] = useState<BrandedTeam[]>([]);
  const [editing, setEditing] = useState<Player | null>(null);
  const [now, setNow] = useState(() => new Date());
  // Lightweight admin session label (NOT auth) — stamps audit-log
  // entries so multi-admin scenarios stay traceable. Default "Admin".
  // Persisted in localStorage via setAdminLabel().
  const [adminLabel, setAdminLabelState] = useState<string>(() =>
    getAdminLabel(),
  );
  const isMountedRef = useRef(true);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) ?? null,
    [rooms, selectedRoomId],
  );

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

  async function reload(showSpinner = false) {
    if (showSpinner) setLoading(true);
    try {
      const rs = await listRooms();
      if (!isMountedRef.current) return;
      setRooms(rs);

      // Auto-select: previously chosen room (if still exists), or newest non-archived.
      let activeId = selectedRoomId;
      if (!activeId || !rs.some((r) => r.id === activeId)) {
        const fallback = rs.find((r) => r.status !== "Archived") ?? rs[0] ?? null;
        activeId = fallback?.id ?? null;
        setSelectedRoomId(activeId);
      }

      if (activeId) {
        const room = rs.find((r) => r.id === activeId);
        if (room) {
          const [pl, c] = await Promise.all([
            fetchPlayersByRoom(room.roomCode),
            countValidPlayersByRoom(room.roomCode),
          ]);
          if (!isMountedRef.current) return;
          setPlayers(pl);
          setValidCount(c);
        }
      } else {
        setPlayers([]);
        setValidCount(0);
      }
      setNow(new Date());
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal ambil data."));
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    isMountedRef.current = true;
    reload(true);
    const t = setInterval(() => reload(false), REFRESH_INTERVAL_MS);
    return () => {
      isMountedRef.current = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-fetch players whenever the selected room changes (after initial load).
  useEffect(() => {
    if (!loading) reload(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRoomId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (filter === "Invalid" && p.is_valid) return false;
      if (filter !== "all" && filter !== "Invalid" && (p.status !== filter || !p.is_valid)) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.nickname.toLowerCase().includes(q)) return false;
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

  async function handleSplit(reshuffle = false) {
    const eligible = players.filter((p) => p.is_valid);
    if (eligible.filter((p) => p.status !== "Cadangan").length < 5) {
      toast.error("Minimal butuh 5 player valid untuk split team.");
      return;
    }
    const split = splitTeams(eligible, reshuffle);
    setResult(split);

    // Pick a fresh random selection of branded identities from the full
    // 10-team pool. This is the fix for the bug where Split / Reshuffle
    // always produced [Ronda Midlane, Cicilan Savage, Bapak Turret, ...]
    // because we used to do BRANDED_TEAMS.slice(0, N).
    const branded = pickRandomBrandedTeams(split.teams.length);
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
      const branded =
        brandedSelection[team.index - 1] ?? getBrandedTeam(team.index);
      const teamPlayers = players.filter(
        (pl) =>
          pl.team_name === branded.name && !isExcludedFromActive(pl.status),
      );
      if (teamPlayers.length < 5) {
        incomplete.push(branded.name);
        // Find which canonical role is missing — the first role from
        // team.slots.role that nobody on the active team is filling.
        const filledRoles = new Set(
          teamPlayers.map((pl) => pl.assigned_role).filter(Boolean),
        );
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
              <h1 className="hero-display-md">
                Admin Split Team
              </h1>
              <p
                className="mt-2 text-sm text-[var(--ink-secondary)] sm:text-base"
              >
                Buat room mabar, share form link, kurasi player, lalu split team.
              </p>
            </div>
            <AdminSessionLabelControl
              value={adminLabel}
              onChange={(next) => {
                persistAdminLabel(next);
                setAdminLabelState(getAdminLabel());
              }}
            />
          </div>
        </header>

        {/* Room section: create / select / share */}
        <RoomSection
          rooms={rooms}
          selectedRoom={selectedRoom}
          loading={loading}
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
        {!selectedRoom ? (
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

            {/* Room Health — pre-mabar sanity check (admin-only,
              * non-blocking). Hidden when room is empty + no bracket. */}
            <RoomHealthPanel room={selectedRoom} players={players} />

            {/* Riwayat Admin — last 20 audit-log entries for this
              * room. Collapsed by default. Stamps actorLabel from the
              * AdminSessionLabelControl above. */}
            <AuditLogPanel roomId={selectedRoom.id} reloadSignal={players} />

            {/* Actions */}
            <section className="mb-6 flex flex-wrap gap-2">
              <button onClick={() => handleSplit(false)} className="btn-primary">Split Team</button>
              <button onClick={() => handleSplit(true)} className="btn-secondary" disabled={!result}>Acak Ulang</button>
              <button onClick={handleReset} className="btn-secondary" disabled={!result}>Reset Teams</button>
              <button onClick={handleCopyWA} className="btn-secondary" disabled={!result}>Copy ke WhatsApp</button>
              <button onClick={handleExportCsv} className="btn-secondary">Export Player List</button>
            </section>

            {/* Team result */}
            <section className="mb-8">
              <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">Hasil Split Team</h2>
              {!result ? (
                <EmptyCard>Belum ada team yang digenerate. Klik Split Team setelah data player siap.</EmptyCard>
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {result.teams.map((team) => {
                      const branded =
                        brandedSelection[team.index - 1] ??
                        getBrandedTeam(team.index);
                      return (
                        <div key={team.index} className="soft-card p-4">
                          <div className="mb-2 flex items-baseline justify-between gap-2">
                            <TeamBadge team={branded} size="md" />
                            <span className="text-xs text-muted-foreground">{team.note}</span>
                          </div>
                          <ul className="space-y-1.5 text-sm">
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
                        </div>
                      );
                    })}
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

            {/* Bracket Match */}
            <BracketSection
              roomCode={selectedRoom.roomCode}
              roomId={selectedRoom.id}
              roomTitle={selectedRoom.title}
              splitResult={result}
              brandedSelection={brandedSelection}
              players={players}
              actorLabel={adminLabel}
            />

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
                  className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-50 disabled:cursor-not-allowed"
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
                  {(["all", "Ready", "Tentative", "Cadangan", "Invalid"] as FilterTab[]).map((tab) => (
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
                  ))}
                </div>
              </div>

              {loading ? (
                <EmptyCard>Memuat data...</EmptyCard>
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

  const liveRooms = rooms.filter((r) => r.status !== "Archived");
  const archivedRooms = rooms.filter((r) => r.status === "Archived");

  async function copy(text: string, successMsg: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(successMsg);
    } catch {
      toast.error("Gagal copy ke clipboard.");
    }
  }

  async function handleStatus(action: "open" | "close" | "archive") {
    if (!selectedRoom) return;
    if (action === "archive" && !confirm(`Archive room "${selectedRoom.title}"? Data tetap tersimpan.`)) {
      return;
    }
    setBusy(true);
    try {
      if (action === "open") await openRoom(selectedRoom.id);
      else if (action === "close") await closeRoom(selectedRoom.id);
      else await archiveRoom(selectedRoom.id);
      toast.success(
        action === "open" ? "Room dibuka." : action === "close" ? "Room ditutup." : "Room di-archive.",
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
                Match {selectedRoom.matchTime} WIB · Form tutup {selectedRoom.registrationDeadline} WIB · Kuota{" "}
                {selectedRoom.maxPlayers}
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
              className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"
            >
              Copy Link Form
            </button>
            <button
              type="button"
              onClick={() =>
                copy(buildAnnouncement(selectedRoom), "Pengumuman WhatsApp dicopy.")
              }
              className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"
            >
              Copy Pengumuman WhatsApp
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleStatus("open")}
              disabled={busy || selectedRoom.status === "Open" || selectedRoom.status === "Archived"}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Open Registration
            </button>
            <button
              type="button"
              onClick={() => handleStatus("close")}
              disabled={busy || selectedRoom.status !== "Open"}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Close Registration
            </button>
            <button
              type="button"
              onClick={() => handleStatus("archive")}
              disabled={busy || selectedRoom.status === "Archived"}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Archive Room
            </button>
            <button
              type="button"
              onClick={() => setDeleteConfirmFor(selectedRoom)}
              disabled={busy}
              className="rounded-md border border-destructive/50 bg-card px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50 disabled:cursor-not-allowed"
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
      if (summary.playersDeleted)
        parts.push(`${summary.playersDeleted} player`);
      if (summary.bracketMatchesDeleted)
        parts.push(`${summary.bracketMatchesDeleted} match`);
      if (summary.bracketsDeleted)
        parts.push(`${summary.bracketsDeleted} bracket`);
      if (summary.auditLogsDeleted)
        parts.push(`${summary.auditLogsDeleted} audit log`);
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
        <h3 className="text-lg font-semibold text-destructive">
          Hapus Room
        </h3>
        <p className="mt-3 text-sm text-muted-foreground">
          Aksi ini akan menghapus room <strong>{room.title}</strong>{" "}
          (<code>{room.roomCode}</code>) <strong>beserta semua player,
          bracket, hasil match, MVP, mood, dan audit log</strong> yang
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

  // Live preview for the slug field.
  const normalizedSlug = normalizeRoomSlug(form.customRoomCode);
  const slugValidation =
    form.customRoomCode.trim() === ""
      ? { ok: true as const }
      : validateRoomSlug(normalizedSlug);
  const slugError = slugValidation.ok ? "" : slugValidation.error;

  const previewBase =
    typeof window !== "undefined"
      ? `${window.location.origin}/room/`
      : "https://teamsplitterplp.vercel.app/room/";

  async function submit() {
    if (
      !form.title.trim() ||
      !form.matchAtLocal.trim() ||
      !form.deadlineAtLocal.trim()
    ) {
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
    const deadlineAtIso = localDatetimeToIso(
      form.deadlineAtLocal,
      form.timezoneLabel,
    );
    if (new Date(deadlineAtIso).getTime() >= new Date(matchAtIso).getTime()) {
      toast.error("Deadline harus sebelum jadwal mabar.");
      return;
    }
    setSaving(true);
    try {
      const { id, roomCode } = await createRoom({
        title: form.title,
        maxPlayers: form.maxPlayers,
        closedMessage: form.closedMessage,
        customRoomCode:
          form.customRoomCode.trim() === "" ? undefined : normalizedSlug,
        matchAt: matchAtIso,
        registrationDeadlineAt: deadlineAtIso,
        timezoneLabel: form.timezoneLabel,
        // Keep legacy text fields populated for backward compat with any
        // older code paths that still read them.
        matchTime: localTimeOnly(form.matchAtLocal),
        registrationDeadline: localTimeOnly(form.deadlineAtLocal),
      });
      toast.success(`Room ${roomCode} dibuat.`);
      onCreated(id);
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
          onChange={(e) =>
            setForm({ ...form, deadlineAtLocal: e.target.value })
          }
        />
      </SettingField>
      <SettingField label="Max Players">
        <input
          type="number"
          min={5}
          className="soft-input"
          value={form.maxPlayers}
          onChange={(e) =>
            setForm({ ...form, maxPlayers: Number(e.target.value) || 0 })
          }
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
        <StatusItem
          label="Zona Waktu"
          value={room.timezoneLabel ?? "WIB"}
        />
      </div>
      {!room.matchAt && (
        <p className="mt-3 text-xs text-muted-foreground">
          Room lama belum memakai jadwal real-time. Update jadwal room agar
          status lebih akurat.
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
  const [tzLabel, setTzLabel] = useState<TzLabel>(
    (room.timezoneLabel as TzLabel) ?? "WIB",
  );
  const [matchAtLocal, setMatchAtLocal] = useState(
    isoToLocalDatetime(room.matchAt),
  );
  const [deadlineAtLocal, setDeadlineAtLocal] = useState(
    isoToLocalDatetime(room.registrationDeadlineAt),
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(room);
    setTzLabel((room.timezoneLabel as TzLabel) ?? "WIB");
    setMatchAtLocal(isoToLocalDatetime(room.matchAt));
    setDeadlineAtLocal(isoToLocalDatetime(room.registrationDeadlineAt));
  }, [room]);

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
        matchAt: matchAtLocal
          ? localDatetimeToIso(matchAtLocal, tzLabel)
          : undefined,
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
          Status efektif: <span className="text-destructive">{roomState.reason.replace("_", " ")}</span>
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
            <SoftSelect
              value={tzLabel}
              onValueChange={(v) => setTzLabel(v as TzLabel)}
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
  incompleteTeams,
}: {
  players: Player[];
  onEdit: (p: Player) => void;
  onToggleValid: (p: Player) => void;
  onDelete: (p: Player) => void;
  onChangeStatus: (p: Player, nextStatus: string) => void;
  onPromote: (p: Player, teamName: string) => void;
  /** Team names with < 5 active players. When non-empty, Cadangan
   *  rows show a "Promote ke <Team>" select. */
  incompleteTeams: string[];
}) {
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
            {players.map((p) => {
              const excluded = isExcludedFromActive(p.status);
              const showPromote =
                p.status === "Cadangan" && incompleteTeams.length > 0;
              return (
                <tr key={p.id} className="border-t border-border">
                  <td className="px-3 py-2.5">{p.name}</td>
                  <td className="px-3 py-2.5">{p.nickname}</td>
                  <td className="px-3 py-2.5">{p.main_role}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {p.secondary_role ?? "—"}
                  </td>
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
                    <span
                      className={
                        p.is_valid ? "text-foreground" : "text-destructive"
                      }
                    >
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
            {players.map((p) => {
              const excluded = isExcludedFromActive(p.status);
              const showPromote =
                p.status === "Cadangan" && incompleteTeams.length > 0;
              return (
                <li key={p.id} className="px-4 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        className="truncate font-semibold"
                        style={{ overflowWrap: "anywhere" }}
                      >
                        {p.name}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {p.nickname}
                      </div>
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
                    {p.secondary_role ? ` / ${p.secondary_role}` : ""} ·{" "}
                    {p.rank}
                    {p.team_name ? (
                      <>
                        {" · "}
                        <span className="text-foreground">
                          {p.team_name}
                        </span>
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
            <input className="soft-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </DialogField>
          <DialogField label="Nickname ML">
            <input className="soft-input" value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} />
          </DialogField>
          <DialogField label="Main Role">
            <SoftSelect
              value={form.main_role}
              onValueChange={(v) => setForm({ ...form, main_role: v as Role })}
            >
              {ROLES.map((r) => (
                <SoftSelectItem key={r} value={r}>{r}</SoftSelectItem>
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
                <SoftSelectItem key={r} value={r}>{r}</SoftSelectItem>
              ))}
            </SoftSelect>
          </DialogField>
          <DialogField label="Rank">
            <SoftSelect
              value={form.rank}
              onValueChange={(v) => setForm({ ...form, rank: v as Rank })}
            >
              {RANKS.map((r) => (
                <SoftSelectItem key={r} value={r}>{r}</SoftSelectItem>
              ))}
            </SoftSelect>
          </DialogField>
          <DialogField label="Status">
            <SoftSelect
              value={form.status}
              onValueChange={(v) => setForm({ ...form, status: v as Status })}
            >
              {STATUSES.map((s) => (
                <SoftSelectItem key={s} value={s}>{s}</SoftSelectItem>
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
          <button onClick={onClose} className="rounded-lg border border-border bg-card px-4 py-2 text-sm">Batal</button>
          <button onClick={save} disabled={saving} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {saving ? "Menyimpan..." : "Simpan"}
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

function AdminSessionLabelControl({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  // Reset the local draft when the parent's value flips (e.g. another
  // tab updated localStorage and the page reloaded the label).
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="shrink-0 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-frame)]"
        title="Ubah label admin yang muncul di Riwayat Admin."
      >
        Admin aktif: <span className="text-[var(--ink)]">{value}</span>
      </button>
    );
  }

  return (
    <form
      className="flex shrink-0 items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onChange(draft);
        setEditing(false);
      }}
    >
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        maxLength={ADMIN_LABEL_MAX_LENGTH}
        className="soft-input h-8 w-32 px-3 py-1 text-xs"
        placeholder="Mis: Reza"
      />
      <button
        type="submit"
        className="rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-frame)]"
      >
        Simpan
      </button>
      <button
        type="button"
        onClick={() => {
          setDraft(value);
          setEditing(false);
        }}
        className="text-xs text-[var(--ink-muted)]"
      >
        Batal
      </button>
    </form>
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
            20 aksi admin terakhir di room ini. Bukan login — hanya
            label dari kolom &ldquo;Admin aktif&rdquo;.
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
            <div className="text-xs text-muted-foreground">
              Belum ada aksi admin di room ini.
            </div>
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
  const [matches, setMatches] = useState<BracketMatchRow[]>([]);

  // Re-fetch when room changes OR player list changes (proxy for any
  // admin action that might have touched the bracket — Split, Reset,
  // result entry, MVP edit). Keeps the panel reactive without a
  // heavy live subscription.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const board = await getBracketBoard(room.roomCode);
        if (cancelled) return;
        setMatches(board?.matches ?? []);
      } catch {
        if (!cancelled) setMatches([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [room.roomCode, players]);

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
      classes:
        "border-destructive/40 bg-destructive/10 text-destructive",
    };
  }
  if (severity === "warning") {
    return {
      label: "Perlu dicek",
      // Amber via inline-safe Tailwind tokens already used elsewhere
      // in the app (status pills). Keeps the visual language calm.
      classes:
        "border-amber-300/60 bg-amber-50 text-amber-700",
    };
  }
  return {
    label: "Sehat",
    classes:
      "border-emerald-300/60 bg-emerald-50 text-emerald-700",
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

// Read-only Bracket Board — visual tournament-style overview that
// complements the editable Editor (per-round form cards). Tabs:
// [Editor] [Bracket Board].
//
// Style-matched to the rest of the admin dashboard:
//   - soft surfaces (`--surface`, `--line`)
//   - muted secondary text
//   - no neon / gradient / poster theming
//   - subtle dashed vertical guides between round columns to imply
//     match progression without resorting to fragile SVG connectors
//
// Layout strategy:
//   - Desktop: each round is a column in a horizontally-scrollable
//     CSS-grid track inside a single bordered surface, so the board
//     reads as ONE artifact (not a stack of edit forms).
//   - Mobile: same grid; columns scroll horizontally with a 18rem
//     floor — each match node stays compact and readable.
//
// Interaction: read-only by design. A single 'Edit di Editor →'
// link per match flips the parent tab back to Editor, where
// BracketMatchCard owns all editing logic.

function BracketBoard({
  grouped,
  totalRounds,
  players,
  onEditMatch,
}: {
  grouped: Map<number, BracketMatchRow[]>;
  totalRounds: number;
  players: Player[];
  /** Called with the matchId so the parent can switch to Editor and
   *  scroll to the corresponding BracketMatchCard. */
  onEditMatch: (matchId: string) => void;
}) {
  const rounds = [...grouped.keys()].sort((a, b) => a - b);
  if (rounds.length === 0) {
    return (
      <EmptyCard>
        Belum ada match. Gunakan Generate Match untuk buat bracket.
      </EmptyCard>
    );
  }
  // Pre-compute feeder map: downstream match ID → { A?: feederMatchNumber,
  // B?: feederMatchNumber }. Used so empty downstream slots render
  // "Pemenang Match X" instead of generic placeholder text. Shared by
  // both mobile and desktop branches so naming is consistent.
  const allMatchesFlatForFeeders = rounds.flatMap(
    (r) => grouped.get(r) ?? [],
  );
  const feederMap = new Map<string, { A?: number; B?: number }>();
  for (const m of allMatchesFlatForFeeders) {
    if (!m.nextMatchId || !m.nextSlot) continue;
    const entry = feederMap.get(m.nextMatchId) ?? {};
    if (m.nextSlot === "A") entry.A = m.matchNumber;
    else if (m.nextSlot === "B") entry.B = m.matchNumber;
    feederMap.set(m.nextMatchId, entry);
  }
  // Legacy / casual-match-list bracket: rooms generated before the
  // full single-elimination tree builder shipped only have round-1
  // rows with no nextMatchId wiring. We render them honestly (no
  // misleading "Final" label) and tell admin how to upgrade.
  const legacy = isLegacyBracket(allMatchesFlatForFeeders);
  return (
    // Bracket Board container — distinct from the Editor's per-round
    // soft-card stack: a single bordered surface with a horizontal
    // scroll viewport so multiple round columns line up side-by-side
    // and never compete with the editor's form-card visual language.
    <div className="rounded-2xl border border-[color:var(--line)] bg-[var(--surface)] p-3 sm:p-4">
      {legacy && (
        <div className="mb-3 rounded-lg border border-amber-300/60 bg-amber-50 p-3 text-xs text-amber-900">
          <div className="font-semibold uppercase tracking-wider">
            Bracket lama (Match Board)
          </div>
          <div className="mt-1 leading-snug">
            Bracket ini cuma satu round (tanpa progression antar round).
            Klik <strong>Reset Bracket</strong> lalu{" "}
            <strong>Generate Match</strong> untuk dapet tampilan
            tournament board (Play-In · QF · SF · Final) dengan
            connector + slot pemenang.
          </div>
        </div>
      )}
      <div className="md:hidden flex flex-col gap-5">
        {rounds.map((round, roundIndex) => (
          <div key={round} className="flex flex-col gap-2">
            <BracketRoundHeader
              label={legacy ? "Match Board" : roundLabel(round, totalRounds)}
              count={(grouped.get(round) ?? []).length}
              showChevron={roundIndex > 0}
            />
            <div className="flex flex-col gap-2">
              {(grouped.get(round) ?? []).map((m) => {
                const feeders = feederMap.get(m._id);
                return (
                  <BracketBoardNode
                    key={m._id}
                    view={getMatchNodeView(m, players)}
                    onEdit={() => onEditMatch(m._id)}
                    feederA={feeders?.A}
                    feederB={feeders?.B}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div
        className="hidden md:flex -mx-1 overflow-x-auto items-stretch"
        style={{ gap: "0" }}
      >
        {(() => {
          const allMatchesFlat = rounds.flatMap((r) => grouped.get(r) ?? []);
          const columns = pairMatchesByNext(allMatchesFlat);
          return columns.map((column, columnIndex) => {
            const isLast = columnIndex === columns.length - 1;
            return (
              <div
                key={column.round}
                className="flex flex-col px-1 shrink-0"
                // Each round column has a fixed minimum width and
                // grows to fill remaining space. Right-padding holds
                // the gap area where horizontal stubs + vertical
                // joins are drawn for connector geometry.
                style={{
                  flex: "1 0 16rem",
                  minWidth: "16rem",
                  paddingRight: isLast ? "0" : "2.5rem",
                }}
              >
                <BracketRoundHeader
                  label={
                    legacy
                      ? "Match Board"
                      : roundLabel(column.round, totalRounds)
                  }
                  count={
                    (grouped.get(column.round) ?? []).length
                  }
                  showChevron={columnIndex > 0}
                />
                {/* Pair list. Use justify-around so pair midpoints
                 *  align with the next round's match nodes — that's
                 *  the geometry that makes the connectors land
                 *  cleanly on the receiving match. */}
                <div className="flex flex-col flex-1 justify-around gap-6 mt-2">
                  {column.pairs.map((pair, pairIndex) => (
                    <BracketBoardPair
                      key={pair.map((p) => p._id).join("|") + pairIndex}
                      pair={pair}
                      players={players}
                      onEditMatch={onEditMatch}
                      isFinalColumn={column.isFinal}
                      feederMap={feederMap}
                    />
                  ))}
                </div>
              </div>
            );
          });
        })()}
      </div>
    </div>
  );
}

// Single-pair wrapper. When the pair has 2 matches we draw:
//   - a vertical join line on the right edge of the wrapper that
//     spans from the top match's vertical midpoint to the bottom
//     match's vertical midpoint;
//   - a horizontal stub from each match going right into the
//     vertical join line;
//   - a horizontal stub coming OUT of the join's center going further
//     right toward the next round's match node.
//
// When the pair has 1 match (singleton — final round, or partial
// data), only the outgoing horizontal stub is drawn (no vertical
// join, no need for a feeder line geometry).
//
// CSS strategy: justify-content: space-around within the pair places
// the two matches at 25% and 75% of the pair height — those are the
// anchor points the vertical join + horizontal stubs target.
function BracketBoardPair({
  pair,
  players,
  onEditMatch,
  isFinalColumn,
  feederMap,
}: {
  pair: BracketMatchRow[];
  players: Player[];
  onEditMatch: (matchId: string) => void;
  isFinalColumn: boolean;
  feederMap: Map<string, { A?: number; B?: number }>;
}) {
  const isPair = pair.length === 2;
  return (
    <div
      className="relative flex flex-col flex-1 justify-around gap-3"
      // The connector area sits in the parent column's paddingRight,
      // not inside the pair's own width. Draw lines via absolute
      // children that escape the pair box on the right.
    >
      {pair.map((m) => {
        const feeders = feederMap.get(m._id);
        return (
          <div key={m._id} className="relative">
            <BracketBoardNode
              view={getMatchNodeView(m, players)}
              onEdit={() => onEditMatch(m._id)}
              feederA={feeders?.A}
              feederB={feeders?.B}
            />
            {/* Horizontal stub from this match's right midline into the
             *  column's gap area. Hidden for final-column matches. */}
            {!isFinalColumn && (
              <span
                aria-hidden
                className="absolute top-1/2 border-t border-[color:var(--line-strong)] pointer-events-none"
                style={{ right: "-1.25rem", width: "1.25rem" }}
              />
            )}
          </div>
        );
      })}
      {/* Vertical join line on the pair's right edge — only when
       *  there are 2 matches in the pair (real pairing). Spans from
       *  25% (top match midline) to 75% (bottom match midline). */}
      {isPair && !isFinalColumn && (
        <span
          aria-hidden
          className="absolute border-r border-[color:var(--line-strong)] pointer-events-none"
          style={{
            right: "-1.25rem",
            top: "25%",
            height: "50%",
          }}
        />
      )}
      {/* Outgoing horizontal stub from the pair's vertical midpoint
       *  into the next column's left edge. Drawn for paired columns
       *  AND for singleton non-final pairs (so the lone match's line
       *  still points to the next round). */}
      {!isFinalColumn && (
        <span
          aria-hidden
          className="absolute top-1/2 border-t border-[color:var(--line-strong)] pointer-events-none"
          style={{ right: "-2.5rem", width: "1.25rem" }}
        />
      )}
    </div>
  );
}

function BracketRoundHeader({
  label,
  count,
  showChevron,
}: {
  label: string;
  count: number;
  showChevron: boolean;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-[color:var(--line)] pb-1.5">
      {showChevron && (
        <span className="text-[var(--ink-muted)]" aria-hidden>
          ›
        </span>
      )}
      <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--ink)]">
        {label}
      </span>
      <span className="ml-auto text-[10px] text-[var(--ink-muted)]">
        {count} match
      </span>
    </div>
  );
}

function BracketBoardNode({
  view,
  onEdit,
  feederA,
  feederB,
}: {
  view: MatchNodeView;
  onEdit: () => void;
  /** Match number of the upstream feeder for slot A — used to show
   *  "Winner Match X" when teamAName isn't decided yet. */
  feederA?: number;
  feederB?: number;
}) {
  const isFinished = view.kind === "finished";
  const isBye = view.kind === "bye";
  // Pull canonical branded codes/logos from the team-name strings on
  // the match. findBrandedTeamByName is total — it returns a generic
  // record for unknown names, so this is safe for empty slots too.
  const brandedA = view.teamAName ? findBrandedTeamByName(view.teamAName) : null;
  const brandedB = view.teamBName ? findBrandedTeamByName(view.teamBName) : null;
  const brandedBye = view.byeTeamName
    ? findBrandedTeamByName(view.byeTeamName)
    : null;

  const [scoreA, scoreB] =
    isFinished && view.scoreLabel
      ? view.scoreLabel.split(" – ")
      : [null, null];

  return (
    <div className="rounded-lg border border-[color:var(--line)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      {/* Header strip: match label + status + edit. Compact 24px row. */}
      <div className="flex items-center gap-2 border-b border-[color:var(--line)] px-2.5 py-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
          Match {view.matchNumber}
        </span>
        <span className="ml-auto">
          {isBye ? (
            <BracketStatusBadge tone="muted" label="Bye" />
          ) : isFinished ? (
            <BracketStatusBadge tone="success" label="Selesai" />
          ) : (
            <BracketStatusBadge tone="default" label="Upcoming" />
          )}
        </span>
        {!isBye && (
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit Match ${view.matchNumber} di Editor`}
            title="Buka Editor untuk edit hasil / pilih MVP"
            className="inline-flex h-6 items-center gap-1 rounded-md border border-[color:var(--line)] bg-[var(--surface)] px-2 text-[10px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
          >
            <svg
              aria-hidden
              viewBox="0 0 16 16"
              className="h-3 w-3"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M11.5 2.5a1.414 1.414 0 0 1 2 2L6 12l-3 1 1-3 7.5-7.5Z" />
            </svg>
            Edit
          </button>
        )}
      </div>
      {/* Body */}
      {isBye ? (
        <div className="flex items-center gap-2 px-2.5 py-2">
          {brandedBye && <TeamLogo team={brandedBye} size="sm" />}
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-bold text-[var(--ink)]">
              {brandedBye?.code ?? "—"}
            </div>
            <div className="truncate text-[11px] text-[var(--ink-muted)]">
              {view.byeTeamName || "Team"}
            </div>
          </div>
          <span className="ml-auto text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
            advance
          </span>
        </div>
      ) : (
        <div className="divide-y divide-[color:var(--line)]">
          <BracketTeamRow
            code={brandedA?.code ?? null}
            name={view.teamAName}
            logo={brandedA}
            score={scoreA}
            isWinner={view.winnerSide === "A"}
            feederMatchNumber={feederA}
          />
          <BracketTeamRow
            code={brandedB?.code ?? null}
            name={view.teamBName}
            logo={brandedB}
            score={scoreB}
            isWinner={view.winnerSide === "B"}
            feederMatchNumber={feederB}
          />
        </div>
      )}
      {view.mvpNickname && (
        <div className="border-t border-[color:var(--line)] px-2.5 py-1 text-[11px] text-[var(--ink-muted)]">
          <span aria-hidden className="text-amber-500">★</span> MVP:{" "}
          <span className="font-semibold text-[var(--ink-secondary)]">
            {view.mvpNickname}
          </span>
        </div>
      )}
    </div>
  );
}

function BracketStatusBadge({
  tone,
  label,
}: {
  tone: "default" | "success" | "muted";
  label: string;
}) {
  const cls =
    tone === "success"
      ? "bg-emerald-50 text-emerald-700"
      : tone === "muted"
        ? "bg-[var(--surface-frame)] text-[var(--ink-muted)]"
        : "bg-[var(--surface-frame)] text-[var(--ink-secondary)]";
  return (
    <span
      className={
        "inline-flex items-center rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider " +
        cls
      }
    >
      {label}
    </span>
  );
}

function BracketTeamRow({
  code,
  name,
  logo,
  score,
  isWinner,
  feederMatchNumber,
}: {
  code: string | null;
  name: string;
  logo: BrandedTeam | null;
  score: string | null;
  isWinner: boolean;
  /** When the slot is empty, render "Pemenang Match {feederMatchNumber}"
   *  to make the bracket structure obvious before results land. */
  feederMatchNumber?: number;
}) {
  const empty = !name;
  return (
    <div
      className={
        "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-2 " +
        (isWinner ? "bg-emerald-50/60" : "")
      }
    >
      {/* Logo / placeholder dot */}
      {logo ? (
        <TeamLogo team={logo} size="sm" />
      ) : (
        <span
          aria-hidden
          className="block h-7 w-7 rounded-full border border-dashed border-[color:var(--line-strong)]"
        />
      )}
      {/* Code (primary) + name (secondary) */}
      <div className="min-w-0 leading-tight">
        <div
          className={
            "truncate text-sm " +
            (empty
              ? "italic text-[var(--ink-muted)]"
              : isWinner
                ? "font-bold text-emerald-900"
                : "font-bold text-[var(--ink)]")
          }
        >
          {empty
            ? feederMatchNumber !== undefined
              ? `Pemenang Match ${feederMatchNumber}`
              : "Menunggu pemenang"
            : (code ?? name)}
        </div>
        {!empty && code && code !== name && (
          <div className="truncate text-[11px] text-[var(--ink-muted)]">
            {name}
          </div>
        )}
      </div>
      {/* Score */}
      <span
        className={
          "shrink-0 tabular-nums " +
          (score === null
            ? "text-[var(--ink-muted)]"
            : isWinner
              ? "text-base font-bold text-emerald-900"
              : "text-base font-semibold text-[var(--ink-secondary)]")
        }
      >
        {score ?? "—"}
      </span>
    </div>
  );
}

function BracketSection({
  roomCode,
  roomId,
  roomTitle,
  splitResult,
  brandedSelection,
  players,
  actorLabel,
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
}) {
  const [bracket, setBracket] = useState<BracketRow | null>(null);
  const [matches, setMatches] = useState<BracketMatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function reload() {
    setLoading(true);
    try {
      const board = await getBracketBoard(roomCode);
      setBracket(board.bracket);
      setMatches(board.matches);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal ambil bracket."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode]);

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

  async function handleGenerate() {
    if (teamNames.length < 2) {
      toast.error("Split team dulu (minimal 2 team) sebelum generate bracket.");
      return;
    }
    if (
      bracket &&
      !confirm("Bracket lama akan dihapus. Lanjut buat bracket baru?")
    ) {
      return;
    }
    setBusy(true);
    try {
      await createBracketFromGeneratedTeams({
        roomCode,
        title: `Bracket ${roomTitle}`,
        teamNames,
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
  // Editor (state value: "list") = full edit cards per round (default;
  // preserves existing edit muscle-memory). Bracket Board (state
  // value: "bracket") = read-only column-per-round overview.
  // Persisted in component state only — view choice doesn't need to
  // survive reloads.
  const [bracketView, setBracketView] = useState<"list" | "bracket">("list");

  return (
    <section className="mb-8">
      <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">Bracket Match</h2>

      <div className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleGenerate}
          disabled={busy || teamNames.length < 2}
          className="btn-primary"
          title={
            teamNames.length < 2
              ? "Split team dulu (minimal 2 team)"
              : "Buat bracket dari hasil split team"
          }
        >
          {bracket ? "Buat Ulang Bracket" : "Generate Match"}
        </button>
        <button
          type="button"
          onClick={handleCopy}
          disabled={busy || !bracket}
          className="btn-secondary"
        >
          Copy Jadwal Match
        </button>
        <button
          type="button"
          onClick={handleReset}
          disabled={busy || !bracket}
          className="btn-secondary"
        >
          Reset Bracket
        </button>
      </div>

      {/* View toggle. Two-button pill — NOT a native <select>.
       *  Tabs: [Editor] (form cards, default; preserves admin's
       *  existing edit muscle-memory) and [Bracket Board]
       *  (read-only visual overview).
       */}
      {bracket && matches.length > 0 && (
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
      ) : (
        <div className="space-y-4">
          {bracket.status === "Finished" && bracket.championTeamName && (
            <div className="soft-card bg-secondary/40 p-4">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">
                Juara
              </div>
              <div className="mt-1 text-lg font-semibold">
                {bracket.championTeamName}
              </div>
            </div>
          )}
          {bracketView === "list" ? (
            [...grouped.keys()]
              .sort((a, b) => a - b)
              .map((round) => (
                <div key={round} className="soft-card p-4">
                  <h3 className="mb-3 text-base font-semibold">
                    {roundLabel(round, totalRounds)}
                  </h3>
                  <div className="grid gap-3 md:grid-cols-2">
                    {(grouped.get(round) ?? []).map((m) => (
                      <BracketMatchCard
                        key={m._id}
                        match={m}
                        players={players}
                        onChanged={reload}
                        roomId={roomId}
                        actorLabel={actorLabel}
                      />
                    ))}
                  </div>
                </div>
              ))
          ) : (
            <BracketBoard
              grouped={grouped}
              totalRounds={totalRounds}
              players={players}
              onEditMatch={(matchId) => {
                setBracketView("list");
                // Two rAF: first for the view-flip render, second so
                // BracketMatchCard exists in the DOM before we scroll.
                requestAnimationFrame(() => {
                  requestAnimationFrame(() => {
                    const el = document.getElementById(
                      "editor-match-" + matchId,
                    );
                    if (el) {
                      el.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      });
                    }
                  });
                });
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}

function BracketMatchCard({
  match,
  players,
  onChanged,
  roomId,
  actorLabel,
}: {
  match: BracketMatchRow;
  players: Player[];
  onChanged: () => void;
  roomId: string;
  actorLabel: string;
}) {
  const [scoreA, setScoreA] = useState(match.teamAScore?.toString() ?? "");
  const [scoreB, setScoreB] = useState(match.teamBScore?.toString() ?? "");
  const [winner, setWinner] = useState(match.winnerTeamName ?? "");
  const [mvp, setMvp] = useState(match.mvpPlayerId ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setScoreA(match.teamAScore?.toString() ?? "");
    setScoreB(match.teamBScore?.toString() ?? "");
    setWinner(match.winnerTeamName ?? "");
    setMvp(match.mvpPlayerId ?? "");
  }, [
    match._id,
    match.teamAScore,
    match.teamBScore,
    match.winnerTeamName,
    match.mvpPlayerId,
  ]);

  // MVP candidates filtered to teamA + teamB members, excluding
  // Cadangan / Batal / No-show / Mark-Invalid players. Pure helper
  // (`getMvpCandidates`) covered by 8 specs.
  const mvpCandidates = useMemo(
    () => getMvpCandidates(match, players),
    [match, players],
  );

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
            <SoftSelectItem value={match.teamAName}>
              {match.teamAName}
            </SoftSelectItem>
          )}
          {match.teamBName && (
            <SoftSelectItem value={match.teamBName}>
              {match.teamBName}
            </SoftSelectItem>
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
        <label className="text-xs text-muted-foreground">
          MVP (opsional)
        </label>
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
              const mvpPlayer = next
                ? players.find((p) => p.id === next)
                : null;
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
