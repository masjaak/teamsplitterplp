// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const harness = vi.hoisted(() => ({ setBroadcast: vi.fn() }));
vi.mock("@/lib/tournaments", () => ({ setTournamentMatchBroadcast: harness.setBroadcast }));
import { MatchdaySchedule } from "./MatchdaySchedule";

const at = (iso: string) => Date.parse(iso);
const names = [
  { _id: "p1", displayName: "Anomali Squad" },
  { _id: "p2", displayName: "Turtle 2" },
  { _id: "p3", displayName: "BBM" },
  { _id: "p4", displayName: "Kopi" },
  { _id: "p5", displayName: "MPLP" },
  { _id: "p6", displayName: "Objective" },
];
const m = (
  id: string,
  n: number,
  group: string,
  a: string,
  b: string,
  when: string,
  extra = {},
) => ({
  _id: id,
  stageId: "s1",
  matchKey: `M${n}`,
  matchNumber: n,
  group,
  bestOf: 1,
  status: "scheduled",
  participantAId: a,
  participantBId: b,
  scheduledAt: at(when),
  ...extra,
});
const matches = [
  m("m1", 1, "A", "p1", "p2", "2026-12-03T14:00:00Z", { isBroadcast: true }),
  m("m7", 7, "B", "p3", "p4", "2026-12-03T14:00:00Z"),
  m("m2", 2, "A", "p5", "p6", "2026-12-03T15:00:00Z"),
  m("m8", 8, "B", "p3", "p4", "2026-12-03T15:00:00Z"),
  m("m3", 3, "A", "p6", "p1", "2026-12-04T14:00:00Z"),
];
afterEach(() => {
  cleanup();
  harness.setBroadcast.mockReset();
});

describe("chronological matchday schedule", () => {
  it("groups matches by matchday and session in WIB, across groups", () => {
    render(
      <MatchdaySchedule
        tournamentId="t1"
        matches={matches}
        participants={names}
        timezone="WIB"
        editable
        onChanged={vi.fn()}
      />,
    );
    expect(screen.getByText("MATCHDAY 01")).toBeTruthy();
    expect(screen.getByText("MATCHDAY 02")).toBeTruthy();
    expect(screen.getByText(/Kamis, 3 Des/)).toBeTruthy();
    const session1 = screen.getAllByRole("group", { name: /Sesi 1/ })[0];
    expect(within(session1).getByText("21.00 WIB", { exact: false })).toBeTruthy();
    expect(within(session1).getByText(/M1/)).toBeTruthy();
    expect(within(session1).getByText(/M7/)).toBeTruthy();
    expect(within(session1).getByText("Live")).toBeTruthy();
    expect(within(session1).getByText("Off-stream")).toBeTruthy();
    const session2 = screen.getAllByRole("group", { name: /Sesi 2/ })[0];
    expect(within(session2).getAllByText("Siaran belum ditentukan")).toHaveLength(2);
  });

  it("selects a broadcast match through the backend and refreshes", async () => {
    harness.setBroadcast.mockResolvedValue({ updated: true });
    const onChanged = vi.fn();
    render(
      <MatchdaySchedule
        tournamentId="t1"
        matches={matches}
        participants={names}
        timezone="WIB"
        editable
        onChanged={onChanged}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Jadikan siaran M2" }));
    await waitFor(() =>
      expect(harness.setBroadcast).toHaveBeenCalledWith({
        tournamentId: "t1",
        matchId: "m2",
        isBroadcast: true,
      }),
    );
    expect(onChanged).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Hapus siaran M1" })).toBeTruthy();
  });

  it("hides broadcast controls when not editable", () => {
    render(
      <MatchdaySchedule
        tournamentId="t1"
        matches={matches}
        participants={names}
        timezone="WIB"
        editable={false}
        onChanged={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: /siaran/i })).toBeNull();
  });
});
