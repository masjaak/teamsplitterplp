import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { CheckCircle2 } from "lucide-react";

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

  return (
    <section className="soft-card mt-5 p-6 sm:p-7">
      <div className="flex items-center gap-2">
        <span className="text-base">🏆</span>
        <h2 className="text-base font-bold text-[var(--ink)]">Badges</h2>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
        Achievement yang lu raih dari turney komunitas.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {badges.map((badge) => {
          const tier = badge.tier as "legendary" | "champion" | "mvp";
          const chipClass = (() => {
            switch (tier) {
              case "legendary":
                return "bg-amber-100 text-amber-900 border-amber-300";
              case "champion":
                return "bg-violet-100 text-violet-900 border-violet-300";
              case "mvp":
                return "bg-emerald-100 text-emerald-900 border-emerald-300";
              default:
                return "bg-[var(--surface-frame)] text-[var(--ink)] border-[var(--line)]";
            }
          })();
          return (
            <span
              key={badge._id}
              className={
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold " +
                chipClass
              }
              title={`${badge.label}${badge.season ? ` (S${badge.season})` : ""}`}
            >
              <span className="text-[10px] font-bold tracking-wider uppercase opacity-70">
                {tier}
              </span>
              <span>{badge.label}</span>
            </span>
          );
        })}
      </div>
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

  if (status.state === "already_linked") {
    const mlbbId = status.linkedRow.mlbbId?.trim();
    return (
      <section className="soft-card mt-5 p-6 sm:p-7">
        <p className="eyebrow">Database Member</p>
        <h2 className="mt-1 flex items-center gap-2 text-base font-bold text-[var(--ink)]">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Data Member Tersambung
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
          Data lama PLP lu sudah nyambung ke akun ini.
        </p>
        <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
          <p className="text-sm font-semibold text-[var(--ink)]">
            {mlbbId ? "Tersambung via ID MLBB" : "Tersambung Database Member"}
          </p>
          {mlbbId && (
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">ID MLBB: {mlbbId}</p>
          )}
        </div>
        <Link to="/members" className="soft-button-secondary mt-4 inline-flex">
          Lihat detail database
        </Link>
      </section>
    );
  }

  if (status.state === "pending_claim") {
    return (
      <section className="soft-card mt-5 p-6 sm:p-7">
        <p className="eyebrow">Database Member</p>
        <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Klaim Sedang Dicek</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
          Klaim data member sedang dicek admin.
        </p>
      </section>
    );
  }

  return (
    <section className="soft-card mt-5 p-6 sm:p-7">
      <p className="eyebrow">Database Member</p>
      <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Data Member Belum Tersambung</h2>
      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
        Kalau lu sudah pernah masuk database PLP, coba sambungkan data lama.
      </p>
      <Link to="/complete-profile" className="soft-button-secondary mt-4 inline-flex">
        Cek Data Member
      </Link>
    </section>
  );
}
