// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TournamentMemberBracketSection } from "./TournamentMemberBracketSection";

afterEach(cleanup);

// Event Hub shows standings for the selected stage (group pools, round robin) from the same
// published projection as the bracket.
describe("Event Hub standings", () => {
  it("renders the selected stage's standings with group", () => {
    render(
      <TournamentMemberBracketSection
        data={
          {
            state: "published",
            tournament: {
              _id: "t",
              name: "Squad Clash",
              status: "ongoing",
              participantMode: "team",
              activeStageId: "s1",
            },
            stages: [
              { _id: "s1", order: 1, type: "round_robin", name: "Group Stage", status: "active" },
            ],
            participants: [],
            matches: [],
            standings: [
              {
                stageId: "s1",
                participantId: "p1",
                displayName: "Squad Alpha",
                group: "A",
                rank: 1,
                played: 3,
                wins: 3,
                losses: 0,
                points: 9,
                scoreDiff: 3,
              },
            ],
          } as never
        }
      />,
    );
    const table = screen.getByRole("region", { name: "Klasemen Group Stage" });
    expect(table.textContent).toContain("Squad Alpha");
    expect(table.textContent).toContain("A");
  });
});
