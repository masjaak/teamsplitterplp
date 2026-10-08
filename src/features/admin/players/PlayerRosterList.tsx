import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { isExcludedFromActive } from "@/lib/player-status";
import { ADMIN_STATUS_OPTIONS, type Player } from "@/lib/players";

export function PlayerRosterList({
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
