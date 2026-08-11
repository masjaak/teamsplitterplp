import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, Crown, Users, Shield } from "lucide-react";
import { toast } from "sonner";
import type { Player } from "@/lib/players";
import { removeTeamFromRoom, renameRegisteredTeam, RANKS, rankWeight } from "@/lib/players";
import { TeamLogo } from "@/components/ui/team-badge";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { BRANDED_TEAMS, type BrandedTeam } from "@/lib/branded-teams";
import { extractErrorMessage } from "@/lib/errors";
import {
  groupRegisteredTeams,
  roomComposition,
  type RegisteredTeam,
} from "@/lib/team-registration";

interface RegisteredTeamsPanelProps {
  roomCode: string;
  players: Player[];
  actorLabel?: string;
  catalog?: readonly BrandedTeam[];
}

export function RegisteredTeamsPanel({
  roomCode,
  players,
  actorLabel,
  catalog = BRANDED_TEAMS,
}: RegisteredTeamsPanelProps) {
  const teams = useMemo(() => groupRegisteredTeams(players), [players]);
  const comp = useMemo(() => roomComposition(players), [players]);
  const [open, setOpen] = useState<RegisteredTeam | null>(null);
  const [busy, setBusy] = useState(false);
  const [renameTo, setRenameTo] = useState("");
  const claimedNames = useMemo(
    () => new Set(teams.map((t) => t.teamName.toLowerCase())),
    [teams],
  );
  const availableForRename = catalog.filter(
    (b) => !claimedNames.has(b.name.toLowerCase()),
  );

  const stats = [
    { label: "Registered Teams", value: comp.registeredTeams, icon: Shield },
    { label: "Solo Players", value: comp.soloPlayers, icon: Users },
    { label: "Reserve Players", value: comp.reservePlayers, icon: Crown },
  ];

  const dissolve = async (teamName: string) => {
    if (!confirm(`Bubarkan tim "${teamName}"? Semua pemainnya akan dihapus dari room.`)) return;
    setBusy(true);
    try {
      const { removed } = await removeTeamFromRoom(roomCode, teamName, actorLabel);
      toast.success(`Tim "${teamName}" dibubarkan (${removed} pemain).`);
      setOpen(null);
    } catch {
      toast.error("Gagal membubarkan tim.");
    } finally {
      setBusy(false);
    }
  };

  const changeIdentity = async (fromName: string) => {
    if (!renameTo) return;
    setBusy(true);
    try {
      const { updated } = await renameRegisteredTeam(roomCode, fromName, renameTo, actorLabel);
      toast.success(`Identitas diganti ke "${renameTo}" (${updated} pemain).`);
      setOpen(null);
      setRenameTo("");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal ganti identitas."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mb-6 space-y-6">
      {/* Room composition */}
      <div className="grid grid-cols-3 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="soft-card !p-4">
            <div className="flex items-center gap-2 text-[var(--ink-muted)]">
              <s.icon className="h-4 w-4" />
              <span className="text-[11px] font-semibold tracking-wider uppercase">{s.label}</span>
            </div>
            <p className="mt-2 text-2xl font-semibold text-[var(--ink)]">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Registered teams */}
      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-[var(--ink)]">
          Registered Teams ({teams.length})
        </h3>
        {teams.length > 0 && <TeamRegistrationSummary teams={teams} />}
        {teams.length === 0 ? (
          <div className="soft-card-empty text-sm">Belum ada tim terdaftar di room ini.</div>
        ) : (
          <div
            className={
              "grid gap-4 " + (teams.length === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")
            }
          >
            {teams.map((t) => (
              <button
                key={t.teamName}
                onClick={() => setOpen(t)}
                className="soft-card flex flex-col gap-3 text-left transition-colors hover:bg-[var(--surface-frame)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <TeamLogo team={t.teamName} size="md" />
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold tracking-tight text-[var(--ink)] uppercase">
                        {t.teamName}
                      </p>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-[var(--ink-muted)]">
                        <Crown className="h-3 w-3 text-amber-500" />
                        Captain: {t.captain?.name ?? "—"}
                      </p>
                    </div>
                  </div>
                  <span
                    className={
                      "shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase " +
                      (t.status === "FULL"
                        ? "bg-emerald-500/15 text-emerald-700"
                        : "bg-amber-500/15 text-amber-700")
                    }
                  >
                    {t.status === "FULL" ? "Full Team" : "Partial Team"}
                  </span>
                </div>

                <div className="text-sm">
                  <span className="font-semibold text-[var(--ink)]">{t.mains.length} Players</span>
                  <span className="text-[var(--ink-muted)]"> · {t.averageRankLabel} Average</span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {t.mains.map((m, i) => (
                    <span
                      key={m.id ?? i}
                      className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)]"
                    >
                      {m.main_role}
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Details drawer */}
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(null)}
              className="fixed inset-0 z-[1000] bg-black/20"
            />
            <motion.aside
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="fixed top-0 right-0 z-[1001] flex h-full w-[90vw] max-w-md flex-col border-l border-[var(--line)] bg-[var(--surface)] shadow-2xl"
            >
              <div className="flex items-start justify-between border-b border-[var(--line)] p-6">
                <div>
                  <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                    Tim Terdaftar
                  </p>
                  <div className="mt-1 flex items-center gap-2.5">
                    <TeamLogo team={open.teamName} size="lg" />
                    <h2 className="text-2xl font-semibold text-[var(--ink)]">{open.teamName}</h2>
                  </div>
                  <p className="mt-1 inline-flex items-center gap-1 text-sm text-[var(--ink-secondary)]">
                    <Crown className="h-3.5 w-3.5 text-amber-500" /> {open.captain?.name ?? "—"} ·{" "}
                    {open.status} · Avg {open.averageRankLabel}
                  </p>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    Didaftarkan{" "}
                    {new Date(open.registeredAt).toLocaleString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: "Asia/Jakarta",
                    })}{" "}
                    WIB
                  </p>
                </div>
                <button
                  onClick={() => setOpen(null)}
                  className="rounded-[10px] p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
                  aria-label="Tutup"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6">
                <RosterList title={`Pemain Inti (${open.mains.length})`} players={open.mains} />
                {open.reserves.length > 0 && (
                  <div className="mt-5">
                    <RosterList title={`Cadangan (${open.reserves.length})`} players={open.reserves} />
                  </div>
                )}
              </div>

              <div className="space-y-2 border-t border-[var(--line)] p-4">
                <label className="block text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                  Ganti Identitas Tim
                </label>
                <div className="flex gap-2">
                  <SoftSelect
                    value={renameTo || undefined}
                    onValueChange={setRenameTo}
                    placeholder="Pilih identitas baru…"
                    className="flex-1"
                  >
                    {availableForRename.map((b) => (
                      <SoftSelectItem key={b.slug} value={b.name}>
                        {b.code} · {b.name}
                      </SoftSelectItem>
                    ))}
                  </SoftSelect>
                  <button
                    onClick={() => changeIdentity(open.teamName)}
                    disabled={busy || !renameTo}
                    className="soft-button-secondary shrink-0"
                  >
                    Ganti
                  </button>
                </div>
                <button
                  onClick={() => dissolve(open.teamName)}
                  disabled={busy}
                  className="soft-button-secondary w-full justify-center text-destructive"
                >
                  Bubarkan Tim
                </button>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </section>
  );
}

function RosterList({ title, players }: { title: string; players: Player[] }) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {title}
      </p>
      <ul className="space-y-1">
        {players.map((p) => (
          <li
            key={p.id}
            className="flex items-center justify-between rounded-[10px] px-3 py-2 text-sm odd:bg-black/[0.02]"
          >
            <span className="inline-flex items-center gap-1.5 text-[var(--ink)]">
              {p.is_captain && <Crown className="h-3.5 w-3.5 text-amber-500" />}
              {p.name} <span className="text-[var(--ink-muted)]">/ {p.nickname}</span>
            </span>
            <span className="text-xs text-[var(--ink-muted)]">
              {p.main_role} · {p.rank}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TeamRegistrationSummary({ teams }: { teams: RegisteredTeam[] }) {
  const everyone = teams.flatMap((t) => [...t.mains, ...t.reserves]);
  const totalPlayers = everyone.length;
  const avgIdx =
    totalPlayers === 0
      ? 0
      : Math.round(everyone.reduce((s, p) => s + rankWeight(p.rank), 0) / totalPlayers);
  const avgRank = totalPlayers === 0 ? "—" : RANKS[Math.max(0, Math.min(RANKS.length - 1, avgIdx))];

  const roleCounts = new Map<string, number>();
  for (const p of everyone) roleCounts.set(p.main_role, (roleCounts.get(p.main_role) ?? 0) + 1);
  const topRoles = [...roleCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([role, n]) => `${role} (${n})`)
    .join(", ");

  const items = [
    { label: "Teams", value: String(teams.length) },
    { label: "Players", value: String(totalPlayers) },
    { label: "Average Rank", value: avgRank },
    { label: "Top Roles", value: topRoles || "—" },
  ];

  return (
    <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map((it) => (
        <div key={it.label} className="rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3">
          <p className="text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            {it.label}
          </p>
          <p className="mt-1 truncate text-sm font-semibold text-[var(--ink)]" title={it.value}>
            {it.value}
          </p>
        </div>
      ))}
    </div>
  );
}
