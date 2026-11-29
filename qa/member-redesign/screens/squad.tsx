// Squad registration screens with synthetic fixtures (harness only, not authenticated E2E).
import { fixtures } from "../fixtures/convex-react";
import { SquadRegistrationCard } from "@/features/tournament-participation/SquadRegistrationCard";
import { TournamentSquadReviewPanel } from "@/features/admin/tournaments/participants/TournamentSquadReviewPanel";
import type { Screen } from "../main";

const logo = "/apple-touch-icon-v4.png";
const member = (n: number) => ({ _id: `m${n}`, ingameNickname: `Pemain${n}`, avatar: null });
const mode = new URLSearchParams(location.search).get("squad") ?? "form";
const base = {
  eligible: true,
  myProfileId: "m0",
  rules: { activePlayers: 5, maxSubstitutes: 2 },
  capacity: 8,
  approvedCount: 3,
  canEdit: true,
};
fixtures["tournamentSquads:getMine"] =
  mode === "pending"
    ? {
        ...base,
        squad: {
          _id: "s1",
          name: "Kopi Susu Esports",
          status: "pending",
          logoUrl: logo,
          logoStorageId: "x",
          captain: member(0),
          players: [0, 1, 2, 3, 4].map(member),
          substitutes: [member(5)],
          disputedCount: 0,
          isCaptain: true,
        },
      }
    : { ...base, squad: null };
fixtures["tournamentParticipation:listMemberPickerOptions"] = [1, 2, 3, 4, 5, 6].map((n) => ({
  ...member(n),
  mainRole: "Mid",
  currentRank: "Mythic",
  joinedThisTournament: false,
}));
const row = (id: string, name: string, status: string, group: string | null) => ({
  _id: id,
  name,
  status,
  logoUrl: logo,
  captain: member(0),
  players: [0, 1, 2, 3, 4].map(member),
  substitutes: [member(5)],
  disputedCount: id === "s3" ? 1 : 0,
  submittedAt: Date.UTC(2026, 10, 29, 12),
  group,
  rejectionReason: status === "rejected" ? "Logo tidak sesuai" : undefined,
});
fixtures["tournamentSquads:listAdmin"] = {
  capacity: 8,
  approvedCount: 2,
  canReview: true,
  squads: [
    row("s1", "Kopi Susu Esports", "approved", "A"),
    row("s2", "Teh Manis Gaming", "approved", "B"),
    row("s3", "Bajigur FC", "pending", null),
    row("s4", "Wedang Jahe", "rejected", null),
  ],
};

const Member = () => (
  <div style={{ padding: 16 }}>
    <SquadRegistrationCard roomId="r1" tournamentId="t1" />
  </div>
);
const Admin = () => (
  <main className="plp-admin min-h-screen bg-[var(--surface-frame)] p-8 text-[var(--ink)]">
    <TournamentSquadReviewPanel tournamentId="t1" />
  </main>
);

export const screens: Screen[] = [
  { path: "/squad", component: Member, states: ["verified"], label: "squad registration" },
  { path: "/admin-squads", component: Admin, states: ["verified"], label: "admin squad review", bare: true },
];
