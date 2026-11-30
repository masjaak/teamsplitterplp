// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("./TeamDraftWorkspace", () => ({ TeamDraftWorkspace: () => <p>draft-board</p> }));
import { TournamentTeamReviewSection } from "./TournamentTeamReviewSection";
import type { TournamentData } from "../model/types";

afterEach(cleanup);

describe("V2 team generation review", () => {
  it("blocks team generation until the exact eligible-player quota is ready", () => {
    const data = {
      tournament: {
        _id: "t1",
        name: "Cup",
        participantMode: "team",
        teamSize: 5,
        formatPreset: "single_elimination",
        status: "registration_open",
        revision: 4,
      },
      room: {
        _id: "r1",
        roomCode: "cup",
        title: "Cup",
        status: "Open",
        maxPlayers: 10,
        registrationDeadline: "",
        matchTime: "",
        closedMessage: "",
        createdAt: 1,
        updatedAt: 1,
      },
      participants: [],
      stages: [],
      matches: [],
      standings: [],
      activity: [],
      playerCandidates: [],
      teamCandidates: [],
      registration: { state: "open" },
      startReadiness: {
        canStart: false,
        blockers: [],
        warnings: [],
        tournamentState: "registration_open",
        firstStageState: "draft",
        participantCount: 0,
        matchCount: 0,
        playableMatchCount: 0,
        requiresConfirmation: false,
      },
      teamReadiness: {
        canGenerateBracket: false,
        blockers: ["Kuota peserta utama harus tepat 10."],
        warnings: [],
        selectedTeamCount: 0,
        assignedUniqueParticipantCount: 0,
        completeTeamCount: 0,
        incompleteTeamCount: 0,
        eligibleParticipantCount: 9,
        unassignedEligibleCount: 9,
        unassignedMembers: [],
      },
    } as unknown as TournamentData;

    render(
      <TournamentTeamReviewSection
        data={data}
        participantMode="team"
        teamReview={false}
        hasGeneratedTeams={false}
        selectedTeamCount={0}
        rows={[]}
        canRegenerateTeams={false}
        saving={false}
        regenerateTeams={vi.fn()}
        generateTeams={vi.fn()}
        isV2
        rosterStatus="pending"
        generationPreview={null}
        previewLoading={false}
        approveGeneration={vi.fn()}
        cancelGenerationPreview={vi.fn()}
        onSwapPlayers={vi.fn()}
        onLockRoster={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Preview pembagian team" }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("opens the team draft board at exact closed quota before teams exist", () => {
    const data = {
      tournament: {
        _id: "t1",
        name: "Cup",
        participantMode: "team",
        teamSize: 5,
        formatPreset: "double_elimination",
        status: "registration_closed",
        revision: 4,
      },
      room: {
        _id: "r1",
        roomCode: "cup",
        title: "Cup",
        status: "Closed",
        maxPlayers: 10,
        registrationDeadline: "",
        matchTime: "",
        closedMessage: "",
        createdAt: 1,
        updatedAt: 1,
      },
      participants: [],
      stages: [],
      matches: [],
      standings: [],
      activity: [],
      playerCandidates: [],
      teamCandidates: [],
      registration: { state: "closed" },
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
      teamReadiness: {
        canGenerateBracket: false,
        blockers: ["Minimal 2 team terpilih."],
        warnings: [],
        selectedTeamIds: [],
        selectedTeamCount: 0,
        requiredTeamSize: 5,
        expectedCompleteTeamCount: 2,
        completeTeamCount: 0,
        incompleteTeamCount: 0,
        eligibleParticipantCount: 10,
        assignedUniqueParticipantCount: 0,
        unassignedEligibleCount: 10,
        rosterMemberTotal: 0,
        missingMemberSlots: 10,
        duplicateAssignmentCount: 0,
        duplicateIdentityCount: 0,
        rosterFingerprint: "empty-roster",
      },
    } as unknown as TournamentData;

    render(
      <TournamentTeamReviewSection
        data={data}
        participantMode="team"
        teamReview={false}
        hasGeneratedTeams={false}
        selectedTeamCount={0}
        rows={[]}
        canRegenerateTeams={false}
        saving={false}
        regenerateTeams={vi.fn()}
        generateTeams={vi.fn()}
        isV2
        rosterStatus="pending"
        generationPreview={null}
        previewLoading={false}
        approveGeneration={vi.fn()}
        cancelGenerationPreview={vi.fn()}
        onSwapPlayers={vi.fn()}
        onLockRoster={vi.fn()}
      />,
    );

    expect(screen.getByText("draft-board")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Preview pembagian team" })).toBeNull();
  });

  it("shows the server preview and requires explicit approval before applying it", () => {
    const approveGeneration = vi.fn();
    const preview = {
      expectedRevision: 4,
      fingerprint: "preview-fingerprint",
      teamCount: 1,
      assignedPlayerCount: 5,
      averageScore: 5_000_000,
      scoreGap: 0,
      warnings: [],
      teams: [
        {
          teamIndex: 1,
          teamName: "Ronda Midlane",
          teamIdentity: {
            key: "ronda-midlane",
            name: "Ronda Midlane",
            code: "RM",
            accent: "#3B82F6",
            logoSrc: "/team-logos/ronda-midlane.png",
          },
          totalScore: 5_000_000,
          averageScore: 5_000_000,
          scoreGapFromAverage: 0,
          roleCoverage: ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"],
          players: [
            {
              playerId: "p1",
              displayName: "Player 1",
              nickname: "Nick 1",
              primaryRole: "Roamer",
              secondaryRole: "Jungler",
              rank: "Mythic",
              rankStars: 5,
              assignedRole: "Roamer",
              fallbackUsed: false,
            },
            {
              playerId: "p2",
              displayName: "Player 2",
              nickname: "Nick 2",
              primaryRole: "Jungler",
              secondaryRole: "Roamer",
              rank: "Mythic",
              rankStars: 5,
              assignedRole: "Jungler",
              fallbackUsed: false,
            },
            {
              playerId: "p3",
              displayName: "Player 3",
              nickname: "Nick 3",
              primaryRole: "Midlaner",
              secondaryRole: "Roamer",
              rank: "Mythic",
              rankStars: 5,
              assignedRole: "Midlaner",
              fallbackUsed: false,
            },
            {
              playerId: "p4",
              displayName: "Player 4",
              nickname: "Nick 4",
              primaryRole: "Goldlaner",
              secondaryRole: "Roamer",
              rank: "Mythic",
              rankStars: 5,
              assignedRole: "Goldlaner",
              fallbackUsed: false,
            },
            {
              playerId: "p5",
              displayName: "Player 5",
              nickname: "Nick 5",
              primaryRole: "Explaner",
              secondaryRole: "Roamer",
              rank: "Mythic",
              rankStars: 5,
              assignedRole: "Explaner",
              fallbackUsed: false,
            },
          ],
        },
      ],
    };
    const data = {
      tournament: {
        _id: "t1",
        name: "Cup",
        participantMode: "team",
        teamSize: 5,
        formatPreset: "single_elimination",
        status: "registration_closed",
        revision: 4,
      },
      room: {
        _id: "r1",
        roomCode: "cup",
        title: "Cup",
        status: "Closed",
        maxPlayers: 5,
        registrationDeadline: "",
        matchTime: "",
        closedMessage: "",
        createdAt: 1,
        updatedAt: 1,
      },
      participants: [],
      stages: [],
      matches: [],
      standings: [],
      activity: [],
      playerCandidates: [],
      teamCandidates: [],
      registration: { state: "closed" },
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
    } as unknown as TournamentData;

    render(
      <TournamentTeamReviewSection
        data={data}
        participantMode="team"
        teamReview={false}
        hasGeneratedTeams={false}
        selectedTeamCount={0}
        rows={[]}
        canRegenerateTeams={false}
        saving={false}
        regenerateTeams={vi.fn()}
        generateTeams={vi.fn()}
        isV2
        rosterStatus="pending"
        generationPreview={preview}
        previewLoading={false}
        approveGeneration={approveGeneration}
        cancelGenerationPreview={vi.fn()}
        onSwapPlayers={vi.fn()}
        onLockRoster={vi.fn()}
      />,
    );

    expect(screen.getByRole("region", { name: "Preview pembagian team" })).toBeTruthy();
    expect(screen.getByText("1 team · 5 pemain · selisih kekuatan terbesar 0 poin")).toBeTruthy();
    expect(screen.getByText("Nick 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Simpan pembagian team" }));
    expect(approveGeneration).toHaveBeenCalledTimes(1);
  });
});
