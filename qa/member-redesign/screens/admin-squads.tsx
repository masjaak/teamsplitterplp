import { TournamentSquadReviewPanel } from "@/features/admin/tournaments/participants/TournamentSquadReviewPanel";
import "@/features/admin/shared/shell/adminDesign.css";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

fixtures["tournamentSquads:listAdmin"] = {
  capacity: 8,
  approvedCount: 0,
  canReview: true,
  pendingReviewCount: 1,
  awaitingMembersCount: 1,
  squads: ["draft", "pending", "held", "approved", "rejected"].map((status, n) => ({
    _id: `s${n}`,
    name: `Fixture Squad ${n + 1}`,
    status,
    logoUrl: null,
    captain: { _id: `p${n}`, ingameNickname: `Kapten ${n + 1}` },
    players: Array.from({ length: 5 }, (_, i) => ({
      _id: `${n}-${i}`,
      ingameNickname: `Pemain ${i + 1}`,
    })),
    substitutes: [],
    disputedCount: 0,
    submittedAt: 0,
    group: null,
    consentModel: "invitation",
    readiness: { accepted: status === "draft" ? 1 : 5, total: 5, ready: status !== "draft" },
    invitations: Array.from({ length: 5 }, (_, i) => ({
      profileId: `${n}-${i}`,
      role: "player",
      status: status === "draft" && i > 0 ? "pending" : "accepted",
    })),
  })),
};

function Squads() {
  return (
    <main className="plp-admin min-h-screen bg-[var(--surface-frame)] p-4 text-[var(--ink)] md:p-8">
      <TournamentSquadReviewPanel tournamentId="fixture" />
    </main>
  );
}

export const screens: Screen[] = [{ path: "/admin-squad-review", component: Squads, bare: true }];
