// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TournamentData } from "./model/types";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    search,
    children,
    ...props
  }: {
    to: string;
    params?: { tournamentId?: string };
    search?: { tab?: string };
    children: React.ReactNode;
  }) => {
    const path = to.replace("$tournamentId", params?.tournamentId ?? "");
    const href = search?.tab ? `${path}?tab=${search.tab}` : path;
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  },
}));

import { TournamentReadinessRail } from "./TournamentReadinessRail";
import { getNextTournamentAction } from "./TournamentReadinessModel";
import { getNextLifecycleAction } from "./components/lifecycle-actions";
import { TournamentWorkspaceNavigation } from "./TournamentWorkspaceNavigation";

function makeData(
  overrides: {
    tournament?: Partial<TournamentData["tournament"]>;
    room?: Partial<TournamentData["room"]>;
    registration?: Partial<TournamentData["registration"]>;
    playerCandidates?: TournamentData["playerCandidates"];
    waitlistCandidates?: TournamentData["waitlistCandidates"];
    stages?: TournamentData["stages"];
  } = {},
): TournamentData {
  return {
    tournament: {
      _id: "t-event",
      name: "PLP Community Cup",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "round_robin_to_double",
      status: "registration_closed",
      revision: 1,
      registrationPolicy: "solo_v2",
      rosterStatus: "pending",
      ...overrides.tournament,
    },
    room: {
      _id: "room-event",
      roomCode: "plp-cup",
      title: "PLP Community Cup",
      status: "Closed",
      maxPlayers: 10,
      registrationDeadline: "2026-10-20",
      matchTime: "20:00",
      closedMessage: "Pendaftaran ditutup",
      createdAt: 1,
      updatedAt: 1,
      ...overrides.room,
    },
    participants: [],
    stages: overrides.stages ?? [],
    matches: [],
    standings: [],
    activity: [],
    playerCandidates:
      overrides.playerCandidates ??
      Array.from({ length: 9 }, (_, index) => ({
        _id: `main-${index}`,
        name: `Member ${index}`,
        nickname: `Member ${index}`,
        mainRole: "Mid Laner",
        secondaryRole: "Roamer",
        rank: "Epic",
        status: "Ready",
        isValid: true,
        eligible: true,
        tournamentRegistrationState: "main" as const,
      })),
    waitlistCandidates: overrides.waitlistCandidates ?? [
      {
        _id: "waitlist-1",
        name: "Waitlist Member",
        nickname: "Waitlist Member",
        mainRole: "Gold Laner",
        secondaryRole: "Roamer",
        rank: "Epic",
        status: "waitlist",
        isValid: true,
        eligible: true,
        tournamentRegistrationState: "waitlist",
      },
    ],
    teamCandidates: [],
    registration: {
      state: "closed",
      ...overrides.registration,
    },
    startReadiness: {
      canStart: false,
      blockers: [],
      warnings: [],
      tournamentState: "registration_closed",
      firstStageState: "draft",
      participantCount: 0,
      matchCount: 0,
      playableMatchCount: 0,
      requiresConfirmation: false,
    },
  };
}

function mainPlayers(count: number): TournamentData["playerCandidates"] {
  return Array.from({ length: count }, (_, index) => ({
    _id: `main-${index}`,
    name: `Member ${index}`,
    nickname: `Member ${index}`,
    mainRole: "Mid Laner",
    secondaryRole: "Roamer",
    rank: "Epic",
    status: "Ready",
    isValid: true,
    eligible: true,
    tournamentRegistrationState: "main" as const,
  }));
}

afterEach(cleanup);

describe("Tournament Management V2 workspaces", () => {
  it("does not offer Ready before the roster and first stage are ready", () => {
    const data = makeData({
      tournament: { status: "registration_closed", rosterStatus: "pending" },
    });
    data.stages = [
      {
        _id: "stage-1",
        order: 1,
        type: "single_elimination",
        name: "Main",
        status: "configured",
        config: { groupCount: 1, bestOf: 1, pointsWin: 3, pointsLoss: 0 },
        participantIds: [],
      },
    ];

    expect(getNextLifecycleAction(data)).toBeNull();
  });

  it("offers Ready when a locked roster and generated stage are valid", () => {
    const data = makeData({
      tournament: { status: "registration_closed", rosterStatus: "locked" },
    });
    data.participants = [
      { _id: "p1", status: "selected", sourceType: "team", displayName: "Team 1" },
      { _id: "p2", status: "selected", sourceType: "team", displayName: "Team 2" },
    ] as TournamentData["participants"];
    data.stages = [
      {
        _id: "stage-1",
        order: 1,
        type: "single_elimination",
        name: "Main",
        status: "ready",
        config: { groupCount: 1, bestOf: 1, pointsWin: 3, pointsLoss: 0 },
        participantIds: ["p1", "p2"],
      },
    ];

    expect(getNextLifecycleAction(data)?.event).toBe("mark_ready");
    data.stages[0].status = "published";
    expect(getNextLifecycleAction(data)?.event).toBe("mark_ready");
  });

  it("keeps old activity deep links in the lifecycle workspace and preserves search routes", () => {
    render(<TournamentWorkspaceNavigation tournamentId="t-event" currentTab="activity" />);

    expect(
      screen.getByRole("link", { name: "Lifecycle & riwayat" }).getAttribute("aria-current"),
    ).toBe("page");
    expect(screen.getByRole("link", { name: "Peserta & waiting list" }).getAttribute("href")).toBe(
      "/admin/tournaments/t-event?tab=participants",
    );
    expect(screen.getByRole("link", { name: "Bracket Match" }).getAttribute("href")).toBe(
      "/admin/bracket-match",
    );
  });

  it("keeps waiting-list applicants out of the eligible main quota", () => {
    const action = getNextTournamentAction(
      makeData({
        playerCandidates: mainPlayers(9),
        waitlistCandidates: [
          {
            _id: "waitlist-1",
            name: "Waitlist Member",
            nickname: "Waitlist Member",
            mainRole: "Gold Laner",
            secondaryRole: "Roamer",
            rank: "Epic",
            status: "waitlist",
            isValid: true,
            eligible: true,
            tournamentRegistrationState: "waitlist",
          },
        ],
      }),
    );

    expect(action).toMatchObject({ tab: "participants", label: "Lengkapi kuota utama" });
  });

  it("moves a full 5v5 event to team preview, then format, then Bracket Match", () => {
    const full = makeData({ playerCandidates: mainPlayers(10) });
    expect(getNextTournamentAction(full)).toMatchObject({
      tab: "participants",
      label: "Pratinjau tim seimbang",
    });

    const locked = makeData({
      tournament: { rosterStatus: "locked" },
      stages: [
        {
          _id: "stage-1",
          order: 1,
          type: "round_robin",
          name: "Group Stage",
          status: "draft",
          config: { groupCount: 1, bestOf: 1, pointsWin: 3, pointsLoss: 0 },
        },
      ],
    });
    expect(getNextTournamentAction(locked)).toMatchObject({ tab: "format" });

    const ongoing = makeData({
      tournament: { rosterStatus: "locked", status: "ongoing" },
      stages: [
        {
          _id: "stage-1",
          order: 1,
          type: "round_robin",
          name: "Group Stage",
          status: "active",
          config: { groupCount: 1, bestOf: 1, pointsWin: 3, pointsLoss: 0 },
        },
      ],
    });
    expect(getNextTournamentAction(ongoing)).toMatchObject({
      tab: "matches",
      label: "Buka Bracket Match",
    });
  });

  it("sends completed and archived events to history", () => {
    expect(
      getNextTournamentAction(makeData({ tournament: { status: "completed" } })),
    ).toMatchObject({ tab: "activity" });
    expect(getNextTournamentAction(makeData({ tournament: { status: "archived" } }))).toMatchObject(
      { tab: "activity" },
    );
  });

  it("shows readiness from live event data and links the next valid workspace", () => {
    render(<TournamentReadinessRail data={makeData()} />);

    expect(screen.getByText("9 / 10 eligible players")).toBeTruthy();
    expect(screen.getByText("1 waiting-list applicant")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Lengkapi kuota utama" }).getAttribute("href")).toBe(
      "/admin/tournaments/t-event?tab=participants",
    );
  });
});
