import { Link } from "@tanstack/react-router";
import { formatHistoryDateWib } from "@/lib/history-date";
import type { HistoryPage, MatchHistoryItem, TournamentHistoryItem } from "@/lib/history-response";

// History record pieces shared by the list and the in-page detail (Pen s5SiR, R1iOYH/gfbJz).
export const lifecycleLabels: Record<string, string> = {
  registered: "Terdaftar",
  upcoming: "Upcoming",
  ready: "Ready",
  ongoing: "Ongoing",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  archived: "Archived",
};
// Still-open participation: the record's action goes to the room, not the detail.
export const ACTIVE_LIFECYCLES = new Set(["registered", "upcoming", "ready", "ongoing"]);

export function historyLifecycleLabel(item: HistoryPage["items"][number]["data"]) {
  return "lifecycle" in item && item.lifecycle
    ? (lifecycleLabels[item.lifecycle] ?? item.lifecycle)
    : "resultLabel" in item
      ? item.resultLabel
      : undefined;
}

export const participationLabel = (mode?: TournamentHistoryItem["participantMode"]) =>
  mode === "individual" ? "Individual" : mode === "room" ? "Room registration" : "Team";

export function StatusTag({ label, tone }: { label: string; tone: "success" | "neutral" }) {
  return <span className={`plp-m-status plp-m-status--${tone}`}>{label}</span>;
}

export function matchResultLabel(match: MatchHistoryItem) {
  if (match.result === "scheduled") return "Terjadwal";
  if (match.result === "bye") return "BYE";
  if (match.result === "win") return match.advanced ? "Menang · Lolos" : "Menang";
  if (match.result === "loss") return match.advanced ? "Kalah · Lanjut" : "Kalah";
  return "Selesai";
}

// Pen s5SiR "Recorded match": round + teams, score, result tag.
export function MatchRow({
  match,
  showTournament,
}: {
  match: MatchHistoryItem;
  showTournament?: boolean;
}) {
  const score =
    match.scoreFor !== undefined && match.scoreAgainst !== undefined
      ? `${match.scoreFor} – ${match.scoreAgainst}`
      : null;
  return (
    <li className="plp-m-history-match">
      <div className="plp-m-history-match-id">
        <p className="plp-m-subheading">{match.roundLabel}</p>
        <p className="plp-m-body-secondary">
          {match.teamName} vs {match.opponentTeamName}
        </p>
        <p className="plp-m-slide-meta">
          {[
            showTournament ? match.tournamentName : null,
            `${match.bracketStage || "—"} bracket`,
            formatHistoryDateWib(match.matchDate ?? match.createdAt),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      {score ? <p className="plp-m-history-score">{score}</p> : null}
      <StatusTag
        label={matchResultLabel(match)}
        tone={match.result === "win" ? "success" : "neutral"}
      />
    </li>
  );
}

export function HistoryDetail({
  item,
  matches,
  onBack,
}: {
  item: TournamentHistoryItem;
  matches: MatchHistoryItem[];
  onBack: () => void;
}) {
  const lifecycleLabel = historyLifecycleLabel(item);
  return (
    <div className="plp-m-history-detail">
      <button
        type="button"
        onClick={onBack}
        className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed"
      >
        Kembali ke History
      </button>
      <section className="plp-m-intro">
        <p className="plp-m-slide-meta">
          Partisipasi {participationLabel(item.participantMode).toLowerCase()}
        </p>
        <h2 className="plp-m-page-title">{item.tournamentName}</h2>
        <p className="plp-m-body-secondary">
          {[formatHistoryDateWib(item.createdAt), lifecycleLabel].filter(Boolean).join(" · ")}
        </p>
      </section>
      <dl className="plp-m-fields plp-m-history-summary">
        <div className="plp-m-field">
          <dt>
            {item.participantMode === "individual"
              ? "Peserta"
              : item.participantMode === "room"
                ? "Pendaftaran"
                : "Team"}
          </dt>
          <dd>{item.teamName}</dd>
        </div>
        <div className="plp-m-field">
          <dt>Role</dt>
          <dd>{item.role || "—"}</dd>
        </div>
        <div className="plp-m-field">
          <dt>Season</dt>
          <dd>{item.seasonLabel || "—"}</dd>
        </div>
        {item.achievementLabels.length > 0 ? (
          <div className="plp-m-field">
            <dt>Pencapaian</dt>
            <dd>{item.achievementLabels.join(", ")}</dd>
          </div>
        ) : null}
        {item.rosterSnapshot && item.rosterSnapshot.length > 0 ? (
          <div className="plp-m-field">
            <dt>Teammates</dt>
            <dd>{item.rosterSnapshot.join(", ")}</dd>
          </div>
        ) : null}
      </dl>
      <section className="plp-m-section">
        <h3 className="plp-m-section-title">Match yang tercatat</h3>
        {matches.length === 0 ? (
          <p className="plp-m-body-secondary">Belum ada match yang tercatat untuk turnamen ini.</p>
        ) : (
          <ul className="plp-m-history-matches">
            {matches.map((match) => (
              <MatchRow key={match._id} match={match} />
            ))}
          </ul>
        )}
      </section>
      {item.roomCode ? (
        <Link
          to="/room/$roomCode"
          params={{ roomCode: item.roomCode }}
          className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
        >
          Lihat room
        </Link>
      ) : null}
    </div>
  );
}
