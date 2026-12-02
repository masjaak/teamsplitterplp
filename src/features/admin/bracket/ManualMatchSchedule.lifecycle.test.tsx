// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({ preview: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/tournaments", () => ({
  previewTournamentMatchSchedule: api.preview,
  setTournamentMatchSchedule: api.save,
}));
import { ManualMatchSchedule } from "./ManualMatchSchedule";

const props = () => ({
  match: {
    _id: "m1",
    stageId: "s1",
    matchKey: "M1",
    bestOf: 3,
    status: "scheduled",
    scheduleRevision: 4,
  },
  tournamentId: "t1",
  timezone: "WIB",
  editable: true,
  selectedForReplacement: false,
  onReplacementChange: vi.fn(),
  onSaved: vi.fn(),
});
beforeEach(() => {
  api.preview.mockReset().mockResolvedValue({
    scheduledAt: Date.parse("2099-01-11T14:00:00Z"),
    scheduleRevision: 4,
    conflicts: [],
    warnings: [],
    requiresPastConfirmation: false,
  });
  api.save.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

// closed -> editing (editable scheduled/conditional only); editing -> previewing;
// previewing -> reviewed | editing(error); reviewed -> saving -> closed(success)
// | editing(error, draft retained, new preview required). Close during a pending command is ignored; planner intent stays outside.
it("opens a focused editor without changing planner replacement intent", () => {
  const p = props();
  render(<ManualMatchSchedule {...p} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("checkbox"));
  expect(p.onReplacementChange).toHaveBeenCalledWith(true);
  fireEvent.click(screen.getByRole("button", { name: "Ubah jadwal M1" }));
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(screen.getByLabelText("Waktu M1")).toBeTruthy();
  expect(screen.getByText(/Jadwal yang sudah terbit/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Tutup editor" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.save).not.toHaveBeenCalled();
});

it("requires a server preview and preserves the failed save draft", async () => {
  api.save.mockRejectedValueOnce(new Error("Jadwal berubah, tinjau ulang."));
  const p = props();
  render(<ManualMatchSchedule {...p} />);
  fireEvent.click(screen.getByRole("button", { name: "Ubah jadwal M1" }));
  fireEvent.change(screen.getByLabelText("Waktu M1"), { target: { value: "2099-01-11T21:00" } });
  fireEvent.change(screen.getByLabelText("Alasan M1"), {
    target: { value: "Ketersediaan peserta" },
  });
  expect(screen.queryByRole("button", { name: "Simpan waktu" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Preview waktu" }));
  await screen.findByRole("button", { name: "Simpan waktu" });
  expect(api.preview).toHaveBeenCalledWith(
    expect.objectContaining({
      matchId: "m1",
      scheduledAt: Date.parse("2099-01-11T14:00:00Z"),
      expectedScheduleRevision: 4,
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Simpan waktu" }));
  await screen.findByText("Jadwal berubah, tinjau ulang.");
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect((screen.getByLabelText("Alasan M1") as HTMLInputElement).value).toBe(
    "Ketersediaan peserta",
  );
  expect(p.onSaved).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Simpan waktu" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Preview waktu" }));
  await screen.findByRole("button", { name: "Simpan waktu" });
  fireEvent.click(screen.getByRole("button", { name: "Simpan waktu" }));
  await waitFor(() => expect(p.onSaved).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("keeps the drawer open while a command is pending", async () => {
  let finish!: (value: unknown) => void;
  api.preview.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  render(<ManualMatchSchedule {...props()} />);
  fireEvent.click(screen.getByRole("button", { name: "Ubah jadwal M1" }));
  fireEvent.click(screen.getByRole("button", { name: "Preview waktu" }));
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.getByRole("dialog")).toBeTruthy();
  finish({
    scheduledAt: null,
    scheduleRevision: 4,
    conflicts: ["Konflik peserta"],
    warnings: [],
    requiresPastConfirmation: false,
  });
  await screen.findByText("Konflik peserta");
  expect((screen.getByRole("button", { name: "Simpan waktu" }) as HTMLButtonElement).disabled).toBe(
    true,
  );
});

it.each([
  { editable: false, status: "scheduled" },
  { editable: true, status: "finished" },
  { editable: true, status: "bye" },
])("does not admit a schedule editor for $editable/$status", ({ editable, status }) => {
  const p = props();
  render(<ManualMatchSchedule {...p} editable={editable} match={{ ...p.match, status }} />);
  expect(screen.queryByRole("button", { name: "Ubah jadwal M1" })).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("rejects an in-flight preview for a superseded schedule revision without erasing the draft", async () => {
  let finish!: (value: unknown) => void;
  api.preview.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const p = props();
  const view = render(<ManualMatchSchedule {...p} />);
  fireEvent.click(screen.getByRole("button", { name: "Ubah jadwal M1" }));
  fireEvent.change(screen.getByLabelText("Waktu M1"), { target: { value: "2099-01-11T21:00" } });
  fireEvent.click(screen.getByRole("button", { name: "Preview waktu" }));
  view.rerender(<ManualMatchSchedule {...p} match={{ ...p.match, scheduleRevision: 5 }} />);
  expect((screen.getByLabelText("Waktu M1") as HTMLInputElement).value).toBe("2099-01-11T21:00");
  finish({
    scheduledAt: Date.parse("2099-01-11T14:00:00Z"),
    scheduleRevision: 4,
    conflicts: [],
    warnings: [],
    requiresPastConfirmation: false,
  });
  await waitFor(() =>
    expect(
      (screen.getByRole("button", { name: "Preview waktu" }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  const save = screen.queryByRole("button", { name: "Simpan waktu" }) as HTMLButtonElement | null;
  expect(!save || save.disabled).toBe(true);
  expect(api.save).not.toHaveBeenCalled();
});

it("invalidates a reviewed time immediately when date/time changes", async () => {
  render(<ManualMatchSchedule {...props()} />);
  fireEvent.click(screen.getByRole("button", { name: "Ubah jadwal M1" }));
  fireEvent.change(screen.getByLabelText("Waktu M1"), { target: { value: "2099-01-11T21:00" } });
  fireEvent.click(screen.getByRole("button", { name: "Preview waktu" }));
  await screen.findByRole("button", { name: "Simpan waktu" });
  fireEvent.change(screen.getByLabelText("Waktu M1"), { target: { value: "2099-01-12T21:00" } });
  expect(screen.queryByRole("button", { name: "Simpan waktu" })).toBeNull();
  expect(api.save).not.toHaveBeenCalled();
});
