// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const harness = vi.hoisted(() => ({
  preview: vi.fn(),
  apply: vi.fn(),
  manualPreview: vi.fn(),
  manualSave: vi.fn(),
}));
vi.mock("@/lib/tournaments", () => ({
  previewTournamentSchedule: harness.preview,
  applyTournamentSchedule: harness.apply,
  previewTournamentMatchSchedule: harness.manualPreview,
  setTournamentMatchSchedule: harness.manualSave,
}));
import { TournamentSchedulePanel } from "./TournamentSchedulePanel";

const config = {
  startDate: "2027-01-10",
  timezone: "WIB",
  dailyStart: "20:00",
  dailyEnd: "00:00",
  slotIntervalMinutes: 60,
  bo1Minutes: 60,
  bo3Minutes: 120,
  bo5Minutes: 180,
  parallelCapacity: 1,
  restBufferMinutes: 30,
};
const data = {
  tournament: { _id: "t1", revision: 1, status: "ongoing" },
  room: { timezoneLabel: "WIB", matchAt: "2027-01-10T13:00:00Z" },
  matches: [
    {
      _id: "m1",
      matchKey: "M1",
      stageId: "s1",
      bestOf: 1,
      status: "scheduled",
      scheduleRevision: 0,
    },
  ],
};
afterEach(() => {
  cleanup();
  Object.values(harness).forEach((mock) => mock.mockReset());
});

describe("stage schedule review", () => {
  it("requires review confirmation before applying the server preview", async () => {
    harness.preview.mockResolvedValue({
      expectedRevision: 1,
      fingerprint: "plan-1",
      config,
      changeCount: 1,
      conflicts: [],
      warnings: [],
      rows: [
        {
          matchId: "m1",
          matchKey: "M1",
          source: "auto",
          scheduledAt: Date.parse("2027-01-10T13:00:00Z"),
        },
      ],
    });
    harness.apply.mockResolvedValue({ updatedCount: 1 });
    render(<TournamentSchedulePanel data={data} stageId="s1" />);
    fireEvent.click(screen.getByText("Perencanaan otomatis"));
    fireEvent.click(screen.getByRole("button", { name: "Preview jadwal" }));
    await waitFor(() => expect(screen.getByText("Preview · 1 perubahan")).toBeTruthy());
    expect(harness.apply).not.toHaveBeenCalled();
    expect(
      (screen.getByRole("button", { name: "Terapkan jadwal" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Saya sudah memeriksa preview dan menyetujui perubahan waktu yang tercantum.",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Terapkan jadwal" }));
    await waitFor(() =>
      expect(harness.apply).toHaveBeenCalledWith(
        expect.objectContaining({ fingerprint: "plan-1", confirm: true, expectedRevision: 1 }),
      ),
    );
  });

  it("shows a conflict and blocks apply even after the operator confirms", async () => {
    harness.preview.mockResolvedValue({
      expectedRevision: 1,
      fingerprint: "conflicted",
      config,
      changeCount: 1,
      conflicts: ["M1/M2: peserta bertanding bersamaan."],
      warnings: [],
      rows: [],
    });
    render(<TournamentSchedulePanel data={data} stageId="s1" />);
    fireEvent.click(screen.getByText("Perencanaan otomatis"));
    fireEvent.click(screen.getByRole("button", { name: "Preview jadwal" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("peserta bertanding bersamaan"),
    );
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Saya sudah memeriksa preview dan menyetujui perubahan waktu yang tercantum.",
      }),
    );
    expect(
      (screen.getByRole("button", { name: "Terapkan jadwal" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(harness.apply).not.toHaveBeenCalled();
  });
});
