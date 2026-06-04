import { useState } from "react";
import { toast } from "sonner";
import { Plus, X, Crown } from "lucide-react";
import { ROLES, RANKS, type Role, type Rank, submitTeamToRoom } from "@/lib/players";
import { countValidPlayersByRoom } from "@/lib/players";
import { getRoomByCode, type Room } from "@/lib/rooms";
import { getRoomEffectiveStatus } from "@/lib/roomTime";
import { extractErrorMessage } from "@/lib/errors";
import {
  writeSubmissionLock,
  type SubmissionLock,
} from "@/lib/submissionLock";

interface MemberRow {
  name: string;
  nickname: string;
  mainRole: Role | "";
  secondaryRole: Role | "";
  rank: Rank | "";
}

const emptyMember = (): MemberRow => ({
  name: "",
  nickname: "",
  mainRole: "",
  secondaryRole: "",
  rank: "",
});

const MIN_MAINS = 5;
const MAX_MAINS = 7;
const MAX_RESERVES = 3;

interface TeamRegisterFormProps {
  roomCode: string;
  room: Room;
  onRegistered: (lock: SubmissionLock) => void;
}

export function TeamRegisterForm({ roomCode, room, onRegistered }: TeamRegisterFormProps) {
  const [teamName, setTeamName] = useState("");
  const [mains, setMains] = useState<MemberRow[]>(() =>
    Array.from({ length: MIN_MAINS }, emptyMember),
  );
  const [reserves, setReserves] = useState<MemberRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setMain = (i: number, patch: Partial<MemberRow>) =>
    setMains((rows) => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const setReserve = (i: number, patch: Partial<MemberRow>) =>
    setReserves((rows) => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const valid = (m: MemberRow) => m.name.trim() && m.nickname.trim() && m.mainRole && m.rank;

  function validateLocal(): string | null {
    if (teamName.trim().length < 3) return "Nama tim minimal 3 karakter.";
    if (mains.length < MIN_MAINS) return "Pemain inti minimal 5 orang.";
    for (const m of mains) if (!valid(m)) return "Lengkapi data semua pemain inti.";
    for (const m of reserves) if (!valid(m)) return "Lengkapi data semua cadangan.";
    const nicks = [...mains, ...reserves].map((m) => m.nickname.trim().toLowerCase());
    if (new Set(nicks).size !== nicks.length) return "Ada nickname ganda di dalam tim.";
    return null;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const localErr = validateLocal();
    if (localErr) {
      setError(localErr);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      // Closed-room re-check (parity with solo flow).
      const fresh = await getRoomByCode(roomCode);
      if (!fresh) {
        toast.error("Room mabar tidak ditemukan.");
        return;
      }
      const cnt = await countValidPlayersByRoom(roomCode);
      const st = getRoomEffectiveStatus(fresh, cnt, new Date());
      if (st.effectiveStatus === "Closed") {
        toast.error(st.message);
        return;
      }
      const toInput = (m: MemberRow) => ({
        name: m.name.trim(),
        nickname: m.nickname.trim(),
        mainRole: m.mainRole as Role,
        secondaryRole: (m.secondaryRole || null) as Role | null,
        rank: m.rank as Rank,
      });
      await submitTeamToRoom({
        roomCode,
        teamName: teamName.trim(),
        mains: mains.map((m, i) => ({ ...toInput(m), isCaptain: i === 0 })),
        reserves: reserves.map(toInput),
      });
      const captain = mains[0];
      const lock: SubmissionLock = {
        roomId: fresh.id,
        roomCode: fresh.roomCode,
        roomCreatedAt: fresh.createdAt,
        name: captain.name.trim(),
        nickname: captain.nickname.trim(),
        submittedAt: Date.now(),
      };
      if (typeof window !== "undefined") {
        writeSubmissionLock(roomCode, fresh.id, lock, window.localStorage);
      }
      toast.success(`Tim "${teamName.trim()}" terdaftar.`);
      onRegistered(lock);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal daftar tim."));
    } finally {
      setSubmitting(false);
    }
  }

  const total = mains.length + reserves.length;

  return (
    <form onSubmit={onSubmit} className="soft-card space-y-5 p-6 sm:p-7">
      <div>
        <label className="mb-1 block text-sm font-medium text-[var(--ink)]">Nama Tim</label>
        <input
          className="soft-input"
          value={teamName}
          onChange={(e) => setTeamName(e.target.value)}
          placeholder="cth. RRQ KW"
          autoComplete="off"
        />
      </div>

      {/* Mains */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Pemain Inti ({mains.length}/{MAX_MAINS})
          </p>
          <button
            type="button"
            disabled={mains.length >= MAX_MAINS}
            onClick={() => setMains((r) => [...r, emptyMember()])}
            className="soft-button-secondary gap-1.5 disabled:opacity-40"
          >
            <Plus className="h-4 w-4" /> Tambah inti
          </button>
        </div>
        {mains.map((m, i) => (
          <MemberFields
            key={i}
            row={m}
            onChange={(patch) => setMain(i, patch)}
            captain={i === 0}
            removable={i !== 0 && mains.length > MIN_MAINS}
            onRemove={() => setMains((r) => r.filter((_, idx) => idx !== i))}
          />
        ))}
      </div>

      {/* Reserves */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Cadangan ({reserves.length}/{MAX_RESERVES})
          </p>
          <button
            type="button"
            disabled={reserves.length >= MAX_RESERVES}
            onClick={() => setReserves((r) => [...r, emptyMember()])}
            className="soft-button-secondary gap-1.5 disabled:opacity-40"
          >
            <Plus className="h-4 w-4" /> Tambah cadangan
          </button>
        </div>
        {reserves.map((m, i) => (
          <MemberFields
            key={i}
            row={m}
            onChange={(patch) => setReserve(i, patch)}
            removable
            onRemove={() => setReserves((r) => r.filter((_, idx) => idx !== i))}
          />
        ))}
        {reserves.length === 0 && (
          <p className="text-xs text-[var(--ink-muted)]">
            Cadangan opsional — otomatis berstatus Cadangan.
          </p>
        )}
      </div>

      <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-xs text-[var(--ink-secondary)]">
        Kapten: {mains[0]?.name.trim() || "—"} · {mains.length} inti · {reserves.length} cadangan ·{" "}
        {total} pemain · Slot room {room.maxPlayers}
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}

      <button type="submit" className="soft-button-primary" disabled={submitting}>
        {submitting ? "Mendaftarkan..." : "Daftarkan Tim"}
      </button>
    </form>
  );
}

function MemberFields({
  row,
  onChange,
  captain,
  removable,
  onRemove,
}: {
  row: MemberRow;
  onChange: (patch: Partial<MemberRow>) => void;
  captain?: boolean;
  removable?: boolean;
  onRemove?: () => void;
}) {
  return (
    <div className="rounded-[14px] border border-[var(--line)] p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)]">
          {captain && <Crown className="h-3.5 w-3.5 text-amber-500" />}
          {captain ? "Kapten" : "Pemain"}
        </span>
        {removable && onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="rounded-md p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
            aria-label="Hapus"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          className="soft-input"
          placeholder="Nama"
          value={row.name}
          onChange={(e) => onChange({ name: e.target.value })}
          autoComplete="off"
        />
        <input
          className="soft-input"
          placeholder="Nickname ML"
          value={row.nickname}
          onChange={(e) => onChange({ nickname: e.target.value })}
          autoComplete="off"
        />
        <select
          className="soft-input"
          value={row.mainRole}
          onChange={(e) => onChange({ mainRole: e.target.value as Role })}
        >
          <option value="">Role utama</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          className="soft-input"
          value={row.secondaryRole}
          onChange={(e) => onChange({ secondaryRole: e.target.value as Role })}
        >
          <option value="">Role kedua (opsional)</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          className="soft-input sm:col-span-2"
          value={row.rank}
          onChange={(e) => onChange({ rank: e.target.value as Rank })}
        >
          <option value="">Rank</option>
          {RANKS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
