import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";

type PendingInvitation = {
  squadId: string;
  squadName: string;
  role: string;
  expiresAt: number;
  eventName: string;
  roomCode: string;
};

/** Open squad invitations; hidden when there are none. Accept/Reject lives on the event page. */
export function HomeSquadInvitations() {
  const invitations = useQuery(anyApi.tournamentSquads.listMyPendingInvitations, {}) as
    PendingInvitation[] | undefined;
  if (!invitations?.length) return null;
  return (
    <section className="plp-m-section">
      <h2 className="plp-m-section-title">Undangan Squad</h2>
      <ul className="plp-m-list">
        {invitations.map((invite) => (
          <li key={invite.squadId}>
            <Link
              to="/room/$roomCode"
              params={{ roomCode: invite.roomCode }}
              className="plp-m-list-row plp-m-list-row--link"
            >
              <span className="plp-m-list-meta">
                {invite.role === "substitute" ? "Pemain Cadangan" : "Pemain Utama"} · berlaku sampai{" "}
                {new Date(invite.expiresAt).toLocaleString("id-ID", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
              <span className="plp-m-subheading">{invite.squadName}</span>
              <span className="plp-m-body-secondary">{invite.eventName} · Terima atau tolak</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
