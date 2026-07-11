import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Trophy, Shuffle, ListOrdered, Play, RotateCcw, Plus, Sparkles } from "lucide-react";
import type { Player } from "@/lib/players";
import {
  createBracketFromGeneratedTeams,
  createTournamentStructure,
  assignTeamToSlot,
  autoAssignTeams,
  startTournament,
  resetBracket,
  type BracketRow,
  type BracketMatchRow,
} from "@/lib/brackets";
import {
  getTournamentFormat,
  tournamentFormatLabel,
  type TournamentFormat,
} from "@/lib/tournament-format";
import { groupRegisteredTeams } from "@/lib/team-registration";
import { extractErrorMessage } from "@/lib/errors";
import { readManualPool, writeManualPool, clearManualPool } from "@/lib/manual-pool-store";
import { validateTeamName, TEAM_NAME_MAX_LENGTH } from "@/lib/team-name-validation";
import { getDummyTeamNames } from "@/lib/dummy-team-names";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";

// Common tournament sizes. Single Elimination accepts ANY value here
// (BYE seats auto-resolve at Start Tournament). Double Elimination
// requires a power of 2 — the validator under the format radio
// surfaces a "butuh pow2" warning if the selected count isn't 4 / 8
// / 16 / 32 / 64. Math reference (5v5 mabar):
//   5 × 16 = 80 player  ·  5 × 18 = 90 player  ·  5 × 20 = 100
//   5 × 24 = 120         ·  5 × 32 = 160        ·  5 × 64 = 320
const COUNTS = [4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 56, 64];

const isR1 = (m: BracketMatchRow) =>
  m.bracketSection ? m.bracketSection === "winner" && m.round === 1 : m.round === 1;

interface TournamentBuilderPanelProps {
  roomCode: string;
  roomTitle: string;
  bracket: BracketRow | null;
  matches: BracketMatchRow[];
  players: Player[];
  /** Team names from a recent Split (branded) — an optional team pool source. */
  brandedTeamNames: string[];
  onChanged: () => void;
}

export function TournamentBuilderPanel({
  roomCode,
  roomTitle,
  bracket,
  matches,
  players,
  brandedTeamNames,
  onChanged,
}: TournamentBuilderPanelProps) {
  const draftBuilder = !!bracket && bracket.status === "Draft";
  // Active/finished brackets are handled by the existing editor/board.
  if (bracket && !draftBuilder) return null;

  return draftBuilder ? (
    <AssignmentPanel
      roomCode={roomCode}
      bracket={bracket!}
      matches={matches}
      players={players}
      brandedTeamNames={brandedTeamNames}
      onChanged={onChanged}
    />
  ) : (
    <CreatePanel
      roomCode={roomCode}
      roomTitle={roomTitle}
      players={players}
      brandedTeamNames={brandedTeamNames}
      onChanged={onChanged}
    />
  );
}

function CreatePanel({
  roomCode,
  roomTitle,
  players,
  brandedTeamNames,
  onChanged,
}: {
  roomCode: string;
  roomTitle: string;
  players: Player[];
  brandedTeamNames: string[];
  onChanged: () => void;
}) {
  const [count, setCount] = useState(8);
  const [format, setFormat] = useState<TournamentFormat>("double_elimination");
  const [busy, setBusy] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualPool, setManualPool] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    return readManualPool(`${roomCode}-create`, window.localStorage);
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    writeManualPool(`${roomCode}-create`, manualPool, window.localStorage);
  }, [roomCode, manualPool]);

  const registeredNames = useMemo(
    () => groupRegisteredTeams(players).map((t) => t.teamName),
    [players],
  );
  const pool = useMemo(() => {
    const set = new Set<string>();
    [...registeredNames, ...brandedTeamNames, ...manualPool].forEach((n) => {
      const t = n.trim();
      if (t) set.add(t);
    });
    return [...set];
  }, [registeredNames, brandedTeamNames, manualPool]);

  const isDoubleInvalid =
    format === "double_elimination" && !(count >= 4 && (count & (count - 1)) === 0);

  const create = async () => {
    if (isDoubleInvalid) {
      toast.error("Double Elimination butuh 4, 8, 16, 32, atau 64 team.");
      return;
    }
    setBusy(true);
    try {
      if (format === "round_robin") {
        if (pool.length < 2) {
          toast.error("Round Robin butuh minimal 2 team di pool.");
          return;
        }
        await createBracketFromGeneratedTeams({
          roomCode,
          title: `Bracket ${roomTitle}`,
          teamNames: pool,
          tournamentFormat: "round_robin",
          bracketMode: "round_robin",
          creationMode: "manual",
        });
        if (typeof window !== "undefined") {
          clearManualPool(`${roomCode}-create`, window.localStorage);
        }
        setManualPool([]);
        toast.success("Jadwal Round Robin dibuat.");
      } else {
        await createTournamentStructure({
          roomCode,
          title: `Bracket ${roomTitle}`,
          teamCount: count,
          tournamentFormat: format,
          bracketMode: format,
          creationMode: "manual",
        });
        toast.success(`Struktur ${tournamentFormatLabel(format)} dibuat. Assign team ke slot.`);
      }
      onChanged();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal buat struktur."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-3 space-y-3 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="flex items-center gap-2 text-[var(--ink-muted)]">
        <Trophy className="h-4 w-4" />
        <span className="text-xs font-semibold tracking-wider uppercase">Build Tournament</span>
      </div>
      <p className="text-xs text-[var(--ink-secondary)]">
        Buat struktur bracket sebelum team siap. Slot kosong (TBD) bisa diisi belakangan.
      </p>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div>
          <label className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Format Turnamen
          </label>
          <SoftSelect
            value={format}
            onValueChange={(v) => setFormat(v as TournamentFormat)}
            size="sm"
          >
            <SoftSelectItem value="double_elimination">Double Elimination</SoftSelectItem>
            <SoftSelectItem value="single_elimination">Single Elimination</SoftSelectItem>
            <SoftSelectItem value="round_robin">Round Robin</SoftSelectItem>
          </SoftSelect>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Jumlah Team
          </label>
          <SoftSelect
            value={String(count)}
            onValueChange={(v) => setCount(Number(v))}
            size="sm"
          >
            {COUNTS.map((n) => (
              <SoftSelectItem key={n} value={String(n)}>
                {n}
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
          Preview
        </span>
        <span className="text-xs text-[var(--ink-muted)]">
          {format === "round_robin"
            ? `${pool.length} team dari pool · ${Math.max(0, (pool.length * (pool.length - 1)) / 2)} match`
            : `→ ${format === "single_elimination" ? nextPowerOfTwoLabel(count) : count} slot · ${tournamentFormatLabel(format)}`}
        </span>
      </div>

      {isDoubleInvalid && (
        <p className="rounded-[10px] border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Double Elimination butuh jumlah team 4, 8, 16, 32, atau 64.
        </p>
      )}

      {format === "round_robin" && (
        <div className="space-y-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-3">
          <div className="text-xs text-[var(--ink-muted)]">
            Pool: {pool.length} team. Semua team akan bertemu sekali. Tidak ada bracket
            eliminasi.
          </div>
          <div className="flex items-center gap-2">
            <input
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              maxLength={TEAM_NAME_MAX_LENGTH}
              placeholder="Tambah nama team ke pool"
              className="soft-select h-8 flex-1 rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface-frame)] px-2 text-xs text-[var(--ink)]"
            />
            <button
              type="button"
              onClick={() => {
                const result = validateTeamName(manualName);
                if (!result.ok) {
                  toast.error(result.message);
                  return;
                }
                const cleaned = result.cleaned;
                if (pool.some((p) => p.toLowerCase() === cleaned.toLowerCase())) {
                  toast.error("Team sudah ada di pool.");
                  return;
                }
                setManualPool((p) => [...p, cleaned]);
                setManualName("");
              }}
              className="soft-button-secondary gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" /> Tambah
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={create}
        disabled={busy || isDoubleInvalid}
        className="inline-flex w-full items-center justify-center rounded-[10px] border border-[var(--ink)] bg-[var(--ink)] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:border-[var(--ink-secondary)] hover:bg-[var(--ink-secondary)] active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-frame)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
      >
        {busy
          ? "Membuat..."
          : format === "round_robin"
            ? "Generate Round Robin"
            : "Buat Struktur Bracket"}
      </button>
    </div>
  );
}

function nextPowerOfTwoLabel(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

function AssignmentPanel({
  roomCode,
  bracket,
  matches,
  players,
  brandedTeamNames,
  onChanged,
}: {
  roomCode: string;
  bracket: BracketRow;
  matches: BracketMatchRow[];
  players: Player[];
  brandedTeamNames: string[];
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [manualName, setManualName] = useState("");
  // Seed from localStorage so admin doesn't lose typed names on refresh.
  // Per-room key — see `manual-pool-store.ts`. SSR-safe: lazy initial
  // state only touches `window` on the client.
  const [manualPool, setManualPool] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    return readManualPool(roomCode, window.localStorage);
  });

  // Persist whenever the pool changes. The store internally clears the
  // key when the list is empty so we don't accumulate dead entries.
  useEffect(() => {
    if (typeof window === "undefined") return;
    writeManualPool(roomCode, manualPool, window.localStorage);
  }, [roomCode, manualPool]);

  const r1 = useMemo(
    () => matches.filter(isR1).sort((a, b) => a.matchNumber - b.matchNumber),
    [matches],
  );

  const registeredNames = useMemo(
    () => groupRegisteredTeams(players).map((t) => t.teamName),
    [players],
  );

  const pool = useMemo(() => {
    const set = new Set<string>();
    [...registeredNames, ...brandedTeamNames, ...manualPool].forEach((n) => {
      const t = n.trim();
      if (t) set.add(t);
    });
    return [...set];
  }, [registeredNames, brandedTeamNames, manualPool]);

  const assigned = useMemo(() => {
    const set = new Set<string>();
    for (const m of r1) {
      if (m.teamAName) set.add(m.teamAName);
      if (m.teamBName) set.add(m.teamBName);
    }
    return set;
  }, [r1]);

  const available = pool.filter((n) => !assigned.has(n));

  const nonByeSeats = r1.reduce((n, m) => n + (m.slotABye ? 0 : 1) + (m.slotBBye ? 0 : 1), 0);
  const filledSeats = r1.reduce(
    (n, m) => n + (!m.slotABye && m.teamAName ? 1 : 0) + (!m.slotBBye && m.teamBName ? 1 : 0),
    0,
  );
  // Start allowed with ≥2 teams; any unfilled slot becomes a BYE.
  const canStart = filledSeats >= 2;

  const setSeat = async (matchId: string, slot: "A" | "B", teamName: string | null) => {
    setBusy(true);
    try {
      await assignTeamToSlot({ matchId, slot, teamName });
      onChanged();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal assign."));
    } finally {
      setBusy(false);
    }
  };

  const auto = async (mode: "random" | "seeded") => {
    if (pool.length < 2) {
      toast.error("Pool team kosong. Tambah team dulu.");
      return;
    }
    setBusy(true);
    try {
      const { assigned: n } = await autoAssignTeams({ roomCode, teamNames: pool, mode });
      toast.success(`${n} team di-assign (${mode}).`);
      onChanged();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal auto-assign."));
    } finally {
      setBusy(false);
    }
  };

  // Admin-only preview helper: instantly fill the bracket with a
  // deterministic dummy roster so the layout (especially the upcoming
  // 16-team S2 board) can be eyeballed before any real teams have
  // registered. Uses the same `autoAssignTeams` mutation as Auto
  // Seeded — just with a synthetic name list. Idempotent: re-clicking
  // re-fills with the same names.
  const fillDummy = async () => {
    const targetCount = bracket.teamCount ?? r1.length * 2;
    const names = getDummyTeamNames(targetCount);
    if (names.length < 2) {
      toast.error("Bracket terlalu kecil untuk dummy fill.");
      return;
    }
    setBusy(true);
    try {
      const { assigned: n } = await autoAssignTeams({
        roomCode,
        teamNames: names,
        mode: "seeded",
      });
      toast.success(`${n} dummy team di-assign untuk preview layout.`);
      onChanged();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal isi dummy."));
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    setBusy(true);
    try {
      await startTournament(roomCode);
      // Tournament is live — manual pool no longer needed. Drop it so
      // a future bracket starts clean and localStorage doesn't grow.
      if (typeof window !== "undefined") {
        clearManualPool(roomCode, window.localStorage);
      }
      setManualPool([]);
      toast.success("Tournament dimulai. BYE otomatis advance.");
      onChanged();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal start."));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!confirm("Hapus struktur bracket ini?")) return;
    setBusy(true);
    try {
      await resetBracket(roomCode);
      // Same idea: a fresh bracket draft should start with no leftover
      // typed names from the previous attempt.
      if (typeof window !== "undefined") {
        clearManualPool(roomCode, window.localStorage);
      }
      setManualPool([]);
      toast.success("Bracket dihapus.");
      onChanged();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal reset."));
    } finally {
      setBusy(false);
    }
  };

  const SeatSelect = ({ match, slot }: { match: BracketMatchRow; slot: "A" | "B" }) => {
    const bye = slot === "A" ? match.slotABye : match.slotBBye;
    const current = slot === "A" ? match.teamAName : match.teamBName;
    if (bye) {
      return (
        <span className="inline-flex h-8 flex-1 items-center justify-center rounded-[8px] bg-black/[0.05] text-xs font-medium text-[var(--ink-muted)]">
          BYE
        </span>
      );
    }
    return (
      <SoftSelect
        value={current ?? undefined}
        disabled={busy}
        onValueChange={(v) => setSeat(match._id, slot, v === "__tbd__" ? null : v)}
        placeholder="— TBD —"
        size="sm"
        className="h-8 flex-1"
      >
        <SoftSelectItem value="__tbd__">— TBD —</SoftSelectItem>
        {current && <SoftSelectItem value={current}>{current}</SoftSelectItem>}
        {available.map((n) => (
          <SoftSelectItem key={n} value={n}>
            {n}
          </SoftSelectItem>
        ))}
      </SoftSelect>
    );
  };

  return (
    <div className="mb-3 space-y-4 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[var(--ink-muted)]">
          <Trophy className="h-4 w-4" />
          <span className="text-xs font-semibold tracking-wider uppercase">
            Assign Teams — {tournamentFormatLabel(getTournamentFormat(bracket))} ·{" "}
            {bracket.teamCount} team / {bracket.slotCount} slot
          </span>
        </div>
        <button onClick={reset} disabled={busy} className="soft-button-secondary gap-1.5">
          <RotateCcw className="h-3.5 w-3.5" /> Hapus Struktur
        </button>
      </div>

      {/* Pool + auto-assign */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs text-[var(--ink-muted)]">
          Pool: {pool.length} team ({available.length} tersedia)
        </span>
        <button
          onClick={() => auto("seeded")}
          disabled={busy}
          className="soft-button-secondary gap-1.5"
        >
          <ListOrdered className="h-3.5 w-3.5" /> Auto Seeded
        </button>
        <button
          onClick={() => auto("random")}
          disabled={busy}
          className="soft-button-secondary gap-1.5"
        >
          <Shuffle className="h-3.5 w-3.5" /> Auto Random
        </button>
        <button
          onClick={fillDummy}
          disabled={busy}
          className="soft-button-secondary gap-1.5"
          title="Isi semua slot dengan dummy team (preview layout untuk turney 16 team dst)"
        >
          <Sparkles className="h-3.5 w-3.5" /> Isi Dummy Team
        </button>
      </div>
      <div className="flex items-center gap-2">
        <input
          value={manualName}
          onChange={(e) => setManualName(e.target.value)}
          maxLength={TEAM_NAME_MAX_LENGTH}
          placeholder="Tambah nama team ke pool"
          className="soft-select h-8 flex-1 rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)]"
        />
        <button
          onClick={() => {
            // Centralised validator — same rule set the server enforces.
            // We compare against the existing pool case-insensitively
            // since the persistence layer dedupes that way too.
            const result = validateTeamName(manualName);
            if (!result.ok) {
              toast.error(result.message);
              return;
            }
            const cleaned = result.cleaned;
            const lower = cleaned.toLowerCase();
            if (pool.some((p) => p.toLowerCase() === lower)) {
              toast.error("Team sudah ada di pool.");
              return;
            }
            setManualPool((p) => [...p, cleaned]);
            setManualName("");
          }}
          className="soft-button-secondary gap-1.5"
        >
          <Plus className="h-3.5 w-3.5" /> Tambah
        </button>
      </div>

      {/* Slot grid */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {r1.map((m) => (
          <div
            key={m._id}
            className="flex items-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-2"
          >
            <span className="w-6 shrink-0 text-center text-[10px] font-semibold text-[var(--ink-muted)]">
              {m.matchNumber}
            </span>
            <SeatSelect match={m} slot="A" />
            <span className="text-[10px] text-[var(--ink-muted)]">vs</span>
            <SeatSelect match={m} slot="B" />
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <span className="text-xs text-[var(--ink-muted)]">
          {filledSeats}/{nonByeSeats} slot terisi · slot kosong jadi BYE otomatis
        </span>
        <button
          type="button"
          onClick={start}
          disabled={busy || !canStart}
          className="soft-button-primary !w-auto gap-1.5 px-5 py-3 text-sm active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-frame)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play className="h-4 w-4" /> Start Tournament
        </button>
      </div>
    </div>
  );
}
