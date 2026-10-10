// @vitest-environment happy-dom
import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ tournaments: [] as unknown[] }));
vi.mock("convex/react", () => ({ useQuery: () => state.tournaments }));
vi.mock("@clerk/tanstack-react-start", () => ({
  useUser: () => ({ user: { id: "fixture" }, isLoaded: true }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
import { ProfileActiveTournaments } from "@/features/tournament-participation/ProfileActiveTournaments";
import { TournamentParticipantList } from "@/features/admin/tournaments/participants/TournamentParticipantList";

function text(markup: string) {
  const root = document.createElement("div");
  root.innerHTML = markup;
  return root.textContent;
}

describe("populated assigned-role displays", () => {
  it.each(["Jungler", null])(
    "renders profile team role %s from the tournament snapshot",
    (assignedRole) => {
      state.tournaments = [
        {
          tournamentId: "fixture-tournament",
          tournamentName: "Fixture Cup",
          tournamentStatus: "ongoing",
          roomCode: "fixture",
          roomTitle: "Fixture Room",
          participantMode: "team",
          participationMode: "solo",
          registrationStatus: "closed",
          teamAssignmentState: "assigned",
          team: { teamName: "Fixture Team", assignedRole, catalogIdentity: null },
        },
      ];
      const content = text(renderToStaticMarkup(<ProfileActiveTournaments />));
      expect(content).toContain("Fixture Team");
      expect(content).toContain(`Role: ${assignedRole ?? "Belum tersedia"}`);
    },
  );
  it("renders the no-active-participation state", () => {
    state.tournaments = [];
    expect(text(renderToStaticMarkup(<ProfileActiveTournaments />))).toContain(
      "Belum ada turnamen aktif.",
    );
  });
  it.each(["Jungler", null])(
    "shows admin assigned role %s independently of preferences",
    (assignedRole) => {
      type Props = ComponentProps<typeof TournamentParticipantList>;
      const row: Props["rows"][number] = {
        key: "fixture-team",
        name: "Fixture Team",
        nickname: "Fixture Team",
        primaryRole: "Midlaner",
        secondaryRole: "Roamer",
        rank: "Mythic",
        registrationStatus: "registered",
        eligible: true,
        memberCount: 1,
        roster: [
          {
            displayName: "Fixture Member",
            nickname: "Fixture",
            assignedRole,
            primaryRole: "Midlaner",
            secondaryRole: "Roamer",
            rank: "Mythic",
          },
        ],
      };
      const data = { tournament: { teamSize: 5 } } as Props["data"];
      const content = text(
        renderToStaticMarkup(
          <TournamentParticipantList
            data={data}
            rows={[row]}
            participantMode="team"
            hasGeneratedTeams
            teamReview
            selected={new Set([row.key])}
            participantBySource={new Map()}
            expandedTeams={new Set([row.key])}
            toggle={() => {}}
            setExpandedTeams={() => {}}
          />,
        ),
      );
      expect(content).toContain(`Role tim: ${assignedRole ?? "Belum tersedia"}`);
      expect(content).toContain("Main: Midlaner");
    },
  );
});
