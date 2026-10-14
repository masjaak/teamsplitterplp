import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { renderRoundRobinBoard } from "./TournamentBracketBoard";

describe("Round Robin standings mobile view", () => {
  it("keeps every comparison statistic visible without a horizontal table scroll", () => {
    const board = renderRoundRobinBoard({
      bracket: {
        matches: [],
        participants: [{ participantId: "p1", displayName: "Ronda Midlane" }],
      },
      detail: {
        standings: [
          {
            stageId: "stage-1",
            participantId: "p1",
            displayName: "Ronda Midlane",
            rank: 1,
            group: "A",
            played: 3,
            wins: 2,
            losses: 1,
            points: 6,
            scoreDiff: 4,
          },
        ],
        room: { timezoneLabel: "WIB" },
      },
      activeStageId: "stage-1",
      activeStage: { type: "round_robin" },
      selectedTournament: { participantMode: "individual" },
      stageConfig: {},
    } as never);
    const html = renderToStaticMarkup(board);

    expect(html).toContain('aria-label="Mobile standings"');
    expect(html).toContain('class="mt-2 grid gap-2 sm:hidden"');
    expect(html).toContain("Ronda Midlane");
    expect(html).toContain("Points");
    expect(html).toContain("Diff");
    expect(html).toContain('<dd class="mt-1 font-semibold tabular-nums">4</dd>');
  });
});
