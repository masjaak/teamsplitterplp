import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { CheckCircle } from "@phosphor-icons/react/ssr";

export function ProfileBadgesSection({ clerkUserId }: { clerkUserId: string }) {
  const badges = useQuery(anyApi.player_badges.getMyBadges, {
    clerkUserId,
  }) as
    | Array<{
        _id: string;
        label: string;
        tier: string;
        season: number | null;
        createdAt: number;
      }>
    | undefined;

  if (!badges || badges.length === 0) return null;

  // Extension: badges have no Pen frame; shown as a plain list under the folio.
  return (
    <section className="plp-m-section">
      <h2 className="plp-m-section-title">Badges</h2>
      <p className="plp-m-body-secondary">Achievement yang lu raih dari turney komunitas.</p>
      <ul className="plp-m-list">
        {badges.map((badge) => (
          <li key={badge._id} className="plp-m-list-row">
            <span className="plp-m-list-meta">
              {badge.tier}
              {badge.season ? ` · Season ${badge.season}` : ""}
            </span>
            <span className="plp-m-subheading">{badge.label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

type LinkStatus =
  | { state: "manual_profile" }
  | { state: "already_linked"; linkedRow: SafeRowView }
  | { state: "pending_claim" }
  | { state: "claim_rejected" }
  | { state: "auto_link_available" }
  | { state: "claim_candidates" };

type SafeRowView = {
  displayName: string | null;
  plpUsername: string | null;
  mlbbNickname: string | null;
  mlbbId: string | null;
  role: string | null;
  rank: string | null;
  status: string;
};

export function MemberLinkCard({
  clerkUserId,
  email,
  username,
}: {
  clerkUserId: string;
  email?: string;
  username?: string;
}) {
  const status = useQuery(anyApi.memberLink.getMyMemberLinkStatus, {
    clerkUserId,
    email,
    username,
  }) as LinkStatus | undefined;

  if (status === undefined) return null;

  // Pen EyAD7 "Cek data member" tertiary action; linked/pending states are plain status lines.
  if (status.state === "already_linked") {
    const mlbbId = status.linkedRow.mlbbId?.trim();
    return (
      <div className="plp-m-section plp-m-section--tight">
        <p className="plp-m-folio-status plp-m-status-ok">
          <CheckCircle size={20} aria-hidden />
          Data Member Tersambung{mlbbId ? ` · ID MLBB ${mlbbId}` : ""}
        </p>
        <Link to="/members" className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed">
          Lihat detail database
        </Link>
      </div>
    );
  }

  if (status.state === "pending_claim") {
    return <p className="plp-m-slide-meta">Klaim data member sedang dicek admin.</p>;
  }

  return (
    <Link to="/complete-profile" className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed">
      Cek data member
    </Link>
  );
}
