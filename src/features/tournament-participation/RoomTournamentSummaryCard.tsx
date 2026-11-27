import type { RoomTournamentSummary } from "./types";

const TOURNAMENT_STATUS_LABEL: Record<string, string> = {
  registration_open: "Pendaftaran dibuka",
  registration_closed: "Pendaftaran ditutup",
  ready: "Siap dimulai",
  ongoing: "Sedang berlangsung",
  completed: "Selesai",
};

function formatDeadline(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

export function RoomTournamentSummaryCard({
  summary,
}: {
  summary: RoomTournamentSummary | null | undefined;
}) {
  if (!summary) return null;

  // Pen rGeit "Registration metadata": label/value pairs, no inner card.
  return (
    <div className="plp-m-reg-summary">
      <p className="plp-m-body-secondary">
        {summary.teamGenerationExpectation === "after_registration_closes"
          ? "Team akan dibagi setelah pendaftaran ditutup."
          : "Tidak ada pembagian team untuk mode individual."}
      </p>
      <dl className="plp-m-fields">
        <div className="plp-m-field">
          <dt>Turnamen</dt>
          <dd>{summary.tournamentName}</dd>
        </div>
        <div className="plp-m-field">
          <dt>Mode turnamen</dt>
          <dd>{summary.participantMode === "team" ? "Team" : "Individual"}</dd>
        </div>
        <div className="plp-m-field">
          <dt>Status</dt>
          <dd>{TOURNAMENT_STATUS_LABEL[summary.tournamentStatus] ?? summary.tournamentStatus}</dd>
        </div>
        <div className="plp-m-field">
          <dt>Pendaftaran</dt>
          <dd>{summary.registrationStatus === "open" ? "Dibuka" : "Ditutup"}</dd>
        </div>
        {summary.registrationDeadline ? (
          <div className="plp-m-field">
            <dt>Batas pendaftaran</dt>
            <dd>{formatDeadline(summary.registrationDeadline)}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
