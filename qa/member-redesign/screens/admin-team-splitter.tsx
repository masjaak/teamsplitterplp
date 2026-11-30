import { TeamDraftBoard } from "@/features/admin/tournaments/participants/TeamDraftBoard";
import "@/features/admin/shared/shell/adminDesign.css";
import type { Screen } from "../main";

// Synthetic preview (shape of the participants tab team preview). Harness only.
const player = (id: string, rank: string, role: string) => ({
  playerId: id,
  nickname: `Pemain ${id}`,
  displayName: `Pemain ${id}`,
  rank,
  rankStars: 0,
  assignedRole: role,
  fallbackUsed: false,
});
const roles = ["Tank", "Jungler", "Mid", "Gold", "EXP"];
const preview = {
  teamCount: 2,
  teams: [1, 2].map((teamIndex) => ({
    teamIndex,
    teamName: `Team ${teamIndex}`,
    players: roles.map((role, index) => player(`${teamIndex}${index + 1}`, "Mythic", role)),
  })),
} as never;

function Splitter() {
  return (
    <main className="plp-admin min-h-screen bg-[var(--surface-frame)] p-4 text-[var(--ink)] md:p-8">
      <TeamDraftBoard
        preview={preview}
        teamSize={5}
        busy={false}
        onSave={async () => {}}
        onPublish={async () => {}}
      />
    </main>
  );
}

export const screens: Screen[] = [
  { path: "/admin-team-splitter", component: Splitter, states: ["verified"], bare: true },
];
