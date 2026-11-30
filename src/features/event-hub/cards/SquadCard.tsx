import { SquadLogo } from "@/features/tournament-participation/SquadRegistrationForm";
import { Fields } from "./Fields";

export type SquadCardProps = {
  name: string;
  logoUrl: string | null;
  /** Squads only; solo-generated teams have no PIC. */
  picName?: string | null;
  players: string[];
  substitutes: string[];
  invitationStatus?: string | null;
  /** The viewer's own participation type, already labelled. */
  participation?: string | null;
  approvalStatus?: string | null;
  group?: string | null;
  standing?: string | null;
  nextMatch?: string | null;
  qualification?: string | null;
  finalResult?: string | null;
  isMine?: boolean;
};

export function SquadCard(props: SquadCardProps) {
  return (
    <article className="plp-m-hub-card" aria-label={`Squad ${props.name}`}>
      <div className="plp-m-hub-card-head">
        <SquadLogo url={props.logoUrl} name={props.name} />
        <h3 className="plp-m-subheading">{props.name}</h3>
        {props.isMine && <span className="plp-m-hub-mine">Tim Kamu</span>}
      </div>
      <Fields
        rows={[
          ["PIC", props.picName],
          ["Peran kamu", props.participation],
          ["Persetujuan", props.approvalStatus],
          ["Undangan", props.invitationStatus],
          ["Group", props.group],
          ["Klasemen", props.standing],
          ["Match berikutnya", props.nextMatch],
          ["Kualifikasi", props.qualification],
          ["Hasil akhir", props.finalResult],
        ]}
      />
      <Roster title="Pemain Utama" names={props.players} />
      <Roster title="Pemain Cadangan" names={props.substitutes} />
    </article>
  );
}

function Roster({ title, names }: { title: string; names: string[] }) {
  if (names.length === 0) return null;
  return (
    <div className="plp-m-hub-roster">
      <p className="plp-m-field-label">{title}</p>
      <ul aria-label={title} className="plp-m-hub-names">
        {names.map((name, index) => (
          <li key={`${name}-${index}`}>{name}</li>
        ))}
      </ul>
    </div>
  );
}
