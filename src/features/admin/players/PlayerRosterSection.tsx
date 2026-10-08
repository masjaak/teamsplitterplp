import { useMemo, useState, type ReactNode } from "react";
import { type Player } from "@/lib/players";
import type { PlayerRosterSectionProps, PlayerRosterFilterTab } from "./types";
import { PlayerRosterList } from "./PlayerRosterList";
import { EditPlayerDialog } from "./EditPlayerDialog";
import { SubstitutePlayerDialog } from "./SubstitutePlayerDialog";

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
        <PlayerRosterList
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

function EmptyCard({ children }: { children: ReactNode }) {
  return (
    <div className="mb-6 soft-card border-dashed p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}
