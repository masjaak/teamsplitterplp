import { useState } from "react";
import { toast } from "sonner";
import { Crown } from "lucide-react";
import { ROLES, RANKS, type Role, type Rank, submitTeamToRoom } from "@/lib/players";
import { countValidPlayersByRoom } from "@/lib/players";
import { getRoomByCode, type Room } from "@/lib/rooms";
import { getRoomEffectiveStatus } from "@/lib/roomTime";
import { extractErrorMessage } from "@/lib/errors";
import { writeSubmissionLock, type SubmissionLock } from "@/lib/submissionLock";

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

// Team Registration V2 — exactly 4 players (1 captain + 3), no reserves.
const TEAM_SIZE = 4;

interface TeamRegisterFormProps {
  roomCode: string;
  room: Room;
  onRegistered: (lock: SubmissionLock) => void;
}

export function TeamRegisterForm({ roomCode, room, onRegistered }: TeamRegisterFormProps) {
  const [teamName, setTeamName] = useState("");
  const [members, setMembers] = useState<MemberRow[]>(() =>
    Array.from({ length: TEAM_SIZE }, emptyMember),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setMember = (i: number, patch: Partial<MemberRow>) =>
    setMembers((rows) => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const valid = (m: MemberRow) => m.name.trim() && m.nickname.trim() && m.mainRole && m.rank;

  function validateLocal(): string | null {
    if (teamName.trim().length < 3) return "Nama tim minimal 3 karakter.";
    for (const m of members) if (!valid(m)) return "Lengkapi data semua 4 pemain.";
    const nicks = members.map((m) => m.nickname.trim().toLowerCase());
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
      const toInput = (m: MemberRow, isCaptain: boolean) => ({
        name: m.name.trim(),
        nickname: m.nickname.trim(),
        mainRole: m.mainRole as Role,
        secondaryRole: (m.secondaryRole || null) as Role | null,
        rank: m.rank as Rank,
        isCaptain,
      });
      await submitTeamToRoom({
        roomCode,
        teamName: teamName.trim(),
        mains: members.map((m, i) => toInput(m, i === 0)),
        reserves: [],
      });
      const captain = members[0];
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

      <div className="space-y-3">
        <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
          Pemain Tim (4) — 1 Kapten + 3 Pemain
        </p>
        {members.map((m, i) => (
          <MemberFields
            key={i}
            row={m}
            captain={i === 0}
            onChange={(patch) => setMember(i, patch)}
          />
        ))}
      </div>

      <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-xs text-[var(--ink-secondary)]">
        Kapten: {members[0]?.name.trim() || "—"} · 4 pemain · Slot room {room.maxPlayers}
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
}: {
  row: MemberRow;
  onChange: (patch: Partial<MemberRow>) => void;
  captain?: boolean;
}) {
  return (
    <div className="rounded-[14px] border border-[var(--line)] p-3">
      <div className="mb-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)]">
          {captain && <Crown className="h-3.5 w-3.5 text-amber-500" />}
          {captain ? "Kapten" : "Pemain"}
        </span>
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
