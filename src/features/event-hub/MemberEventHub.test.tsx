// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { MySquad } from "@/features/tournament-participation/SquadRegistrationForm";
import type {
  MemberTournamentBracket,
  TournamentParticipationView,
} from "@/features/tournament-participation/types";
import type { EventHubContext, EventHubRecord } from "./eventHubContext";
import { MemberEventHub } from "./MemberEventHub";

afterEach(cleanup);

const bracket = (status = "ongoing"): MemberTournamentBracket => ({
  state: "published",
  room: { timezoneLabel: "WIB" },
  tournament: { _id: "t1", name: "Squad Clash", status, participantMode: "team" },
  stages: [{ _id: "g", order: 1, type: "round_robin", name: "Group Stage", status: "active" }],
  participants: [
    {
      _id: "p-me",
      displayName: "Kopi Susu",
      avatarUrl: "/kopi.png",
      group: "A",
      qualifyingRank: 1,
    },
    { _id: "p-teh", displayName: "Teh Manis", group: "A" },
  ],
  matches: [
    {
      _id: "m1",
      stageId: "g",
      matchKey: "1",
      group: "A",
      round: 1,
      matchNumber: 1,
      status: "finished",
      participantAId: "p-me",
      participantBId: "p-teh",
      scoreA: 2,
      scoreB: 1,
      winnerParticipantId: "p-me",
      bestOf: 3,
    },
    {
      _id: "m2",
      stageId: "g",
      matchKey: "2",
      group: "A",
      round: 2,
      matchNumber: 1,
      status: "scheduled",
      participantAId: "p-teh",
      participantBId: "p-me",
      bestOf: 3,
      scheduledAt: Date.UTC(2026, 5, 6, 14),
    },
  ],
  standings: [
    {
      stageId: "g",
      participantId: "p-me",
      displayName: "Kopi Susu",
      group: "A",
      rank: 1,
      played: 1,
      wins: 1,
      losses: 0,
      points: 3,
      scoreDiff: 1,
    },
  ],
});

const record = (over: Partial<EventHubRecord> = {}): EventHubRecord => ({
  tournamentId: "t1",
  published: true,
  myParticipantId: "p-me",
  championParticipantId: null,
  squadRosters: [
    {
      participantId: "p-me",
      name: "Kopi Susu",
      logoUrl: "/kopi.png",
      picName: "Nick Kapten",
      players: ["Nick A", "Nick B"],
      substitutes: ["Nick C"],
    },
    {
      participantId: "p-teh",
      name: "Teh Manis",
      logoUrl: null,
      picName: "Nick Teh",
      players: ["Nick D"],
      substitutes: [],
    },
  ],
  ...over,
});

const context = (over: Partial<EventHubContext> = {}): EventHubContext => ({
  state: "ongoing",
  participationType: "main_player",
  myParticipantId: "p-me",
  action: null,
  showRegistrationPanel: false,
  ...over,
});

const member = (id: string) => ({ _id: id, ingameNickname: `Nick ${id}` });
const mySquad: MySquad = {
  eligible: true,
  myProfileId: "A",
  rules: { activePlayers: 2, maxSubstitutes: 1 },
  capacity: 8,
  approvedCount: 2,
  canEdit: false,
  invitations: [],
  squad: {
    _id: "sq",
    name: "Kopi Susu",
    status: "approved",
    consentModel: "invitation",
    readiness: { accepted: 3, pending: 0, rejected: 0, expired: 0, total: 3, ready: true },
    invitations: [],
    logoUrl: "/kopi.png",
    logoStorageId: "x",
    captain: member("Kapten"),
    players: [member("A"), member("B")],
    substitutes: [member("C")],
    disputedCount: 0,
    isCaptain: false,
  },
};

describe("MemberEventHub", () => {
  it("renders nothing before the bracket is published", () => {
    const { container } = render(
      <MemberEventHub
        context={context({ state: "approved_participant", myParticipantId: null })}
        hub={record({ published: false, myParticipantId: null, squadRosters: [] })}
        bracket={null}
        squad={mySquad}
      />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("ongoing squad member sees My Squad, own matches and published rosters", () => {
    render(
      <MemberEventHub context={context()} hub={record()} bracket={bracket()} squad={mySquad} />,
    );
    const mine = screen.getByRole("region", { name: "Squad Kamu" });
    const card = within(mine).getByRole("article", { name: "Squad Kopi Susu" });
    expect(within(card).getByText("Tim Kamu")).toBeTruthy();
    expect(within(card).getByText("Pemain Utama", { selector: "dd" })).toBeTruthy();
    expect(within(card).getByText("Disetujui")).toBeTruthy();
    expect(within(card).getByText("3 dari 3 terkonfirmasi")).toBeTruthy();
    expect(within(card).getByText("Peringkat 1 · 3 poin")).toBeTruthy();
    expect(within(card).getByText("Lolos ke babak berikutnya")).toBeTruthy();
    expect(within(card).getByText(/^vs Teh Manis · Sabtu, 6 Jun · 21.00 WIB$/)).toBeTruthy();

    const schedule = screen.getByRole("region", { name: "Match Kamu" });
    expect(schedule.id).toBe("event-schedule");
    expect(within(schedule).getAllByRole("article")).toHaveLength(2);

    const rosters = screen.getByRole("region", { name: "Roster terbit" });
    expect(
      within(rosters)
        .getAllByRole("article")
        .map((node) => node.getAttribute("aria-label")),
    ).toEqual(["Squad Kopi Susu", "Squad Teh Manis"]);
    expect(screen.queryByRole("region", { name: "Juara" })).toBeNull();
  });

  it("spectators see published rosters but no personal sections", () => {
    render(
      <MemberEventHub
        context={context({
          state: "non_participant",
          participationType: null,
          myParticipantId: null,
        })}
        hub={record({ myParticipantId: null })}
        bracket={bracket()}
      />,
    );
    expect(screen.queryByRole("region", { name: "Squad Kamu" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Match Kamu" })).toBeNull();
    expect(screen.getByRole("region", { name: "Roster terbit" })).toBeTruthy();
    expect(screen.queryByText("Tim Kamu")).toBeNull();
  });

  it("completed tournament shows the champion and the member's final result", () => {
    render(
      <MemberEventHub
        context={context({ state: "completed" })}
        hub={record({ championParticipantId: "p-me" })}
        bracket={bracket("completed")}
        squad={mySquad}
      />,
    );
    const result = screen.getByRole("region", { name: "Juara" });
    expect(result.id).toBe("event-result");
    expect(within(result).getByText("Kopi Susu")).toBeTruthy();
    const card = within(screen.getByRole("region", { name: "Squad Kamu" })).getByRole("article");
    expect(within(card).getByText("Juara", { selector: "dd" })).toBeTruthy();
  });

  it("completed tournament without a recorded champion says so", () => {
    render(
      <MemberEventHub
        context={context({ state: "completed" })}
        hub={record()}
        bracket={bracket("completed")}
        squad={mySquad}
      />,
    );
    const result = screen.getByRole("region", { name: "Juara" });
    expect(within(result).getByText("Juara belum diumumkan.")).toBeTruthy();
  });

  it("solo team member gets a player card with team, role and captain flag", () => {
    const solo: TournamentParticipationView = {
      isLoggedIn: true,
      memberProfile: {
        whatsappName: "x",
        ingameNickname: "Nick Solo",
        mainRole: "Mid",
        currentRank: "Epic",
      },
      participant: { isValid: true },
      preferredTeammates: [],
      assignedTeam: "Kopi Susu",
      team: {
        tournamentId: "t1",
        roomId: "r",
        teamId: "p-me",
        teamName: "Kopi Susu",
        rosterCount: 1,
        teamSize: 5,
        rosterReady: false,
        roster: [
          {
            displayName: "Nick Solo",
            isCurrentMember: true,
            isCaptain: true,
            assignedRole: "Gold",
          },
        ],
      },
      tournamentMode: "team",
      participationMode: "solo",
      status: "assigned",
      canEdit: false,
      canLeave: false,
    };
    render(
      <MemberEventHub
        context={context({ participationType: "team_member" })}
        hub={record({ squadRosters: [] })}
        bracket={bracket()}
        solo={solo}
      />,
    );
    const mine = screen.getByRole("region", { name: "Team Kamu" });
    const card = within(mine).getByRole("article", { name: "Player Nick Solo" });
    expect(within(card).getByText("Kapten")).toBeTruthy();
    expect(within(card).getByText("Kopi Susu")).toBeTruthy();
    expect(within(card).getByText("Gold")).toBeTruthy();
    expect(within(card).getByText("1 main · 1 menang · 0 kalah")).toBeTruthy();
  });
});

describe("MemberEventHub confirmation provenance", () => {
  it("labels Admin confirmation without claiming member acceptance", () => {
    if (!mySquad.eligible || !mySquad.squad) throw new Error("fixture requires squad");
    const squad = {
      ...mySquad,
      squad: {
        ...mySquad.squad,
        invitations: [
          {
            profileId: "A",
            role: "player" as const,
            status: "accepted" as const,
            confirmationSource: "admin" as const,
            expiresAt: 1000,
            displayName: "Nick A",
          },
        ],
      },
    };
    render(
      <MemberEventHub
        context={context({ confirmationSource: "admin", invitationStatus: "accepted" })}
        hub={record()}
        bracket={bracket()}
        squad={squad}
      />,
    );
    const mine = screen.getByRole("region", { name: "Squad Kamu" });
    expect(within(mine).getByText("3 dari 3 terkonfirmasi · 1 dikonfirmasi Admin")).toBeTruthy();
    expect(within(mine).queryByText(/3 dari 3 menerima/)).toBeNull();
  });
});
