// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { TournamentData } from "../model/types";
vi.mock("@/lib/tournaments", () => ({
  setTournamentMatchSchedule: vi.fn(),
  correctTournamentMatchResult: vi.fn(),
  updateTournamentMatchResult: vi.fn(),
}));
import { TournamentMatchesTab } from "./TournamentMatchesTab";
afterEach(cleanup);
it("opens the latest canonical schedule after another view reschedules the same match", () => {
  const data = {
    tournament: { _id: "t1" },
    room: { timezoneLabel: "WIB" },
    participants: [],
    standings: [],
    stages: [{ _id: "s1", name: "QA", order: 1, type: "round_robin", status: "published" }],
    matches: [
      {
        _id: "m1",
        stageId: "s1",
        round: 1,
        matchNumber: 1,
        bestOf: 1,
        status: "scheduled",
        scheduledAt: Date.parse("2099-01-12T14:00:00Z"),
        scheduleRevision: 3,
        scoreCapability: { canEditScore: false },
      },
    ],
  } as unknown as TournamentData;
  const view = render(<TournamentMatchesTab data={data} />);
  view.rerender(
    <TournamentMatchesTab
      data={{
        ...data,
        matches: [
          {
            ...data.matches[0],
            scheduledAt: Date.parse("2099-02-02T14:00:00Z"),
            scheduleRevision: 4,
          },
        ],
      }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Ubah Jadwal" }));
  expect(
    (view.container.querySelector('input[type="datetime-local"]') as HTMLInputElement).value,
  ).toBe("2099-02-02T21:00");
});
