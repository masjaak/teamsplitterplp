// Shared visual Bracket Board — used by both the admin Editor and
// the public room. Mode-parametrized so admin gets the per-node Edit
// button (jumps back to the in-page Editor) while public stays
// strictly read-only.
//
// All business logic lives in pure helpers:
//   - groupByRound  (round → matches)
//   - pairMatchesByNext (round pairs by nextMatchId)
//   - getMatchNodeView (state machine: bye / upcoming / finished)
//   - isLegacyBracket (single-round, no nextMatchId → casual data)
//   - findBrandedTeamByName + TeamLogo (team identity resolution)
//
// Layout strategy:
//   - Mobile (<md): each round column has a 16rem (256px) floor +
//     shrink-0, so the bracket overflows the surface and the user
//     swipes left→right through Play-In → QF → SF → Final. snap-x
//     anchors swipes to column starts.
//   - Desktop (md+): min-w-0 + flex-1 + overflow-visible. Columns
//     share the available width equally so the full board fits
//     inside the page-frame without horizontal scroll. Compact
//     columns; the typical 4-round bracket lands at ~250-280px per
//     column inside a 1120px page-frame.
//   - Connectors (horizontal stubs + vertical join lines) work
//     identically at both sizes because they're absolutely
//     positioned within their pair container, not viewport-relative.
//
// Connector geometry: each pair container uses
// `justify-content: space-around` so a 2-match pair places matches
// at 25%/75% of the pair height — the anchors for the vertical join
// + horizontal stubs.

import { memo } from "react";
import { groupByRound, roundLabel } from "@/lib/brackets";
import type { BracketMatchRow } from "@/lib/brackets";
import { getMatchNodeView, type MatchNodeView } from "@/lib/bracket-node-view";
import { pairMatchesByNext } from "@/lib/bracket-pairs";
import { isLegacyBracket } from "@/lib/legacy-bracket";
import { getEmptySlotLabel } from "@/lib/bracket-slot-label";
import { formatMatchSchedule, isoToLocalInput, localInputToIso } from "@/lib/match-schedule";
import { findBrandedTeamByName, type BrandedTeam, type TeamIdentity } from "@/lib/branded-teams";
import { TeamLogo } from "@/components/ui/team-badge";
import type { Player } from "@/lib/players";

export type BracketBoardViewMode = "admin" | "public";

export type BracketBoardViewProps = {
  matches: BracketMatchRow[];
  players: Player[];
  mode: BracketBoardViewMode;
  /** Individual slots use canonical profile avatars and player semantics. */
  entryType?: "individual" | "team";
  /** Required when mode === "admin"; ignored otherwise. */
  onEditMatch?: (matchId: string) => void;
  /** Custom round-column label. Defaults to the SE labels (QF/SF/Final). */
  labelForRound?: (round: number, totalRounds: number) => string;
  /** Hide the "Match Board" legacy notice (used when embedding sections). */
  suppressLegacyNotice?: boolean;
  /** Compact density (smaller logo, tighter padding, no per-card
   *  header row). Used by DoubleElimBoard for the lower-bracket
   *  section so a 6-round DE-16 lower fits more rounds on screen.
   *  Defaults to false (full density). */
  compact?: boolean;
  /** Admin-only: save a match's scheduled time. When provided + mode admin,
   *  each node shows an inline time input; otherwise the time is read-only. */
  onSetMatchTime?: (matchId: string, time: string) => void;
  /** Room timezone label for formatting per-match schedules. */
  scheduleTz?: string;
  /** When provided, every team row becomes tappable — opens the
   *  TeamLineupSheet with that team's roster. Works on both admin and
   *  public modes; the parent decides whether to surface the feature. */
  onTeamClick?: (teamName: string) => void;
};

export const BracketBoardView = memo(function BracketBoardView({
  matches,
  players,
  mode,
  entryType = "team",
  onEditMatch,
  labelForRound,
  suppressLegacyNotice,
  compact = false,
  onSetMatchTime,
  scheduleTz,
  onTeamClick,
}: BracketBoardViewProps) {
  const grouped = groupByRound(matches);
  const rounds = [...grouped.keys()].sort((a, b) => a - b);
  const totalRounds = matches.length === 0 ? 0 : Math.max(...rounds);

  if (rounds.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[color:var(--line)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--ink-muted)]">
        Bracket belum digenerate.
      </div>
    );
  }

  const allMatchesFlat = rounds.flatMap((r) => grouped.get(r) ?? []);
  // feederMap: downstream match id -> feeder match numbers.
  // Powers the "Pemenang Match X" placeholder for empty slots.
  const feederMap = new Map<string, { A?: number; B?: number }>();
  for (const m of allMatchesFlat) {
    if (!m.nextMatchId || !m.nextSlot) continue;
    const entry = feederMap.get(m.nextMatchId) ?? {};
    if (m.nextSlot === "A") entry.A = m.matchNumber;
    else if (m.nextSlot === "B") entry.B = m.matchNumber;
    feederMap.set(m.nextMatchId, entry);
  }
  const legacy = isLegacyBracket(allMatchesFlat);

  // DEFENSIVE: drop the edit callback entirely when mode === "public".
  // Even though `showEdit` already gates the Edit button render,
  // stripping the callback means a public-mode <BracketBoardView>
  // can NEVER invoke admin mutations regardless of any future
  // refactor or accidental render-path change. Belt + suspenders.
  const effectiveEdit: ((id: string) => void) | undefined =
    mode === "admin" ? onEditMatch : undefined;

  return (
    <div className="rounded-2xl border border-[color:var(--line)] bg-[var(--surface)] p-3 sm:p-4">
      {legacy && !suppressLegacyNotice && (
        <div className="mb-3 rounded-lg border border-amber-300/60 bg-amber-50 p-3 text-xs text-amber-900">
          <div className="font-semibold uppercase tracking-wider">
            {mode === "admin" ? "Bracket lama (Match Board)" : "Match Board"}
          </div>
          <div className="mt-1 leading-snug">
            {mode === "admin"
              ? "Bracket ini cuma satu round (tanpa progression antar round). Klik Reset Bracket lalu Generate Match untuk dapet tampilan tournament board (Play-In · QF · SF · Final) dengan connector + slot pemenang."
              : "Room ini memakai format match board (satu round), bukan tournament bracket dengan progression."}
          </div>
        </div>
      )}
      {/* True horizontal tournament bracket.
       *  Columns are ALWAYS at least 16rem and ALWAYS shrink-0, so a
       *  6-round Lower Bracket (Double Elimination, 16 teams) doesn't
       *  squish match cards below the width needed to keep "Match N",
       *  the status badge, and the Edit button on a single header
       *  line. The container is `overflow-x-auto` at every breakpoint
       *  — small brackets that already fit (3–4 rounds) hug to the
       *  left with no scroll bar; larger brackets scroll horizontally
       *  on both mobile and desktop. snap-x keeps swipes column-
       *  anchored regardless of viewport. The previous `md:min-w-0
       *  md:shrink` overrides made desktop shrink columns past the
       *  point where headers wrapped to two lines and the Edit button
       *  visually overflowed the card border (see DE-16 lower
       *  bracket regression). */}
      <div
        className="-mx-1 flex items-stretch snap-x snap-mandatory overflow-x-auto"
        style={{ gap: "0" }}
      >
        {(() => {
          const columns = pairMatchesByNext(allMatchesFlat);
          return columns.map((column, columnIndex) => {
            const isLast = columnIndex === columns.length - 1;
            return (
              <div
                key={column.round}
                className="flex flex-col shrink-0 px-1 snap-start min-w-[16rem] w-64"
                style={{
                  paddingRight: isLast ? "0" : "2.5rem",
                }}
              >
                <BracketRoundHeader
                  label={
                    legacy
                      ? "Match Board"
                      : labelForRound
                        ? labelForRound(column.round, totalRounds)
                        : roundLabel(column.round, totalRounds)
                  }
                  count={(grouped.get(column.round) ?? []).length}
                  showChevron={columnIndex > 0}
                />
                <div className="flex flex-col flex-1 justify-around gap-6 mt-2">
                  {column.pairs.map((pair, pairIndex) => (
                    <BracketBoardPair
                      key={pair.map((p) => p._id).join("|") + pairIndex}
                      pair={pair}
                      players={players}
                      onEditMatch={effectiveEdit}
                      isFinalColumn={column.isFinal}
                      feederMap={feederMap}
                      showEdit={mode === "admin"}
                      compact={compact}
                      onSetMatchTime={mode === "admin" ? onSetMatchTime : undefined}
                      scheduleTz={scheduleTz}
                      onTeamClick={onTeamClick}
                      entryType={entryType}
                    />
                  ))}
                </div>
              </div>
            );
          });
        })()}
      </div>
    </div>
  );
});

function BracketBoardPair({
  pair,
  players,
  onEditMatch,
  isFinalColumn,
  feederMap,
  showEdit,
  compact,
  onSetMatchTime,
  scheduleTz,
  onTeamClick,
  entryType,
}: {
  pair: BracketMatchRow[];
  players: Player[];
  onEditMatch?: (matchId: string) => void;
  isFinalColumn: boolean;
  feederMap: Map<string, { A?: number; B?: number }>;
  showEdit: boolean;
  compact?: boolean;
  onSetMatchTime?: (matchId: string, time: string) => void;
  scheduleTz?: string;
  onTeamClick?: (teamName: string) => void;
  entryType: "individual" | "team";
}) {
  const isPair = pair.length === 2;
  return (
    <div className="relative flex flex-col flex-1 justify-around gap-3">
      {pair.map((m) => {
        const feeders = feederMap.get(m._id);
        return (
          <div key={m._id} className="relative">
            <BracketBoardNode
              view={getMatchNodeView(m, players)}
              onEdit={onEditMatch ? () => onEditMatch(m._id) : undefined}
              feederA={feeders?.A}
              feederB={feeders?.B}
              showEdit={showEdit}
              round={m.round}
              compact={compact}
              onSetMatchTime={onSetMatchTime}
              scheduleTz={scheduleTz}
              onTeamClick={onTeamClick}
              entryType={entryType}
            />
            {!isFinalColumn && (
              <span
                aria-hidden
                className="absolute top-1/2 border-t border-[color:var(--line-strong)] pointer-events-none"
                style={{ right: "-1.25rem", width: "1.25rem" }}
              />
            )}
          </div>
        );
      })}
      {isPair && !isFinalColumn && (
        <span
          aria-hidden
          className="absolute border-r border-[color:var(--line-strong)] pointer-events-none"
          style={{ right: "-1.25rem", top: "25%", height: "50%" }}
        />
      )}
      {!isFinalColumn && (
        <span
          aria-hidden
          className="absolute top-1/2 border-t border-[color:var(--line-strong)] pointer-events-none"
          style={{ right: "-2.75rem", width: "1.5rem" }}
        />
      )}
    </div>
  );
}

function BracketRoundHeader({
  label,
  count,
  showChevron,
}: {
  label: string;
  count: number;
  showChevron: boolean;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-[color:var(--line)] pb-1.5">
      {showChevron && (
        <span className="text-[var(--ink-muted)]" aria-hidden>
          ›
        </span>
      )}
      <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--ink)]">
        {label}
      </span>
      <span className="ml-auto text-[10px] text-[var(--ink-muted)]">{count} match</span>
    </div>
  );
}

function BracketBoardNode({
  view,
  onEdit,
  feederA,
  feederB,
  showEdit,
  round,
  compact,
  onSetMatchTime,
  scheduleTz,
  onTeamClick,
  entryType,
}: {
  view: MatchNodeView;
  onEdit?: () => void;
  feederA?: number;
  feederB?: number;
  showEdit: boolean;
  /** Match round, used to pick the right empty-slot label.
   *  R1 with no feeder → "TBD" (admin Draft). Optional for
   *  defensive callers that don't know it. */
  round?: number;
  /** Compact density (smaller logo, tighter padding, no header
   *  row). Lower bracket of DE-16 uses this so 6 rounds fit on
   *  screen. */
  compact?: boolean;
  /** Admin-only: save this match's scheduled time. */
  onSetMatchTime?: (matchId: string, time: string) => void;
  /** Room timezone label (WIB/WITA/WIT) for formatting the schedule. */
  scheduleTz?: string;
  onTeamClick?: (teamName: string) => void;
  entryType: "individual" | "team";
}) {
  const isFinished = view.kind === "finished";
  const isBye = view.kind === "bye";
  const brandedA = view.teamAName
    ? (view.teamAIdentity ?? findBrandedTeamByName(view.teamAName))
    : null;
  const brandedB = view.teamBName
    ? (view.teamBIdentity ?? findBrandedTeamByName(view.teamBName))
    : null;
  const brandedBye = view.byeTeamName
    ? (view.byeTeamIdentity ?? findBrandedTeamByName(view.byeTeamName))
    : null;
  const [scoreA, scoreB] =
    isFinished && view.scoreLabel ? view.scoreLabel.split(" – ") : [null, null];

  return (
    <div className="overflow-hidden rounded-lg border border-[color:var(--line)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div
        className={
          "flex items-center gap-2 border-b border-[color:var(--line)] " +
          (compact ? "px-2 py-0.5" : "px-2.5 py-1.5")
        }
      >
        <span className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
          {compact ? `M${view.matchNumber}` : `Match ${view.matchNumber}`}
        </span>
        <span className="ml-auto">
          {isBye ? (
            <BracketStatusBadge tone="muted" label="Bye" />
          ) : isFinished ? (
            <BracketStatusBadge tone="success" label="Selesai" />
          ) : (
            <BracketStatusBadge tone="default" label="Upcoming" />
          )}
        </span>
        {showEdit && !isBye && onEdit && (
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit Match ${view.matchNumber} di Editor`}
            title="Buka Editor untuk edit hasil / pilih MVP"
            className={
              "inline-flex items-center gap-1 rounded-md border border-[color:var(--line)] bg-[var(--surface)] text-[10px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)] " +
              (compact ? "h-5 px-1.5" : "h-6 px-2")
            }
          >
            <svg
              aria-hidden
              viewBox="0 0 16 16"
              className="h-3 w-3"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M11.5 2.5a1.414 1.414 0 0 1 2 2L6 12l-3 1 1-3 7.5-7.5Z" />
            </svg>
            {!compact && "Edit"}
          </button>
        )}
      </div>
      {isBye ? (
        <div className={"flex items-center gap-2 " + (compact ? "px-2 py-1" : "px-2.5 py-2")}>
          {entryType === "individual" && view.byeAvatarUrl ? (
            <img
              src={view.byeAvatarUrl}
              alt=""
              aria-label={`Player ${view.byeTeamName}`}
              className="h-7 w-7 rounded-full object-cover"
            />
          ) : brandedBye ? (
            <TeamLogo team={brandedBye} size="sm" />
          ) : null}
          <div className="min-w-0 leading-tight">
            <div
              className={
                "truncate font-bold text-[var(--ink)] " + (compact ? "text-xs" : "text-sm")
              }
            >
              {entryType === "individual"
                ? view.byeTeamName || "Player"
                : (brandedBye?.code ?? "—")}
            </div>
            {!compact && (
              <div className="truncate text-[11px] text-[var(--ink-muted)]">
                {view.byeTeamName || (entryType === "individual" ? "Player" : "Team")}
              </div>
            )}
          </div>
          <span className="ml-auto text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
            advance
          </span>
        </div>
      ) : (
        <div className="divide-y divide-[color:var(--line)]">
          <BracketTeamRow
            code={brandedA?.code ?? null}
            name={view.teamAName}
            logo={brandedA}
            score={scoreA}
            isWinner={view.winnerSide === "A"}
            feederMatchNumber={feederA}
            round={round}
            compact={compact}
            onClick={view.teamAName && onTeamClick ? () => onTeamClick(view.teamAName) : undefined}
            entryType={entryType}
            avatarUrl={view.avatarAUrl}
          />
          <BracketTeamRow
            code={brandedB?.code ?? null}
            name={view.teamBName}
            logo={brandedB}
            score={scoreB}
            isWinner={view.winnerSide === "B"}
            feederMatchNumber={feederB}
            round={round}
            compact={compact}
            onClick={view.teamBName && onTeamClick ? () => onTeamClick(view.teamBName) : undefined}
            entryType={entryType}
            avatarUrl={view.avatarBUrl}
          />
        </div>
      )}
      {view.mvpNickname && (
        <div
          className={
            "border-t border-[color:var(--line)] text-[var(--ink-muted)] " +
            (compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]")
          }
        >
          <span aria-hidden className="text-amber-500">
            ★
          </span>{" "}
          MVP: <span className="font-semibold text-[var(--ink-secondary)]">{view.mvpNickname}</span>
        </div>
      )}
      {!isBye && showEdit && onSetMatchTime ? (
        <div
          className={
            "flex items-center gap-1.5 border-t border-[color:var(--line)] " +
            (compact ? "px-2 py-0.5" : "px-2.5 py-1")
          }
        >
          <ClockIcon />
          <input
            type="datetime-local"
            key={view.matchTime ?? ""}
            defaultValue={isoToLocalInput(view.matchTime, scheduleTz)}
            onChange={(e) =>
              onSetMatchTime(view.matchId, localInputToIso(e.target.value, scheduleTz))
            }
            className="w-full bg-transparent text-[11px] text-[var(--ink)] focus:outline-none"
          />
        </div>
      ) : !isBye && view.matchTime ? (
        <div
          className={
            "flex items-center gap-1.5 border-t border-[color:var(--line)] " +
            (compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]")
          }
        >
          <ClockIcon />
          <span className="font-semibold text-[var(--ink-secondary)]">
            {formatMatchSchedule(view.matchTime, scheduleTz)}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function ClockIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="h-3 w-3 shrink-0 text-[var(--ink-muted)]"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function BracketStatusBadge({
  tone,
  label,
}: {
  tone: "default" | "success" | "muted";
  label: string;
}) {
  const cls =
    tone === "success"
      ? "bg-emerald-50 text-emerald-700"
      : tone === "muted"
        ? "bg-[var(--surface-frame)] text-[var(--ink-muted)]"
        : "bg-[var(--surface-frame)] text-[var(--ink-secondary)]";
  return (
    <span
      className={
        "inline-flex items-center rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider " +
        cls
      }
    >
      {label}
    </span>
  );
}

function BracketTeamRow({
  code,
  name,
  logo,
  score,
  isWinner,
  feederMatchNumber,
  round,
  compact,
  onClick,
  entryType,
  avatarUrl,
}: {
  code: string | null;
  name: string;
  logo: BrandedTeam | TeamIdentity | null;
  score: string | null;
  isWinner: boolean;
  feederMatchNumber?: number;
  /** Match round, used by `getEmptySlotLabel` to pick the
   *  right placeholder ("TBD" for R1 with no feeder, etc.). */
  round?: number;
  /** Compact density (smaller logo placeholder, tighter padding,
   *  hide secondary team name line). */
  compact?: boolean;
  /** When provided, the row becomes a button that opens the
   *  team's lineup sheet. Disabled for empty/placeholder rows. */
  onClick?: () => void;
  entryType: "individual" | "team";
  avatarUrl: string | null;
}) {
  const empty = !name;
  const clickable = !!onClick && !empty;
  const Tag = clickable ? "button" : "div";
  return (
    <Tag
      type={clickable ? "button" : undefined}
      onClick={clickable ? onClick : undefined}
      className={
        "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 text-left " +
        (compact ? "px-2 py-1 " : "px-2.5 py-2 ") +
        (isWinner ? "bg-emerald-50/60 " : "") +
        (clickable
          ? "cursor-pointer transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
          : "")
      }
    >
      {entryType === "individual" && avatarUrl ? (
        <img
          src={avatarUrl}
          alt=""
          aria-label={`Player ${name}`}
          className={(compact ? "h-5 w-5" : "h-7 w-7") + " rounded-full object-cover"}
        />
      ) : logo && entryType === "team" ? (
        <TeamLogo team={logo} size="sm" />
      ) : (
        <span
          aria-hidden
          className={
            "block rounded-full border border-dashed border-[color:var(--line-strong)] " +
            (compact ? "h-5 w-5" : "h-7 w-7")
          }
        />
      )}
      <div className="min-w-0 leading-tight">
        <div
          className={
            "truncate " +
            (compact ? "text-xs " : "text-sm ") +
            (empty
              ? "italic text-[var(--ink-muted)]"
              : isWinner
                ? "font-bold text-emerald-900"
                : "font-bold text-[var(--ink)]")
          }
        >
          {empty
            ? getEmptySlotLabel({
                round: round ?? 0,
                feederMatchNumber,
              })
            : (code ?? name)}
        </div>
        {!compact && !empty && code && code !== name && (
          <div className="truncate text-[11px] text-[var(--ink-muted)]">{name}</div>
        )}
      </div>
      <span
        className={
          "shrink-0 tabular-nums " +
          (score === null
            ? "text-[var(--ink-muted)]"
            : isWinner
              ? compact
                ? "text-sm font-bold text-emerald-900"
                : "text-base font-bold text-emerald-900"
              : compact
                ? "text-sm font-semibold text-[var(--ink-secondary)]"
                : "text-base font-semibold text-[var(--ink-secondary)]")
        }
      >
        {score ?? "—"}
      </span>
    </Tag>
  );
}
