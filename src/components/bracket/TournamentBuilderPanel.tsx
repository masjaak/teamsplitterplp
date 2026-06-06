import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Trophy, Shuffle, ListOrdered, Play, RotateCcw, Plus } from "lucide-react";
import type { Player } from "@/lib/players";
import {
  createTournamentStructure,
  assignTeamToSlot,
  autoAssignTeams,
  startTournament,
  resetBracket,
  type BracketRow,
  type BracketMatchRow,
} from "@/lib/brackets";
import { groupRegisteredTeams } from "@/lib/team-registration";
import { extractErrorMessage } from "@/lib/errors";

const COUNTS = [4, 8, 10, 12, 16, 24, 32, 64];

function nextPow2(n: number) {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}
const isPow2 = (n: number) => n >= 1 && (n & (n - 1)) === 0;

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
    <CreatePanel roomCode={roomCode} roomTitle={roomTitle} onChanged={onChanged} />
  );
}

function CreatePanel({
  roomCode,
  roomTitle,
  onChanged,
}: {
  roomCode: string;
  roomTitle: string;
  onChanged: () => void;
}) {
  const [count, setCount] = useState(8);
  const [format, setFormat] = useState<"single_elimination" | "double_elimination">(
    "single_elimination",
  );
  const [busy, setBusy] = useState(false);
  const B = nextPow2(count);
  const byes = format === "single_elimination" ? B - count : 0;
  const deOk = isPow2(count);

  const create = async () => {
    if (format === "double_elimination" && !deOk) {
      toast.error("Double elimination butuh 4 / 8 / 16 / 32 / 64 team.");
      return;
    }
    setBusy(true);
    try {
      await createTournamentStructure({
        roomCode,
        title: `Bracket ${roomTitle}`,
        teamCount: count,
        bracketMode: format,
        creationMode: "manual",
      });
      toast.success("Struktur tournament dibuat. Assign team ke slot.");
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

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
          Jumlah Team
        </span>
        <select
          value={count}
          onChange={(e) => setCount(Number(e.target.value))}
          className="rounded-[10px] border border-[var(--line-strong)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--ink)]"
        >
          {COUNTS.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <span className="text-xs text-[var(--ink-muted)]">
          → {B} slot{byes > 0 ? ` · ${byes} BYE` : ""}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
          Format
        </span>
        <label className="inline-flex items-center gap-1.5">
          <input
            type="radio"
            checked={format === "single_elimination"}
            onChange={() => setFormat("single_elimination")}
            className="accent-[var(--action)]"
          />
          Single Elimination
        </label>
        <label className="inline-flex items-center gap-1.5">
          <input
            type="radio"
            checked={format === "double_elimination"}
            onChange={() => setFormat("double_elimination")}
            className="accent-[var(--action)]"
          />
          Double Elimination
          {!deOk && <span className="text-xs text-[var(--ink-muted)]">(butuh pow2)</span>}
        </label>
      </div>

      <button onClick={create} disabled={busy} className="btn-primary">
        {busy ? "Membuat..." : "Buat Struktur Bracket"}
      </button>
    </div>
  );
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
  const [manualPool, setManualPool] = useState<string[]>([]);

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
  const allFilled = filledSeats === nonByeSeats && nonByeSeats > 0;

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

  const start = async () => {
    setBusy(true);
    try {
      await startTournament(roomCode);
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
      <select
        value={current ?? ""}
        disabled={busy}
        onChange={(e) => setSeat(match._id, slot, e.target.value || null)}
        className="h-8 flex-1 rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)]"
      >
        <option value="">— TBD —</option>
        {current && <option value={current}>{current}</option>}
        {available.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    );
  };

  return (
    <div className="mb-3 space-y-4 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[var(--ink-muted)]">
          <Trophy className="h-4 w-4" />
          <span className="text-xs font-semibold tracking-wider uppercase">
            Assign Teams — {bracket.teamCount} team / {bracket.slotCount} slot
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
        <button onClick={() => auto("seeded")} disabled={busy} className="soft-button-secondary gap-1.5">
          <ListOrdered className="h-3.5 w-3.5" /> Auto Seeded
        </button>
        <button onClick={() => auto("random")} disabled={busy} className="soft-button-secondary gap-1.5">
          <Shuffle className="h-3.5 w-3.5" /> Auto Random
        </button>
      </div>
      <div className="flex items-center gap-2">
        <input
          value={manualName}
          onChange={(e) => setManualName(e.target.value)}
          placeholder="Tambah nama team ke pool"
          className="h-8 flex-1 rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)]"
        />
        <button
          onClick={() => {
            const t = manualName.trim();
            if (t && !pool.includes(t)) setManualPool((p) => [...p, t]);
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
          {filledSeats}/{nonByeSeats} slot terisi
        </span>
        <button onClick={start} disabled={busy || !allFilled} className="btn-primary gap-1.5">
          <Play className="h-4 w-4" /> Start Tournament
        </button>
      </div>
    </div>
  );
}
