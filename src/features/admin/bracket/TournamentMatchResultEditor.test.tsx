// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  update: vi.fn(),
  correct: vi.fn(),
  previewCorrection: vi.fn(),
  killDiff: vi.fn(),
  success: vi.fn(),
}));

vi.mock("@/lib/tournaments", () => ({
  updateTournamentMatchResult: harness.update,
  correctTournamentMatchResult: harness.correct,
  previewTournamentMatchCorrection: harness.previewCorrection,
  setTournamentMatchKillDiff: harness.killDiff,
}));
vi.mock("sonner", () => ({ toast: { success: harness.success } }));

import { TournamentMatchResultEditor } from "./TournamentMatchResultEditor";

const editableCapability = {
  canEditScore: true,
  canCorrectScore: false,
  matchState: "scheduled",
  tournamentState: "ongoing",
  stageState: "active",
};

function match(overrides: Record<string, unknown> = {}) {
  return {
    _id: "match-1",
    stageId: "stage-1",
    matchKey: "se-m1",
    round: 1,
    matchNumber: 1,
    participantAId: "participant-a",
    participantBId: "participant-b",
    scoreA: undefined,
    scoreB: undefined,
    winnerParticipantId: undefined,
    status: "scheduled",
    bestOf: 3,
    scoreCapability: editableCapability,
    ...overrides,
  };
}

beforeEach(() => {
  harness.update.mockReset().mockResolvedValue({});
  harness.correct.mockReset().mockResolvedValue({});
  harness.success.mockReset();
  harness.killDiff.mockReset().mockResolvedValue({ updated: true });
  harness.previewCorrection.mockReset().mockResolvedValue({
    canApply: true,
    expectedRevision: 7,
    fingerprint: "impact-fingerprint",
    resetImpact: "activate",
    tournamentStatusAfter: "ongoing",
    resetMatchId: "reset-1",
    warning: "Grand Final 1 tetap tersimpan; jadwal reset dipertahankan.",
  });
});

afterEach(() => cleanup());

describe("TournamentMatchResultEditor", () => {
  const finishedGroupMatch = (overrides: Record<string, unknown> = {}) =>
    match({
      matchKey: "gB-m5",
      bracketSection: "round_robin",
      status: "finished",
      bestOf: 1,
      scoreA: 0,
      scoreB: 1,
      winnerParticipantId: "participant-b",
      resultRevision: 4,
      scoreCapability: { ...editableCapability, canEditScore: false, canCorrectScore: true },
      ...overrides,
    });
  const groupProps = { names: { a: "BBM", b: "KBT1" }, history: [], open: true, onOpenChange: vi.fn() };

  it("saves Kill Diff for a finished group match without touching the score", async () => {
    render(<TournamentMatchResultEditor match={finishedGroupMatch() as never} {...groupProps} />);
    fireEvent.change(screen.getByLabelText("Kill Diff BBM"), { target: { value: "+8" } });
    fireEvent.change(screen.getByLabelText("Kill Diff KBT1"), { target: { value: "-7" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Kill Diff" }));
    expect(screen.getByRole("alert").textContent).toMatch(/berlawanan/);
    expect(harness.killDiff).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Kill Diff KBT1"), { target: { value: "−8" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Kill Diff" }));
    await waitFor(() =>
      expect(harness.killDiff).toHaveBeenCalledWith({
        matchId: "match-1",
        killDiffA: 8,
        killDiffB: -8,
        expectedResultRevision: 4,
        reason: undefined,
      }),
    );
    expect(harness.correct).not.toHaveBeenCalled();
  });

  it("shows the stored Kill Diff on reopen and requires a reason to change it", () => {
    render(
      <TournamentMatchResultEditor
        match={finishedGroupMatch({ killDiffA: 0, killDiffB: 0 }) as never}
        {...groupProps}
      />,
    );
    expect((screen.getByLabelText("Kill Diff BBM") as HTMLInputElement).value).toBe("0");
    expect((screen.getByLabelText("Kill Diff KBT1") as HTMLInputElement).value).toBe("0");
    fireEvent.change(screen.getByLabelText("Kill Diff BBM"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Kill Diff KBT1"), { target: { value: "-2" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Kill Diff" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Alasan koreksi/);
    expect(harness.killDiff).not.toHaveBeenCalled();
  });

  it("hides Kill Diff for elimination matches", () => {
    render(
      <TournamentMatchResultEditor
        match={finishedGroupMatch({ bracketSection: undefined }) as never}
        {...groupProps}
      />,
    );
    expect(screen.queryByLabelText("Kill Diff BBM")).toBeNull();
  });

  it("discards a pending confirmation when a newer match result arrives", () => {
    const props = {
      names: { a: "Alpha", b: "Beta" },
      history: [],
      open: true,
      onOpenChange: vi.fn(),
    };
    const view = render(<TournamentMatchResultEditor match={match() as never} {...props} />);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Skor Alpha" }), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tinjau hasil" }));
    expect(screen.getByText(/Konfirmasi hasil Alpha 2–0 Beta/)).not.toBeNull();

    view.rerender(
      <TournamentMatchResultEditor
        match={
          match({
            scoreA: 0,
            scoreB: 2,
            status: "finished",
            resultRevision: 1,
            winnerParticipantId: "participant-b",
            scoreCapability: { ...editableCapability, canEditScore: false, canCorrectScore: true },
          }) as never
        }
        {...props}
      />,
    );

    expect(screen.queryByText(/Konfirmasi hasil Alpha 2–0 Beta/)).toBeNull();
    expect((screen.getByRole("spinbutton", { name: "Skor Alpha" }) as HTMLInputElement).value).toBe(
      "0",
    );
    expect((screen.getByRole("spinbutton", { name: "Skor Beta" }) as HTMLInputElement).value).toBe(
      "2",
    );
  });

  it("blocks invalid BO3 scores and requires a second confirmation before saving", async () => {
    render(
      <TournamentMatchResultEditor
        match={match() as never}
        names={{ a: "Alpha", b: "Beta" }}
        history={[]}
        open
        onOpenChange={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByRole("spinbutton", { name: "Skor Alpha" }), {
      target: { value: "1" },
    });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Skor Beta" }), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tinjau hasil" }));

    expect(screen.getByText("Pemenang BO3 harus mencapai 2 game.")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Konfirmasi hasil" })).toBeNull();
    expect(harness.update).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Skor Alpha" }), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tinjau hasil" }));

    expect(screen.getByText(/Konfirmasi hasil Alpha 2–0 Beta/)).not.toBeNull();
    expect(harness.update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Konfirmasi hasil" }));

    await waitFor(() => expect(harness.update).toHaveBeenCalledWith("match-1", 2, 0, undefined, 0));
    expect(harness.success).toHaveBeenCalledWith("Hasil pertandingan disimpan.");
  });

  it("requires a correction reason and confirms GF1 reset impact before correction", async () => {
    render(
      <TournamentMatchResultEditor
        match={
          match({
            matchKey: "de-m6",
            bracketSection: "grand_final",
            nextMatchKey: "de-gf-reset",
            participantAId: "upper-champion",
            participantBId: "lower-champion",
            scoreA: 2,
            scoreB: 0,
            winnerParticipantId: "upper-champion",
            status: "finished",
            scoreCapability: { ...editableCapability, canEditScore: false, canCorrectScore: true },
          }) as never
        }
        names={{ a: "Upper Champion", b: "Lower Champion" }}
        history={[]}
        open
        onOpenChange={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByRole("spinbutton", { name: "Skor Upper Champion" }), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Skor Lower Champion" }), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tinjau koreksi" }));

    expect(screen.getByText("Alasan koreksi wajib diisi.")).not.toBeNull();
    expect(harness.previewCorrection).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox", { name: "Alasan koreksi" }), {
      target: { value: "Referee verified the final score" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tinjau koreksi" }));

    await waitFor(() =>
      expect(harness.previewCorrection).toHaveBeenCalledWith({
        matchId: "match-1",
        scoreA: 0,
        scoreB: 2,
      }),
    );
    expect(screen.getByText(/Grand Final Reset akan diaktifkan/)).not.toBeNull();
    expect(screen.getAllByText(/Grand Final 1 tetap tersimpan/)).toHaveLength(2);
    expect(harness.correct).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Konfirmasi koreksi" }));

    await waitFor(() =>
      expect(harness.correct).toHaveBeenCalledWith("match-1", 0, 2, {
        reason: "Referee verified the final score",
        expectedResultRevision: 0,
        expectedRevision: 7,
        previewFingerprint: "impact-fingerprint",
        confirmResetImpact: true,
      }),
    );
  });

  it("does not allow result entry on a conditional reset", () => {
    render(
      <TournamentMatchResultEditor
        match={
          match({
            matchKey: "de-gf-reset",
            bracketSection: "grand_final",
            status: "conditional",
            scoreCapability: {
              ...editableCapability,
              canEditScore: false,
              reason: "Grand Final Reset belum diaktifkan.",
            },
          }) as never
        }
        names={{ a: "Upper Champion", b: "Lower Champion" }}
        history={[]}
        open
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Grand Final Reset belum aktif.")).not.toBeNull();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByRole("button", { name: /Review|Confirm/ })).toBeNull();
    expect(harness.update).not.toHaveBeenCalled();
  });

  it("shows the current score and at most five recent result history entries", () => {
    const history = Array.from({ length: 8 }, (_, index) => ({
      id: `audit-${index}`,
      matchId: "match-1",
      actorLabel: `Admin ${index}`,
      action: "tournament.match.result",
      before: undefined,
      scoreA: index,
      scoreB: 0,
      createdAt: index + 1,
    }));
    render(
      <TournamentMatchResultEditor
        match={
          match({
            scoreA: 2,
            scoreB: 1,
            winnerParticipantId: "participant-a",
            status: "finished",
            scoreCapability: { ...editableCapability, canEditScore: false, canCorrectScore: true },
          }) as never
        }
        names={{ a: "Alpha", b: "Beta" }}
        history={history}
        open
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Hasil saat ini: Alpha 2–1 Beta")).not.toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });
});
