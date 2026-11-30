import { Fields } from "./Fields";

export type PlayerCardProps = {
  name: string;
  /** Participation status, already labelled. */
  status: string;
  teamName?: string | null;
  role?: string | null;
  captain?: boolean;
  substitute?: boolean;
  nextMatch?: string | null;
  progress?: { played: number; wins: number; losses: number } | null;
  finalResult?: string | null;
};

export function PlayerCard(props: PlayerCardProps) {
  const progress = props.progress?.played
    ? `${props.progress.played} main · ${props.progress.wins} menang · ${props.progress.losses} kalah`
    : null;
  return (
    <article className="plp-m-hub-card" aria-label={`Player ${props.name}`}>
      <div className="plp-m-hub-card-head">
        <h3 className="plp-m-subheading">{props.name}</h3>
        {props.captain && <span className="plp-m-chip">Kapten</span>}
        {props.substitute && <span className="plp-m-chip">Cadangan</span>}
      </div>
      <Fields
        rows={[
          ["Status", props.status],
          ["Team", props.teamName],
          ["Role", props.role],
          ["Match berikutnya", props.nextMatch],
          ["Progres", progress],
          ["Hasil akhir", props.finalResult],
        ]}
      />
    </article>
  );
}
