import type { MatchNodeView } from "@/lib/bracket-node-view";
import { getEmptySlotLabel } from "@/lib/bracket-slot-label";
import { formatMatchSchedule, isoToLocalInput, localInputToIso } from "@/lib/match-schedule";
import { findBrandedTeamByName, type BrandedTeam, type TeamIdentity } from "@/lib/branded-teams";
import { TeamLogo } from "@/components/ui/team-badge";
import { Radio } from "lucide-react";

export function BracketBoardNode({
  view,
  onEdit,
  feederA,
  feederB,
  feederALabel,
  feederBLabel,
  showEdit,
  round,
  compact,
  onSetMatchTime,
  scheduleTz,
  onTeamClick,
  onParticipantClick,
  entryType,
}: {
  view: MatchNodeView;
  onEdit?: () => void;
  feederA?: number;
  feederB?: number;
  feederALabel?: string;
  feederBLabel?: string;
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
  onParticipantClick?: (participantId: string) => void;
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
    <div className={`overflow-hidden rounded-lg border border-[color:var(--line)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${view.broadcast === "live" && !isFinished ? "ring-2 ring-inset ring-red-600" : ""}`}>
      <div
        className={
          "flex items-center gap-2 border-b border-[color:var(--line)] " +
          (compact ? "px-2 py-0.5" : "px-2.5 py-1.5")
        }
      >
        <span className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
          {view.isGrandFinalReset
            ? compact
              ? "GF Reset"
              : view.label
            : compact
              ? `M${view.matchNumber}`
              : view.label}
        </span>
        {view.broadcast === "live" && !isFinished && <span className="inline-flex items-center gap-1 rounded bg-red-700 px-1.5 text-[10px] font-bold text-white" aria-label="Pertandingan pilihan siaran"><Radio aria-hidden="true" className="h-3 w-3" /> LIVE</span>}
        <span className="ml-auto">
          {view.resetStatusLabel ? (
            <BracketStatusBadge
              tone={
                view.resetStatusLabel === "Selesai"
                  ? "success"
                  : view.resetStatusLabel === "Tidak diperlukan"
                    ? "muted"
                    : "default"
              }
              label={view.resetStatusLabel}
            />
          ) : isBye ? (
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
            feederLabel={feederALabel}
            round={round}
            compact={compact}
            onClick={
              view.teamAParticipantId && onParticipantClick
                ? () => onParticipantClick(view.teamAParticipantId!)
                : view.teamAName && onTeamClick
                  ? () => onTeamClick(view.teamAName)
                  : undefined
            }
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
            feederLabel={feederBLabel}
            round={round}
            compact={compact}
            onClick={
              view.teamBParticipantId && onParticipantClick
                ? () => onParticipantClick(view.teamBParticipantId!)
                : view.teamBName && onTeamClick
                  ? () => onTeamClick(view.teamBName)
                  : undefined
            }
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
            {view.scheduleSource === "manual" ? " · Manual" : ""}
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
    // plp-bracket-status + data-tone: hooks for member-scoped restyling; admin keeps these classes.
    <span
      data-tone={tone}
      className={
        "plp-bracket-status inline-flex items-center rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider " +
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
  feederLabel,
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
  feederLabel?: string;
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
            ? (feederLabel ??
              getEmptySlotLabel({
                round: round ?? 0,
                feederMatchNumber,
              }))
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
