import type { HubAction } from "../eventHubContext";
import { Fields } from "./Fields";

export type EventCardProps = {
  title: string;
  code: string;
  artworkUrl?: string | null;
  schedule: string;
  deadline?: string | null;
  registrationMode: string;
  capacity: string;
  /** Room effective status, e.g. Open / Closed. */
  statusChip?: string | null;
  personalStatus?: string | null;
  action: HubAction | null;
};

export function EventCard(props: EventCardProps) {
  return (
    <section className="plp-m-hub-event" aria-label={`Event ${props.title}`}>
      <div className="plp-m-intro">
        <p className="plp-m-room-code">Room {props.code}</p>
        <h1 className="plp-m-page-title">{props.title}</h1>
      </div>
      {props.artworkUrl && (
        <img
          src={props.artworkUrl}
          alt={`Banner ${props.title}`}
          loading="eager"
          className="plp-m-room-cover"
        />
      )}
      <Fields
        rows={[
          ["Jadwal", props.schedule],
          ["Batas pendaftaran", props.deadline],
          ["Mode pendaftaran", props.registrationMode],
          ["Kapasitas", props.capacity],
        ]}
      />
      {(props.statusChip || props.personalStatus || props.action) && (
        <div className="plp-m-hub-status">
          {props.statusChip && (
            <span className="plp-m-chip" data-status={props.statusChip}>
              {props.statusChip}
            </span>
          )}
          {props.personalStatus && <p className="plp-m-subheading">{props.personalStatus}</p>}
          {props.action && (
            <a href={props.action.href} className="plp-m-btn plp-m-btn--fixed">
              {props.action.label}
            </a>
          )}
        </div>
      )}
    </section>
  );
}
