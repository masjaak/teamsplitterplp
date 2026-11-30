import { describe, expect, it } from "vitest";
import type { MemberTournamentBracket } from "@/features/tournament-participation/types";
import {
  capacityLabel,
  HUB_STATUS_LABEL,
  matchStatusLabel,
  participantProgress,
  registrationModeLabel,
} from "./eventHubViewModel";

const bracket = (over: Partial<MemberTournamentBracket> = {}): MemberTournamentBracket => ({
  state: "published",
  tournament: { _id: "t", name: "Clash", status: "ongoing", participantMode: "team" },
  stages: [
    { _id: "g", order: 1, type: "round_robin", name: "Group", status: "completed" },
    { _id: "p", order: 2, type: "single_elimination", name: "Playoff", status: "active" },
  ],
  participants: [
    { _id: "me", displayName: "Kopi", group: "A", qualifyingRank: 1 },
    { _id: "x", displayName: "Teh", group: "A" },
    { _id: "y", displayName: "Susu", group: "B" },
  ],
  matches: [
    {
      _id: "m3",
      stageId: "p",
      matchKey: "p-2",
      round: 2,
      matchNumber: 1,
      status: "scheduled",
      participantAId: "me",
    },
    {
      _id: "m1",
      stageId: "g",
      matchKey: "g-1",
      round: 1,
      matchNumber: 1,
      status: "finished",
      participantAId: "me",
      participantBId: "x",
      scoreA: 2,
      scoreB: 0,
      winnerParticipantId: "me",
    },
    {
      _id: "m2",
      stageId: "p",
      matchKey: "p-1",
      round: 1,
      matchNumber: 1,
      status: "finished",
      participantAId: "y",
      participantBId: "me",
      scoreA: 1,
      scoreB: 2,
      winnerParticipantId: "me",
      scheduledAt: 10,
    },
    {
      _id: "m4",
      stageId: "p",
      matchKey: "p-x",
      round: 1,
      matchNumber: 2,
      status: "scheduled",
      participantAId: "x",
      participantBId: "y",
    },
  ],
  standings: [
    {
      stageId: "g",
      participantId: "me",
      displayName: "Kopi",
      group: "A",
      rank: 1,
      played: 1,
      wins: 1,
      losses: 0,
      points: 3,
      scoreDiff: 2,
    },
  ],
  ...over,
});

describe("participantProgress", () => {
  it("orders the member's matches by stage then round and finds the next one", () => {
    const progress = participantProgress(bracket(), "me", null);
    expect(progress.matches.map((match) => match._id)).toEqual(["m1", "m2", "m3"]);
    expect(progress.nextMatch?._id).toBe("m3");
    expect(progress).toMatchObject({ played: 2, wins: 2, losses: 0, group: "A", qualified: true });
    expect(progress.standing?.rank).toBe(1);
    expect(progress.finalResult).toBeNull();
  });

  it("reports champion and finished results only for completed tournaments", () => {
    const done = bracket({ tournament: { ...bracket().tournament, status: "completed" } });
    expect(participantProgress(done, "me", "me").finalResult).toBe("champion");
    expect(participantProgress(done, "x", "me").finalResult).toBe("finished");
    expect(participantProgress(bracket(), "me", "me").finalResult).toBeNull();
  });

  it("returns an empty progress for a missing or unknown participant", () => {
    for (const id of [null, "ghost"]) {
      const progress = participantProgress(bracket(), id, null);
      expect(progress.participant).toBeNull();
      expect(progress.matches).toEqual([]);
      expect(progress.nextMatch).toBeNull();
    }
  });

  it("does not offer a next match after elimination", () => {
    const progress = participantProgress(bracket(), "y", null);
    expect(progress.losses).toBe(1);
    expect(progress.nextMatch?._id).toBe("m4");
    const eliminated = participantProgress(
      bracket({ matches: bracket().matches.filter((match) => match._id !== "m4") }),
      "y",
      null,
    );
    expect(eliminated.nextMatch).toBeNull();
  });
});

describe("labels", () => {
  it("states capacity in the unit the event registers", () => {
    expect(
      capacityLabel({ registrationPolicy: "squad_v1", squadCapacity: 8, approvedSquads: 3 }, 0, 40),
    ).toBe("3 dari 8 squad disetujui");
    expect(capacityLabel({ registrationPolicy: "solo_v2" }, 12, 40)).toBe("12 dari 40 slot terisi");
    expect(capacityLabel(null, 5, 10)).toBe("5 dari 10 slot terisi");
  });

  it("names the registration mode", () => {
    expect(registrationModeLabel({ registrationPolicy: "squad_v1", participantMode: "team" })).toBe(
      "Squad",
    );
    expect(registrationModeLabel({ registrationPolicy: "solo_v2", participantMode: "team" })).toBe(
      "Solo, dibagi ke team",
    );
    expect(registrationModeLabel({ participantMode: "individual" })).toBe("Individual");
    expect(registrationModeLabel(null)).toBe("Mabar");
  });

  it("labels match statuses, unknown statuses fall back to the raw value", () => {
    expect(matchStatusLabel("finished")).toBe("Selesai");
    expect(matchStatusLabel("bye")).toBe("Bye");
    expect(matchStatusLabel("scheduled")).toBe("Akan datang");
    expect(matchStatusLabel("mystery")).toBe("mystery");
  });
});

describe("global squad review labels", () => {
  it("shows held and pending review without asking PIC to finalize", () => {
    expect(HUB_STATUS_LABEL.squad_held).toBe("Squad ditahan Admin.");
    expect(HUB_STATUS_LABEL.pending_admin_review).toBe("Menunggu persetujuan Admin.");
    expect(Object.values(HUB_STATUS_LABEL).join(" ")).not.toMatch(/finalisasi PIC/);
  });
});
