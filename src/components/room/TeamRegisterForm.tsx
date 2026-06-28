import { useState } from "react";
import { toast } from "sonner";
import { Crown, Check } from "lucide-react";
import { ROLES, RANKS, type Role, type Rank, submitTeamToRoom } from "@/lib/players";
import { BRANDED_TEAMS } from "@/lib/branded-teams";
import { TeamLogo } from "@/components/ui/team-badge";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { countValidPlayersByRoom } from "@/lib/players";
import { getRoomByCode, type Room } from "@/lib/rooms";
import { getRoomEffectiveStatus } from "@/lib/roomTime";
import { extractErrorMessage } from "@/lib/errors";
import { writeSubmissionLock, type SubmissionLock } from "@/lib/submissionLock";
import { getTeamRegistrationQuota, TEAM_REGISTRATION_MAX } from "@/lib/team-registration-quota";

interface MemberRow {
  name: string;
  nickname: string;
  mainRole: Role | "";
  secondaryRole: Role | "";
  rank: Rank | "";
  rankStars: string;
}

/** A solo registrant offered as an autocomplete option in the team form. */
type ComboCandidate = {
  name: string;
  nickname: string;
  mainRole: string;
  secondaryRole?: string;
  rank: string;
  rankStars?: number;
};

const emptyMember = (): MemberRow => ({
  name: "",
  nickname: "",
  mainRole: "",
  secondaryRole: "",
  rank: "",
  rankStars: "",
});
const MYTHIC_RANKS = new Set(["Mythic", "Mythical Honor", "Mythical Glory", "Mythical Immortal"]);

// Team Registration V2 — exactly 5 players (1 captain + 4), no reserves.
const TEAM_SIZE = 5;

interface TeamRegisterFormProps {
  roomCode: string;
  room: Room;
  onRegistered: (lock: SubmissionLock) => void;
  /** Branded identity names already claimed in this room (for lock-out). */
  claimedTeamNames?: string[];
  /** How many squads have already registered. Used by the quota state
   *  machine to show "X/4" indicator and lock the form when full. */
  currentTeamCount?: number;
  /** Branded team CODES disabled in the global catalog (hidden from picker). */
  disabledCodes?: string[];
  /** Players already registered solo — offered as autocomplete in the form. */
  soloCandidates?: ComboCandidate[];
}

export function TeamRegisterForm({
  roomCode,
  room,
  onRegistered,
  claimedTeamNames = [],
  currentTeamCount = 0,
  disabledCodes = [],
  soloCandidates = [],
}: TeamRegisterFormProps) {
  const quota = getTeamRegistrationQuota(currentTeamCount);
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
    if (quota.full) {
      return `Pendaftaran tim sudah penuh (${quota.used}/${quota.max}). Tunggu room berikutnya.`;
    }
    if (!teamName.trim()) return "Pilih identitas tim dulu.";
    for (const m of members) if (!valid(m)) return "Lengkapi data semua 5 pemain.";
    for (const m of members) {
      if (!MYTHIC_RANKS.has(m.rank)) continue;
      const stars = m.rankStars === "" ? 0 : Number(m.rankStars);
      if (!Number.isInteger(stars) || stars < 0 || stars > 9999) {
        return "Jumlah Bintang wajib angka 0-9999 untuk rank Mythic ke atas.";
      }
    }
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
        rankStars: MYTHIC_RANKS.has(m.rank)
          ? m.rankStars === ""
            ? 0
            : Number(m.rankStars)
          : undefined,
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
      <div
        className={
          "flex items-center justify-between gap-2 rounded-[12px] border px-3 py-2 text-xs " +
          (quota.full
            ? "border-amber-300/60 bg-amber-50 text-amber-900"
            : "border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink-secondary)]")
        }
      >
        <span className="font-semibold tracking-wide uppercase text-[10px]">Tim Terdaftar</span>
        <span className="font-semibold">
          {quota.used}/{quota.max}
          {quota.full
            ? " — penuh"
            : quota.remaining === 1
              ? " — sisa 1 slot"
              : ` — sisa ${quota.remaining} slot`}
        </span>
      </div>

      {quota.full && (
        <div className="rounded-[12px] border border-amber-300/60 bg-amber-50 p-3 text-xs text-amber-900">
          Pendaftaran tim sudah penuh ({TEAM_REGISTRATION_MAX} tim). Tunggu admin buka room
          berikutnya.
        </div>
      )}

      <TeamIdentityPicker
        selected={teamName}
        onSelect={setTeamName}
        claimed={claimedTeamNames}
        disabledCodes={disabledCodes}
      />

      <div className="space-y-3">
        <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
          Pemain Tim (5) — 1 Kapten + 4 Pemain
        </p>
        {members.map((m, i) => (
          <MemberFields
            key={i}
            row={m}
            captain={i === 0}
            candidates={soloCandidates}
            onChange={(patch) => setMember(i, patch)}
          />
        ))}
      </div>

      <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-xs text-[var(--ink-secondary)]">
        Kapten: {members[0]?.name.trim() || "—"} · 5 pemain · Slot room {room.maxPlayers}
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}

      <button type="submit" className="soft-button-primary" disabled={submitting || quota.full}>
        {quota.full ? "Pendaftaran Tim Penuh" : submitting ? "Mendaftarkan..." : "Daftarkan Tim"}
      </button>
    </form>
  );
}

function TeamIdentityPicker({
  selected,
  onSelect,
  claimed,
  disabledCodes,
}: {
  selected: string;
  onSelect: (name: string) => void;
  claimed: string[];
  disabledCodes: string[];
}) {
  const claimedSet = new Set(claimed.map((c) => c.trim().toLowerCase()).filter(Boolean));
  const disabledSet = new Set(disabledCodes.map((c) => c.trim().toUpperCase()));
  const catalog = BRANDED_TEAMS.filter((t) => !disabledSet.has(t.code.toUpperCase()));
  const selectedTeam = BRANDED_TEAMS.find((t) => t.name === selected) ?? null;
  const availableCount = catalog.filter((t) => !claimedSet.has(t.name.toLowerCase())).length;
  const allTaken = availableCount === 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="block text-sm font-medium text-[var(--ink)]">Pilih Identitas Tim</label>
        <span className="text-[11px] text-[var(--ink-muted)]">
          {availableCount} dari {catalog.length} tersedia
        </span>
      </div>

      {selectedTeam && (
        <div
          className="flex items-center gap-3 rounded-[14px] border-2 bg-[var(--surface-frame)] p-3"
          style={{ borderColor: selectedTeam.accent }}
        >
          <TeamLogo team={selectedTeam} size="lg" />
          <div className="min-w-0">
            <div className="truncate text-base font-bold text-[var(--ink)]">
              {selectedTeam.name}
            </div>
            <div className="text-xs text-[var(--ink-muted)]">
              Kode {selectedTeam.code} · identitas dipilih
            </div>
          </div>
          <span
            className="ml-auto inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-semibold tracking-wider text-white uppercase"
            style={{ backgroundColor: selectedTeam.accent }}
          >
            Dipilih
          </span>
        </div>
      )}

      {allTaken && !selectedTeam && (
        <p className="rounded-lg border border-amber-300/60 bg-amber-50 p-2.5 text-xs text-amber-900">
          Semua identitas tim sudah diklaim di room ini.
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {catalog.map((t) => {
          const taken = claimedSet.has(t.name.toLowerCase());
          const isSelected = t.name === selected;
          return (
            <button
              key={t.slug}
              type="button"
              disabled={taken}
              onClick={() => onSelect(isSelected ? "" : t.name)}
              aria-pressed={isSelected}
              title={taken ? `${t.name} sudah diklaim` : t.name}
              className={
                "relative flex min-h-[104px] flex-col items-center justify-center gap-1.5 rounded-[14px] p-2.5 text-center transition " +
                (taken
                  ? "cursor-not-allowed border border-[var(--line)] bg-[var(--surface-frame)] opacity-45"
                  : isSelected
                    ? "border-2 bg-[var(--surface)] shadow-sm"
                    : "border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--line-strong)] hover:shadow-sm")
              }
              style={isSelected && !taken ? { borderColor: t.accent } : undefined}
            >
              <TeamLogo team={t} size="md" />
              <span className="text-[11px] leading-tight font-semibold text-[var(--ink)]">
                {t.name}
              </span>
              <span
                className="rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white"
                style={{ backgroundColor: taken ? "#9ca3af" : t.accent }}
              >
                {t.code}
              </span>
              {taken && (
                <span className="absolute inset-x-1 top-1 rounded bg-[var(--ink)]/80 px-1 py-0.5 text-[8px] font-bold tracking-wider text-white uppercase">
                  Terpakai
                </span>
              )}
              {isSelected && !taken && (
                <span
                  className="absolute top-1 right-1 inline-flex h-4 w-4 items-center justify-center rounded-full text-white"
                  style={{ backgroundColor: t.accent }}
                >
                  <Check className="h-2.5 w-2.5" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MemberFields({
  row,
  onChange,
  captain,
  candidates,
}: {
  row: MemberRow;
  onChange: (patch: Partial<MemberRow>) => void;
  captain?: boolean;
  candidates: ComboCandidate[];
}) {
  return (
    <div className="rounded-[14px] border border-[var(--line)] p-3">
      <div className="mb-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)]">
          {captain && <Crown className="h-3.5 w-3.5 text-amber-500" />}
          {captain ? "Kapten" : "Pemain"}
        </span>
      </div>
      <div className="mb-2">
        <label className="mb-1 block text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
          Pilih pemain (yang sudah daftar solo)
        </label>
        <SoftSelect
          value={candidates.some((c) => c.nickname === row.nickname) ? row.nickname : undefined}
          onValueChange={(v) => {
            const c = candidates.find((x) => x.nickname === v);
            if (c)
              onChange({
                name: c.name,
                nickname: c.nickname,
                mainRole: c.mainRole as Role,
                secondaryRole: (c.secondaryRole || "") as Role | "",
                rank: c.rank as Rank,
                rankStars: c.rankStars !== undefined ? String(c.rankStars) : "",
              });
          }}
          disabled={candidates.length === 0}
          placeholder={
            candidates.length > 0 ? "⚡ Pilih dari pendaftar solo…" : "Belum ada pendaftar solo"
          }
          className="w-full"
        >
          {candidates.map((c) => (
            <SoftSelectItem key={c.nickname} value={c.nickname}>
              {c.name} — {c.nickname} · {c.mainRole}
            </SoftSelectItem>
          ))}
        </SoftSelect>
        <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
          {candidates.length > 0
            ? "Belum daftar solo? Isi data manual di bawah."
            : "Isi data pemain manual di bawah."}
        </p>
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
        <SoftSelect
          value={row.mainRole || undefined}
          onValueChange={(v) => onChange({ mainRole: v as Role })}
          placeholder="Role utama"
          className="w-full"
        >
          {ROLES.map((r) => (
            <SoftSelectItem key={r} value={r}>
              {r}
            </SoftSelectItem>
          ))}
        </SoftSelect>
        <SoftSelect
          value={row.secondaryRole || undefined}
          onValueChange={(v) => onChange({ secondaryRole: v === "__none__" ? "" : (v as Role) })}
          placeholder="Role kedua (opsional)"
          className="w-full"
        >
          <SoftSelectItem value="__none__">— Tidak ada —</SoftSelectItem>
          {ROLES.map((r) => (
            <SoftSelectItem key={r} value={r}>
              {r}
            </SoftSelectItem>
          ))}
        </SoftSelect>
        <SoftSelect
          value={row.rank || undefined}
          onValueChange={(v) =>
            onChange({ rank: v as Rank, rankStars: MYTHIC_RANKS.has(v) ? row.rankStars : "" })
          }
          placeholder="Rank"
          className="w-full sm:col-span-2"
        >
          {RANKS.map((r) => (
            <SoftSelectItem key={r} value={r}>
              {r}
            </SoftSelectItem>
          ))}
        </SoftSelect>
        {MYTHIC_RANKS.has(row.rank) ? (
          <div className="sm:col-span-2">
            <input
              className="soft-input"
              type="number"
              min={0}
              max={9999}
              step={1}
              placeholder="Contoh: 125"
              value={row.rankStars}
              onChange={(e) => onChange({ rankStars: e.target.value })}
              required
            />
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Dipakai untuk sortir pemain dengan rank Mythic ke atas.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
