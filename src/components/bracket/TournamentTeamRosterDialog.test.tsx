// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BracketBoardView } from "./BracketBoardView";
import { TournamentTeamRosterDialog } from "./TournamentTeamRosterDialog";

afterEach(cleanup);

describe("canonical bracket team roster", () => {
  it("opens a roster by stable participant ID when bracket names collide", () => {
    const onParticipantClick = vi.fn();
    const identity = {
      key: "shared-name-a",
      name: "Same Team",
      code: "STA",
      accent: "#123456",
      logoSrc: "/team-logos/a.png",
    };

    render(
      <BracketBoardView
        matches={[
          {
            _id: "match-1",
            bracketId: "stage-1",
            roomCode: "",
            round: 1,
            matchNumber: 1,
            teamAName: "Same Team",
            teamBName: "Same Team",
            teamAParticipantId: "team-participant-a",
            teamBParticipantId: "team-participant-b",
            teamAIdentity: identity,
            teamBIdentity: { ...identity, key: "shared-name-b", code: "STB" },
            status: "Upcoming",
            createdAt: 0,
            updatedAt: 0,
          },
        ]}
        players={[]}
        mode="public"
        onParticipantClick={onParticipantClick}
      />,
    );

    fireEvent.click(screen.getAllByRole("button")[0]);

    expect(onParticipantClick).toHaveBeenCalledWith("team-participant-a");
  });

  it("shows the approved roster snapshot with rank stars and assigned roles", () => {
    render(
      <TournamentTeamRosterDialog
        team={{
          participantId: "team-1",
          name: "Same Team",
          teamIdentity: {
            key: "same-team",
            name: "Same Team",
            code: "ST",
            accent: "#123456",
            logoSrc: "/team-logos/same-team.png",
          },
          roster: [
            {
              playerId: "player-1",
              displayName: "A Player",
              nickname: "PakJungler",
              primaryRole: "Jungler",
              secondaryRole: "Roamer",
              rank: "Mythical Immortal",
              rankStars: 123,
              assignedRole: "Roamer",
              fallbackUsed: true,
            },
          ],
        }}
        open
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.getByRole("dialog", { name: "Same Team" })).toBeTruthy();
    expect(screen.getByText("PakJungler")).toBeTruthy();
    expect(screen.getByText("Mythical Immortal · 123 stars")).toBeTruthy();
    expect(screen.getByText("Roamer · alternatif")).toBeTruthy();
  });
});
