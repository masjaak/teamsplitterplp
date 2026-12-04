// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TournamentMemberBracketSection } from "./TournamentMemberBracketSection";

afterEach(cleanup);

// Event Hub shows standings for the selected stage (group pools, round robin) from the same
// published projection as the bracket.
describe("Event Hub standings", () => {
  it("moves and clears the LIVE frame on published Group Stage cards", () => {
    const base = { state: "published", tournament: { _id: "t", name: "Squad Clash", status: "ongoing", participantMode: "team", activeStageId: "s1" }, stages: [{ _id: "s1", order: 1, type: "round_robin", name: "Group Stage", status: "active" }], participants: [], standings: [] };
    const match = (id: string, matchNumber: number, broadcast: string) => ({ _id: id, stageId: "s1", matchKey: id, round: 1, matchNumber, status: "scheduled", broadcast });
    const view = render(<TournamentMemberBracketSection data={{ ...base, matches: [match("m1", 1, "live"), match("m2", 2, "off_stream")] } as never} />);
    expect(screen.getByText("LIVE").closest("article")?.className).toContain("ring-red-600");
    view.rerender(<TournamentMemberBracketSection data={{ ...base, matches: [match("m1", 1, "off_stream"), match("m2", 2, "live")] } as never} />);
    expect(screen.getByText("LIVE").closest("article")?.textContent).toContain("Match 2");
    view.rerender(<TournamentMemberBracketSection data={{ ...base, matches: [match("m1", 1, "unassigned"), match("m2", 2, "unassigned")] } as never} />);
    expect(screen.queryByText("LIVE")).toBeNull();
  });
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
