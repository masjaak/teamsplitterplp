// @vitest-environment happy-dom
import { useState, type ComponentType, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  room: undefined as any, players: undefined as any, bracket: undefined as any,
  tournaments: undefined as any, queries: vi.fn(), shell: vi.fn(), bracketProps: vi.fn(),
  label: vi.fn(), links: vi.fn(), access: undefined as any,
}));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "bracket-token" }));
vi.mock("@/lib/admin-session-lifecycle", () => ({ useAdminSessionLifecycle: () => ({ token: "bracket-token" }) }));
vi.mock("@/lib/admin-session", () => ({ getAdminLabel: harness.label }));
vi.mock("@/components/admin/AdminNav", () => ({ AdminShell: (props: { children: ReactNode }) => { harness.shell(props); return props.children; } }));
vi.mock("@/components/admin/AdminLoginGate", () => ({ AdminLoginGate: () => null }));
vi.mock("@/components/admin/RsvpSummaryAdmin", () => ({ RsvpSummaryAdmin: ({ roomId }: { roomId: string }) => <div data-child="rsvp">RSVP {roomId}</div> }));
vi.mock("@/components/admin/AttendanceRosterAdmin", () => ({ AttendanceRosterAdmin: ({ roomId }: { roomId: string }) => <div data-child="attendance">Attendance {roomId}</div> }));
vi.mock("@/components/admin/RosterLockBadge", () => ({ RosterLockBadge: ({ bracketStatus }: { bracketStatus: string }) => <div>Lock {bracketStatus}</div> }));
vi.mock("@/features/admin/bracket/BracketAdminSection", () => ({ BracketAdminSection: (props: unknown) => {
  harness.bracketProps(props); const [count, setCount] = useState(0);
  return <button data-child="bracket" onClick={() => setCount(value => value + 1)}>Child draft {count}</button>;
} }));
vi.mock("@tanstack/react-router", async importOriginal => ({
  ...await importOriginal<typeof import("@tanstack/react-router")>(),
  Link: (props: { to: string; children: ReactNode }) => { harness.links(props); return <a href={props.to}>{props.children}</a>; },
}));
vi.mock("convex/react", () => ({ useQuery: (reference: unknown, args: unknown) => {
  const name = getFunctionName(reference as never); harness.queries(name, args);
  if (name === "auth:getCurrentAdminAccess") return harness.access;
  if (name === "rooms:getRoomByCode") return harness.room;
  if (name === "players:listPlayersByRoom") return harness.players;
  if (name === "brackets:getBracketByRoom") return harness.bracket;
  if (name === "tournaments:list") return harness.tournaments;
  throw new Error(`Unexpected query ${name}`);
} }));

import { Route } from "@/routes/admin_.bracket.$roomCode";
import { BRANDED_TEAMS } from "@/lib/branded-teams";
const Page = Route.options.component as ComponentType;
function room() { return { _id: "r-a", roomCode: "legacy-alpha", title: "Room Alpha", status: "Open", matchTime: "", registrationDeadline: "", maxPlayers: 10, closedMessage: "", createdAt: 0, updatedAt: 0, matchAt: "2026-10-08T12:00:00Z", timezoneLabel: "WIB" }; }
function player() { return { _id: "p-a", name: "Player Alpha", nickname: "alpha", mainRole: "Midlaner", secondaryRole: "", rank: "Epic", status: "Ready", isValid: true, createdAt: 0, updatedAt: 0, teamName: BRANDED_TEAMS[0].name, assignedRole: "Midlaner" }; }
async function tick(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
beforeEach(() => {
  vi.useFakeTimers(); vi.spyOn(Route, "useParams").mockReturnValue({ roomCode: "legacy-alpha" });
  harness.room = undefined; harness.players = undefined; harness.bracket = undefined; harness.tournaments = undefined;
  harness.access = { role: "superadmin", status: "active", permissions: [] };
  for (const mock of [harness.queries, harness.shell, harness.bracketProps, harness.links]) mock.mockClear();
  harness.label.mockReset().mockReturnValue("Admin Alpha");
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("selected-room bracket lifetimes", () => {
  it.each([undefined, null, { role: "admin", status: "active", permissions: ["hermes_ops"] }, { role: "admin", status: "pending", permissions: ["bracket_match"] }, { role: "admin", status: "disabled", permissions: ["bracket_match"] }])("does not mount room subscriptions before granted access %j", access => {
    harness.access = access; render(<Page />);
    expect(harness.queries.mock.calls.filter(([name]) => name !== "auth:getCurrentAdminAccess")).toEqual([]);
    expect(harness.bracketProps).not.toHaveBeenCalled();
  });
  it("preserves ready child state across granted refresh and unmounts on revocation", () => {
    harness.room = room(); harness.players = [player()]; harness.access = { role: "admin", status: "active", permissions: ["bracket_match"] };
    const view = render(<Page />); fireEvent.click(screen.getByRole("button", { name: "Child draft 0" }));
    harness.access = { ...harness.access }; view.rerender(<Page />); expect(screen.getByRole("button", { name: "Child draft 1" })).not.toBeNull();
    harness.access = null; harness.queries.mockClear(); view.rerender(<Page />);
    expect(harness.queries.mock.calls.filter(([name]) => name !== "auth:getCurrentAdminAccess")).toEqual([]); expect(screen.queryByText("Child draft 1")).toBeNull();
    harness.access = { role: "admin", status: "active", permissions: ["bracket_match"] }; view.rerender(<Page />);
    expect(screen.getByRole("button", { name: "Child draft 0" })).not.toBeNull();
  });
  it("keeps the combined loading deadline while only one query resolves", async () => {
    const view = render(<Page />); expect(screen.getByText("Memuat data room…")).not.toBeNull();
    await tick(2999); harness.room = room(); view.rerender(<Page />); await tick(1);
    expect(screen.getByText("Data bracket belum kebaca dari staging.")).not.toBeNull();
    harness.players = []; view.rerender(<Page />);
    expect(screen.queryByText("Data bracket belum kebaca dari staging.")).toBeNull();
    expect(screen.getByRole("heading", { name: "Room Alpha" })).not.toBeNull();
    expect(harness.shell.mock.lastCall?.[0]).toMatchObject({ currentPath: "/admin/bracket-match", selectedRoomCode: "legacy-alpha" });
  });

  it("distinguishes missing room from null player rows", () => {
    harness.room = null; harness.players = []; const view = render(<Page />);
    expect(screen.getByText(/tidak ditemukan/)).not.toBeNull(); expect(harness.bracketProps).not.toHaveBeenCalled();
    harness.room = room(); harness.players = null; view.rerender(<Page />);
    expect(screen.getByText(/0 player terdaftar/)).not.toBeNull(); expect(harness.bracketProps.mock.lastCall?.[0].players).toEqual([]);
  });

  it("uses real adapters and persisted role/team derivation without waiting for other queries", () => {
    harness.room = room(); harness.players = [player()]; render(<Page />);
    const props = harness.bracketProps.mock.lastCall?.[0];
    expect(props).toMatchObject({ roomId: "r-a", roomCode: "legacy-alpha", roomTitle: "Room Alpha", roomMatchAt: "2026-10-08T12:00:00Z", roomTz: "WIB", actorLabel: "Admin Alpha" });
    expect(props.players[0]).toMatchObject({ id: "p-a", secondary_role: null, rank_stars: 0, assigned_role: "Midlaner", created_at: "1970-01-01T00:00:00.000Z" });
    expect(props.splitResult.teams[0].slots.find((slot: any) => slot.role === "Midlaner").player.id).toBe("p-a");
    expect(props.brandedSelection[0]).toEqual(BRANDED_TEAMS[0]);
    expect([...document.querySelectorAll("[data-child]")].map(node => node.getAttribute("data-child"))).toEqual(["rsvp", "attendance", "bracket"]);
    for (const name of ["rooms:getRoomByCode", "players:listPlayersByRoom", "brackets:getBracketByRoom"]) expect(harness.queries).toHaveBeenCalledWith(name, { roomCode: "legacy-alpha" });
    expect(harness.queries).toHaveBeenCalledWith("tournaments:list", { adminToken: "bracket-token" });
  });

  it("binds an exact room, prefers active over archived and retains archived fallback", () => {
    harness.room = room(); harness.players = [];
    const archived = { _id: "t-old", roomId: "r-a", name: "Room Alpha", status: "archived" };
    const active = { ...archived, _id: "t-live", status: "draft" };
    const wrong = { ...active, _id: "t-wrong", roomId: "r-wrong" };
    harness.tournaments = [wrong, archived, active]; const view = render(<Page />);
    expect([...harness.links.mock.calls].reverse().find(([props]) => props.children === "Kelola Tournament")?.[0]).toMatchObject({ params: { tournamentId: "t-live" }, search: { tab: "format" } });
    harness.tournaments = [wrong, archived]; view.rerender(<Page />);
    expect([...harness.links.mock.calls].reverse().find(([props]) => props.children === "Kelola Tournament")?.[0]).toMatchObject({ params: { tournamentId: "t-old" } });
    harness.tournaments = [wrong]; view.rerender(<Page />); expect(screen.queryByRole("link", { name: "Kelola Tournament" })).toBeNull();
  });

  it("preserves child drafts and the mount-time actor through reactive ready readback", () => {
    harness.room = room(); harness.players = [player()]; const view = render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Child draft 0" })); harness.label.mockReturnValue("Admin Beta");
    harness.room = { ...room(), title: "Room Updated" }; harness.players = [{ ...player(), nickname: "updated" }]; harness.bracket = { status: "Active" };
    view.rerender(<Page />);
    expect(screen.getByRole("button", { name: "Child draft 1" })).not.toBeNull(); expect(screen.getByText("Lock Active")).not.toBeNull();
    expect(harness.bracketProps.mock.lastCall?.[0]).toMatchObject({ roomTitle: "Room Updated", actorLabel: "Admin Alpha", players: [{ nickname: "updated" }] });
    expect(harness.label).toHaveBeenCalledTimes(1);
  });
});
