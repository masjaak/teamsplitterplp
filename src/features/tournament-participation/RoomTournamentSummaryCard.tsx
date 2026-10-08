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

  return (
    <div className="mb-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <p className="eyebrow">Turnamen</p>
      <h3 className="mt-1 break-words font-bold text-[var(--ink)]">{summary.tournamentName}</h3>
      <div className="mt-2 space-y-1 text-xs text-[var(--ink-secondary)]">
        <p>Mode: {summary.participantMode === "team" ? "Team" : "Individual"}</p>
        <p>
          Status: {TOURNAMENT_STATUS_LABEL[summary.tournamentStatus] ?? summary.tournamentStatus}
        </p>
        <p>Pendaftaran: {summary.registrationStatus === "open" ? "Dibuka" : "Ditutup"}</p>
        {summary.registrationDeadline ? (
          <p>Batas pendaftaran: {formatDeadline(summary.registrationDeadline)}</p>
        ) : null}
        <p>
          {summary.teamGenerationExpectation === "after_registration_closes"
            ? "Team akan dibagi setelah pendaftaran ditutup."
            : "Tidak ada pembagian team untuk mode individual."}
        </p>
      </div>
    </div>
  );
}
