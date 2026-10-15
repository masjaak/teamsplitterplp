// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Participant, Stage } from "../../model/types";
import { TournamentGroupReview } from "./TournamentGroupReview";

afterEach(cleanup);

describe("Tournament group review controls", () => {
  it("renders group assignment with the PLP custom select", () => {
    const participants: Participant[] = [
      { _id: "team-1", displayName: "Ronda Midlane", status: "selected" },
    ];
    const stage: Stage = {
      _id: "stage-1",
      order: 1,
      type: "round_robin",
      name: "Groups",
      status: "configured",
      config: { groupCount: 2, bestOf: 1, pointsWin: 3, pointsLoss: 0, balanced: true },
    };

    render(
      <TournamentGroupReview
        participants={participants}
        stage={stage}
        groups={[
          { name: "A", participantIds: ["team-1"] },
          { name: "B", participantIds: [] },
        ]}
        assignmentLabel="Auto seeding"
        locked={false}
        busy={false}
        onMove={vi.fn()}
      />,
    );

    expect(screen.getByRole("combobox", { name: "Group Ronda Midlane" }).tagName).toBe("BUTTON");
  });
});
