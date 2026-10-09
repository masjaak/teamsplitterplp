import { PlayerBadgeChip } from "@/components/ui/player-badge-chip";
import { TeamBadge, TeamLogo } from "@/components/ui/team-badge";
import {
  resolveBadges,
  topBadgeOf,
  usePlayerBadgeMap,
} from "@/components/ui/player-badges-provider";
import { type BracketMatchRow, roundLabel } from "@/lib/brackets";
import { findBrandedTeamByName } from "@/lib/branded-teams";
import { clampActiveRoster } from "@/lib/roster-clamp";
import { getDisplayName, getDisplayRole } from "@/lib/player-display";
import type { Player } from "@/lib/players";

export function RoomMatchList({
  matches,
  players,
  grouped,
  totalRounds,
  openMatchId,
  setOpenMatchId,
  onTeamClick,
  rosterFor,
}: {
  matches: BracketMatchRow[];
  players: Player[];
  grouped: Map<number, BracketMatchRow[]>;
  totalRounds: number;
  openMatchId: string | null;
  setOpenMatchId: (value: string | null) => void;
  onTeamClick: (teamName: string | null) => void;
  rosterFor: (teamName: string | undefined) => Player[];
}) {
  return (
    <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {[...grouped.keys()]
        .sort((a, b) => a - b)
        .map((round) => (
          <div key={round} className="soft-card">
            <h3 className="text-sm font-semibold text-[var(--ink)]">
              {roundLabel(round, totalRounds)}
            </h3>
            {/* One outer card per round, divided rows inside.
             * Removes the "card-inside-card" feel without
             * sacrificing match separation. */}
            <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
              {(grouped.get(round) ?? []).map((m) => {
                if (m.status === "Bye") {
                  return (
                    <li key={m._id} className="py-3 first:pt-0 last:pb-0">
                      <span className="text-xs text-[var(--ink-muted)]">
                        Match {m.matchNumber}:
                      </span>{" "}
                      {m.byeTeamName && (
                        <button
                          type="button"
                          onClick={() => onTeamClick(m.byeTeamName!)}
                          className="inline-flex rounded-md p-0.5 align-middle transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                          title="Lihat lineup tim"
                        >
                          <TeamBadge team={m.byeTeamIdentity ?? m.byeTeamName!} size="sm" />
                        </button>
                      )}{" "}
                      <span className="text-xs text-[var(--ink-muted)]">mendapat BYE</span>
                    </li>
                  );
                }
                const expanded = openMatchId === m._id;
                // Resolve branded identities once so the layout below
                // can render code (primary) and full name (secondary)
                // on separate rows without crossing into the "vs"
                // center cell.
                const brandedA = m.teamAName
                  ? (m.teamAIdentity ?? findBrandedTeamByName(m.teamAName))
                  : null;
                const brandedB = m.teamBName
                  ? (m.teamBIdentity ?? findBrandedTeamByName(m.teamBName))
                  : null;
                const center =
                  m.status === "Finished" && m.winnerTeamName
                    ? `${m.teamAScore ?? 0} – ${m.teamBScore ?? 0}`
                    : "vs";
                return (
                  <li key={m._id} className="py-3 first:pt-0 last:pb-0">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setOpenMatchId(expanded ? null : m._id)}
                      onKeyDown={(e) => {
                        // Only the outer row should toggle the
                        // accordion. When focus is on a nested
                        // team button (lineup tap-target),
                        // Enter/Space must hit that button only —
                        // the bubbled event would otherwise also
                        // expand/collapse the row.
                        if (e.currentTarget !== e.target) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setOpenMatchId(expanded ? null : m._id);
                        }
                      }}
                      className={
                        // Compact match-row, not a card. Tap target
                        // ~44px on mobile via px-4 py-3. Active
                        // state: subtle ring + soft bg only — no
                        // border rail competing with team codes.
                        // Radius 16px sits between the parent
                        // soft-card (26px) and the inner row.
                        // role=button instead of <button> so each
                        // team logo+code can be its own nested
                        // <button> for the lineup-tap UX (HTML
                        // forbids button-in-button).
                        "block w-full cursor-pointer rounded-2xl px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40 " +
                        (expanded
                          ? "bg-[var(--surface-frame)] ring-1 ring-[var(--ink-muted)]/35"
                          : "hover:bg-[var(--surface-frame)]")
                      }
                      aria-expanded={expanded}
                    >
                      {/* Row 1: match number + status */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                          Match {m.matchNumber}
                        </span>
                        {m.status === "Finished" && m.winnerTeamName && (
                          <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                            Selesai
                          </span>
                        )}
                      </div>
                      {/* Row 2: matchup row — logo + CODE | vs |
                       * CODE + logo. The 1fr/auto/1fr grid + min-w-0
                       * cells guarantee the center "vs" can never be
                       * pushed off-axis. */}
                      <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                        {brandedA && m.teamAName ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onTeamClick(m.teamAName!);
                            }}
                            className="flex min-w-0 items-center gap-2 rounded-md p-1 -m-1 transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                            title="Lihat lineup tim"
                          >
                            <TeamLogo team={brandedA} size="sm" />
                            <span className="truncate text-lg font-bold tracking-tight text-[var(--ink)]">
                              {brandedA.code}
                            </span>
                          </button>
                        ) : (
                          <span className="flex min-w-0 items-center gap-2 text-[var(--ink-muted)]">
                            —
                          </span>
                        )}
                        <span className="px-1 text-xs uppercase tracking-wider text-[var(--ink-muted)]">
                          {center}
                        </span>
                        {brandedB && m.teamBName ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onTeamClick(m.teamBName!);
                            }}
                            className="flex min-w-0 items-center justify-end gap-2 rounded-md p-1 -m-1 transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                            title="Lihat lineup tim"
                          >
                            <span className="truncate text-lg font-bold tracking-tight text-[var(--ink)]">
                              {brandedB.code}
                            </span>
                            <TeamLogo team={brandedB} size="sm" />
                          </button>
                        ) : (
                          <span className="flex min-w-0 items-center justify-end gap-2 text-[var(--ink-muted)]">
                            —
                          </span>
                        )}
                      </div>
                      {/* Row 3: secondary full team names. Same
                       * 3-col grid so left/right names never cross
                       * the center column. */}
                      {(brandedA || brandedB) && (
                        <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-baseline gap-2 text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                          <span className="truncate">{brandedA?.name ?? ""}</span>
                          <span aria-hidden className="invisible select-none px-1 text-xs">
                            {center}
                          </span>
                          <span className="truncate text-right">{brandedB?.name ?? ""}</span>
                        </div>
                      )}
                      {m.status === "Finished" && m.winnerTeamName && (
                        <div className="mt-1.5 text-xs text-[var(--ink-muted)]">
                          Pemenang:{" "}
                          <span className="font-medium text-[var(--ink)]">{m.winnerTeamName}</span>
                        </div>
                      )}
                      {/* Footer: small outlined pill — visible and
                       * tappable but not competing with team codes.
                       * Whole row is the tap target; this is the
                       * affordance label. */}
                      <div className="mt-2 flex justify-end">
                        <span
                          className={
                            "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] " +
                            (expanded
                              ? "border-[var(--line-strong)] font-semibold text-[var(--ink)]"
                              : "border-[var(--line)] font-medium text-[var(--ink-secondary)]")
                          }
                          aria-hidden
                        >
                          {expanded ? "Tutup" : "Lihat roster"}
                        </span>
                      </div>
                    </div>
                    {/* Roster DOM is rendered ONLY for the currently
                     * expanded match. Closed matches stay light.
                     * The roster panel sits flush under the
                     * highlighted match button so it reads as a
                     * continuation, not a separate card. */}
                    {expanded && (
                      <div className="mt-2 px-1 pb-1 pt-3 sm:px-2 sm:pt-4">
                        <MatchRosterPanel
                          teamAName={m.teamAName}
                          teamBName={m.teamBName}
                          rosterFor={rosterFor}
                          mvpDisplayName={(() => {
                            if (!m.mvpPlayerId) return undefined;
                            const mvp = players.find((p) => p.id === m.mvpPlayerId);
                            if (!mvp) return undefined;
                            return (mvp.nickname || mvp.name).trim() || undefined;
                          })()}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
    </div>
  );
}

function MatchRosterPanel({
  teamAName,
  teamBName,
  rosterFor,
  mvpDisplayName,
}: {
  teamAName?: string;
  teamBName?: string;
  rosterFor: (teamName: string | undefined) => Player[];
  /** Pre-resolved MVP nickname/name from the parent. Undefined when
   *  no MVP set or the player can't be resolved. */
  mvpDisplayName?: string;
}) {
  // Defensive clamp at the rendering layer. Even if old data has 6+
  // players sharing one teamName (rooms split before the regenerate
  // fix landed), the active match roster shows at most 5 per side.
  // Sorted by created_at so the same 5 are consistent across reloads.
  const aClamp = clampActiveRoster(rosterFor(teamAName));
  const bClamp = clampActiveRoster(rosterFor(teamBName));
  // Mobile (<768px): team sections stacked vertically with a 24px
  // gap. Desktop (>=768px): 2 equal columns. Each team owns one
  // subtle surface block — no card-grid of mini-boxes per player.
  return (
    <div>
      {/* MVP badge — soft gold, compact, sits above the team grid.
       * Hidden gracefully when no MVP set or the player isn't in
       * the room's player list (deleted / unresolved). */}
      {mvpDisplayName && (
        <div
          className="mb-4 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold"
          style={{
            borderColor: "rgba(202, 158, 51, 0.45)",
            backgroundColor: "rgba(252, 233, 175, 0.45)",
            color: "#7c5a16",
          }}
        >
          <span aria-hidden>★</span>
          <span>MVP: {mvpDisplayName}</span>
        </div>
      )}
      <div className="grid gap-6 md:grid-cols-2">
        <RosterColumn name={teamAName} players={aClamp.active} />
        <RosterColumn name={teamBName} players={bClamp.active} />
      </div>
    </div>
  );
}

function RosterColumn({ name, players }: { name?: string; players: Player[] }) {
  const badgeMap = usePlayerBadgeMap();
  if (!name) return null;
  return (
    <section>
      {/* Team heading sits ABOVE the roster surface so the team
       * identity reads as a section title, not as another row inside
       * a card. No logo here — the collapsed match row directly
       * above already shows team logos. */}
      <h4
        className="text-[15px] font-semibold leading-tight text-[var(--ink)]"
        style={{ overflowWrap: "anywhere" }}
      >
        {name}
      </h4>
      {players.length === 0 ? (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">Roster belum tersedia.</p>
      ) : (
        // One soft surface per team. Players inside are separated by
        // a hairline divider — premium feel without a per-player
        // card. 'overflow-hidden' clips the divider lines flush to
        // the rounded corners.
        <ol className="mt-3 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] divide-y divide-[var(--line)]">
          {players.map((p) => {
            const primary = getDisplayName(p);
            const role = getDisplayRole(p);
            const nameTrim = (p.name ?? "").trim();
            const nickTrim = (p.nickname ?? "").trim();
            const showName = nameTrim !== "" && nameTrim !== nickTrim;
            return (
              <li
                key={p.id}
                className={
                  "px-3.5 py-3 " +
                  (topBadgeOf(resolveBadges(badgeMap, p.nickname)) ? "bg-amber-50/60" : "")
                }
              >
                <div
                  className="flex items-center gap-1.5 text-[15px] font-semibold leading-tight text-[var(--ink)]"
                  style={{ overflowWrap: "anywhere" }}
                >
                  <span>{primary}</span>
                  <PlayerBadgeChip nickname={p.nickname} size="xs" />
                </div>
                {(showName || role) && (
                  <div
                    className="mt-1 text-[13px] leading-snug text-[var(--ink-muted)]"
                    style={{ overflowWrap: "anywhere" }}
                  >
                    {showName && <span>{nameTrim}</span>}
                    {showName && role && <span className="mx-1.5 text-[var(--ink-muted)]">·</span>}
                    {role && (
                      <span className="font-medium text-[var(--ink-secondary)]">{role}</span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
