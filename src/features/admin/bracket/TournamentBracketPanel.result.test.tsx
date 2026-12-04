// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type MockBracketBoardProps = {
  mode?: string;
  matches: Array<{ _id: string }>;
  canEditMatch?: (matchId: string) => boolean;
  onEditMatch?: (matchId: string) => void;
};

const harness = vi.hoisted(() => ({
  detail: {} as unknown,
  boardProps: undefined as MockBracketBoardProps | undefined,
  update: vi.fn(),
  correct: vi.fn(),
  previewCorrection: vi.fn(),
}));

vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "bracket-admin-token" }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("convex/react", () => ({
  useQuery: (reference: unknown) => {
    const name = getFunctionName(reference as never);
    if (name === "auth:getCurrentAdminAccess") return { role: "superadmin", status: "active", permissions: [] };
    if (name === "tournaments:getAdmin") return harness.detail;
    throw new Error(`Unexpected query ${name}`);
  },
}));
vi.mock("./useTournamentBracketBuilder", () => ({
  useTournamentBracketBuilder: () => ({
    preview: null,
    previewLoading: false,
    generating: false,
    publishing: false,
    activating: false,
    confirmGenerateOpen: false,
    setConfirmGenerateOpen: vi.fn(),
    confirmPublishOpen: false,
    setConfirmPublishOpen: vi.fn(),
    publishMode: "activate",
    setPublishMode: vi.fn(),
    builderError: null,
    setBuilderError: vi.fn(),
    isPreviewValid: false,
    handlePreview: vi.fn(),
    generateCurrentStage: vi.fn(),
    handlePublish: vi.fn(),
    handleActivateStage: vi.fn(),
    handleStageSwitch: vi.fn(),
  }),
}));
vi.mock("@/lib/tournaments", () => ({
  updateTournamentMatchResult: harness.update,
  correctTournamentMatchResult: harness.correct,
  previewTournamentMatchCorrection: harness.previewCorrection,
}));
vi.mock("@/components/bracket/BracketBoardView", () => ({
  BracketBoardView: (props: unknown) => {
    const board = props as MockBracketBoardProps;
    harness.boardProps = board;
    const firstMatch = board.matches[0];
    return board.canEditMatch?.(firstMatch?._id) ? (
      <button type="button" onClick={() => board.onEditMatch?.(firstMatch._id)}>
        Edit fixture match
      </button>
    ) : null;
  },
}));
vi.mock("@/components/bracket/DoubleElimBoard", () => ({ DoubleElimBoard: () => null }));
vi.mock("./TournamentSchedulePanel", () => ({ TournamentSchedulePanel: () => null }));
vi.mock("@/components/bracket/TournamentTeamRosterDialog", () => ({
  TournamentTeamRosterDialog: () => null,
}));
vi.mock("@/components/ui/team-badge", () => ({ TeamLogo: () => <span>Logo</span> }));

import { TournamentPanel } from "./TournamentBracketPanel";

const selectedTournament = {
  _id: "tournament-1",
  name: "PLP Cup",
  participantMode: "individual",
  status: "ongoing",
  participantCount: 2,
};
const stage = {
  _id: "stage-1",
  order: 1,
  name: "Single Elimination",
  type: "single_elimination",
  status: "active",
  config: '{"bestOf":3,"groupCount":1}',
};
const matchRow = {
  _id: "match-1",
  stageId: "stage-1",
  matchKey: "se-m1",
  round: 1,
  matchNumber: 1,
  participantAId: "participant-a",
  participantBId: "participant-b",
  status: "scheduled",
  bestOf: 3,
  scoreCapability: {
    canEditScore: true,
    canCorrectScore: false,
    reason: undefined as string | undefined,
    matchState: "scheduled",
    tournamentState: "ongoing",
    stageState: "active",
  },
};

function renderPanel(match = matchRow) {
  harness.detail = {
    tournament: { ...selectedTournament, revision: 4 },
    room: { timezoneLabel: "WIB" },
    stages: [stage],
    participants: [
      { _id: "participant-a", displayName: "Alpha" },
      { _id: "participant-b", displayName: "Beta" },
    ],
    matches: [match],
    activity: [],
    standings: [],
  };
  return render(
    <TournamentPanel
      rows={[{ ...selectedTournament, currentStage: stage }]}
      selectedId={selectedTournament._id}
      selectedStageId={stage._id}
      selectedTournament={selectedTournament}
      bracket={{
        participants: [
          { _id: "participant-a", participantId: "participant-a", displayName: "Alpha" },
          { _id: "participant-b", participantId: "participant-b", displayName: "Beta" },
        ],
        matches: [match],
      }}
      onSelectTournament={vi.fn()}
      onSelectStage={vi.fn()}
    />,
  );
}

beforeEach(() => {
  harness.boardProps = undefined;
  harness.update.mockReset().mockResolvedValue({});
  harness.correct.mockReset().mockResolvedValue({});
  harness.previewCorrection.mockReset().mockResolvedValue({
    canApply: true,
    expectedRevision: 4,
    fingerprint: "fingerprint",
    resetImpact: "unchanged",
    tournamentStatusAfter: "ongoing",
    resetMatchId: "reset-match",
    warning: "",
  });
});

afterEach(() => cleanup());

describe("TournamentPanel canonical result wiring", () => {
  it("opens the result editor from an eligible bracket match action", () => {
    renderPanel();

    expect(harness.boardProps?.mode).toBe("admin");
    expect(harness.boardProps?.canEditMatch?.("match-1")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Edit fixture match" }));

    expect(screen.getByRole("dialog")).not.toBeNull();
    expect(screen.getByText("Hasil Pertandingan")).not.toBeNull();
    expect(screen.getByRole("spinbutton", { name: "Skor Alpha" })).not.toBeNull();
  });

  it("keeps a conditional reset out of the result editor", () => {
    renderPanel({
      ...matchRow,
      _id: "reset-match",
      matchKey: "de-gf-reset",
      status: "conditional",
      scoreCapability: {
        ...matchRow.scoreCapability,
        canEditScore: false,
        canCorrectScore: false,
        reason: "Grand Final Reset belum diaktifkan.",
      },
    });

    expect(harness.boardProps?.canEditMatch?.("reset-match")).toBe(false);
    expect(screen.queryByRole("button", { name: "Edit fixture match" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
