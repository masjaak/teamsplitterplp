import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { extractErrorMessage } from "@/lib/errors";
import { isExcludedFromActive } from "@/lib/player-status";
import { MOODS, type Mood } from "@/lib/mood";
import {
  ADMIN_STATUS_OPTIONS,
  listEligibleSubstitutes,
  RANKS,
  ROLES,
  STATUSES,
  updatePlayer,
  type Player,
  type Rank,
  type Role,
  type Status,
} from "@/lib/players";
import type { PlayerRosterSectionProps, PlayerRosterFilterTab } from "./types";

const FILTER_TABS: PlayerRosterFilterTab[] = ["all", "Ready", "Tentative", "Cadangan", "Invalid"];

const ROOM_ACTION_BUTTON_CLASS =
  "room-action-button inline-flex items-center justify-center rounded-[12px] border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] shadow-sm transition hover:border-[var(--ink-muted)] hover:bg-[var(--surface-frame)] active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)] disabled:cursor-not-allowed disabled:opacity-50";
export function PlayerRosterSection({
  players,
  loading,
  refreshing,
  playersLoadError,
  incompleteTeams,
  roomCode,
  onRefresh,
  onToggleValid,
  onDelete,
  onChangeStatus,
  onPromote,
  onSubstituteConfirm,
  onPlayerEdited,
}: PlayerRosterSectionProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<PlayerRosterFilterTab>("all");
  const [editing, setEditing] = useState<Player | null>(null);
  const [subbingOut, setSubbingOut] = useState<Player | null>(null);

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

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-[var(--ink)]">Daftar Player</h2>
        <button
          type="button"
          onClick={onRefresh}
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
          {FILTER_TABS.map((tab) => (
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
          onToggleValid={onToggleValid}
          onDelete={onDelete}
          onChangeStatus={onChangeStatus}
          onPromote={onPromote}
          onSubstitute={setSubbingOut}
          incompleteTeams={incompleteTeams}
        />
      )}

      {editing && (
        <EditPlayerDialog
          player={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            const edited = editing;
            setEditing(null);
            onPlayerEdited(edited);
          }}
        />
      )}
      {subbingOut && (
        <SubstitutePlayerDialog
          outgoing={subbingOut}
          allPlayers={players}
          roomCode={roomCode}
          onCancel={() => setSubbingOut(null)}
          onConfirm={(incoming, outgoingStatus) =>
            onSubstituteConfirm(subbingOut, incoming, outgoingStatus).then((ok) => {
              if (ok) setSubbingOut(null);
            })
          }
        />
      )}
    </section>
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

function EditPlayerDialog({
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
function SubstitutePlayerDialog({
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

function EmptyCard({ children }: { children: ReactNode }) {
  return (
    <div className="mb-6 soft-card border-dashed p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

function DialogField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
