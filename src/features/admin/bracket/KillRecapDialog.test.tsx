// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({ save: vi.fn(), success: vi.fn() }));
vi.mock("@/lib/tournaments", () => ({ saveTournamentKillRecap: harness.save }));
vi.mock("sonner", () => ({ toast: { success: harness.success } }));

import { KillRecapDialog } from "./KillRecapDialog";

const teams = [
  { participantId: "anomali", displayName: "Anomali Squad", group: "A" },
  { participantId: "kbt2", displayName: "Tim Kerja Bakti Turtle 2", group: "A" },
  { participantId: "bbm", displayName: "BBM", group: "B" },
  { participantId: "pki", displayName: "Pecinta Kopi Indonesia", group: "B" },
];

beforeEach(() => harness.save.mockReset().mockResolvedValue({ revision: 1 }));
afterEach(() => cleanup());

describe("KillRecapDialog", () => {
  it("collects Kill Untuk / Kill Lawan per group and saves one group with participant ids", async () => {
    render(<KillRecapDialog stageId="stage-1" teams={teams} recap={undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Isi Kill Diff" }));
    const groupA = screen.getByRole("group", { name: "Grup A" });
    expect(within(screen.getByRole("dialog")).getByRole("group", { name: "Grup B" })).toBeTruthy();
    fireEvent.change(within(groupA).getByLabelText("Kill Untuk Anomali Squad"), {
      target: { value: "67" },
    });
    fireEvent.change(within(groupA).getByLabelText("Kill Lawan Anomali Squad"), {
      target: { value: "19" },
    });
    expect(within(groupA).getByText("+48")).toBeTruthy();
    fireEvent.click(within(groupA).getByRole("button", { name: "Simpan Grup A" }));
    expect(within(groupA).getByRole("alert").textContent).toMatch(/semua tim/);
    fireEvent.change(within(groupA).getByLabelText("Kill Untuk Tim Kerja Bakti Turtle 2"), {
      target: { value: "19" },
    });
    fireEvent.change(within(groupA).getByLabelText("Kill Lawan Tim Kerja Bakti Turtle 2"), {
      target: { value: "67" },
    });
    fireEvent.click(within(groupA).getByRole("button", { name: "Simpan Grup A" }));
    await waitFor(() =>
      expect(harness.save).toHaveBeenCalledWith({
        stageId: "stage-1",
        group: "A",
        rows: [
          { participantId: "anomali", killsFor: 67, killsAgainst: 19 },
          { participantId: "kbt2", killsFor: 19, killsAgainst: 67 },
        ],
        expectedRevision: 0,
      }),
    );
  });

  it("shows the unbalanced totals before saving", () => {
    render(<KillRecapDialog stageId="stage-1" teams={teams} recap={undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Isi Kill Diff" }));
    const groupB = screen.getByRole("group", { name: "Grup B" });
    for (const [label, value] of [
      ["Kill Untuk BBM", "59"],
      ["Kill Lawan BBM", "33"],
      ["Kill Untuk Pecinta Kopi Indonesia", "31"],
      ["Kill Lawan Pecinta Kopi Indonesia", "74"],
    ]) {
      fireEvent.change(within(groupB).getByLabelText(label), { target: { value } });
    }
    fireEvent.click(within(groupB).getByRole("button", { name: "Simpan Grup B" }));
    expect(within(groupB).getByRole("alert").textContent).toMatch(
      /Total Kill Untuk \(90\).*Kill Lawan \(107\)/,
    );
    expect(harness.save).not.toHaveBeenCalled();
  });

  it("labels the button Edit Kill Diff and prefills a stored recap, keeping 0 as 0", () => {
    render(
      <KillRecapDialog
        stageId="stage-1"
        teams={teams}
        recap={[
          {
            group: "A",
            revision: 3,
            rows: [
              { participantId: "anomali", killsFor: 0, killsAgainst: 0 },
              { participantId: "kbt2", killsFor: 0, killsAgainst: 0 },
            ],
          },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit Kill Diff" }));
    const groupA = screen.getByRole("group", { name: "Grup A" });
    expect(
      (within(groupA).getByLabelText("Kill Untuk Anomali Squad") as HTMLInputElement).value,
    ).toBe("0");
    expect(within(groupA).getAllByText("0").length).toBeGreaterThan(0);
    const groupB = screen.getByRole("group", { name: "Grup B" });
    expect(within(groupB).getAllByText("—").length).toBe(2);
  });
});
