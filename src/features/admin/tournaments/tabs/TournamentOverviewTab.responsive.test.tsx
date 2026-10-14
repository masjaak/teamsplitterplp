import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { formatRoomSchedule } from "@/lib/roomTime";
import type { TournamentData } from "../model/types";
import { TournamentOverviewTab } from "./TournamentOverviewTab";

function overviewData() {
  return {
    tournament: {
      _id: "tournament-1",
      name: "PLP Community Cup",
      participantMode: "team",
      status: "ongoing",
      activeStageId: "stage-1",
    },
    room: {
      _id: "room-1",
      roomCode: "plp-cup",
      title: "PLP Community Cup",
      status: "Open",
      maxPlayers: 160,
      registrationDeadline: "2026-10-20T12:00:00Z",
      registrationDeadlineAt: "2026-10-20T12:00:00Z",
      matchTime: "20:00",
      matchAt: "2026-10-21T13:00:00Z",
      timezoneLabel: "WIB",
    },
    registration: { state: "open" },
    participants: [],
    matches: [],
    stages: [{ _id: "stage-1", name: "Double Elimination" }],
    startReadiness: { blockers: [], warnings: [] },
    teamReadiness: {
      eligibleParticipantCount: 160,
      requiredTeamSize: 5,
      selectedTeamCount: 32,
      completeTeamCount: 32,
      expectedCompleteTeamCount: 32,
      incompleteTeamCount: 0,
      unassignedEligibleCount: 0,
      canGenerateBracket: true,
      blockers: [],
    },
  } as unknown as TournamentData;
}

describe("TournamentOverviewTab responsive presentation", () => {
  it("keeps readiness in the normal grid flow below the desktop two-column layout", () => {
    const html = renderToStaticMarkup(<TournamentOverviewTab data={overviewData()} />);

    expect(html).toContain("xl:col-span-2");
    expect(html).not.toContain('class="col-span-2 rounded-2xl');
  });

  it("formats deadline and event timestamps in the event timezone", () => {
    const html = renderToStaticMarkup(<TournamentOverviewTab data={overviewData()} />);

    expect(html).toContain(formatRoomSchedule("2026-10-20T12:00:00Z", "WIB"));
    expect(html).toContain(formatRoomSchedule("2026-10-21T13:00:00Z", "WIB"));
    expect(html).not.toContain("2026-10-20T12:00:00Z");
    expect(html).not.toContain("2026-10-21T13:00:00Z");
  });
});
