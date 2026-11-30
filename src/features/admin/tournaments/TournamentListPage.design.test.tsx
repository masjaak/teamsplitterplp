// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TournamentListRow } from "./TournamentListModel";

const harness = vi.hoisted(() => ({ rows: undefined as unknown }));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "token" }));
vi.mock("@/lib/admin-session-lifecycle", () => ({
  useAdminSessionLifecycle: () => ({ token: "token" }),
}));
vi.mock("@/components/admin/AdminNav", () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/admin/AdminLoginGate", () => ({ AdminLoginGate: () => null }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    "aria-current": current,
  }: {
    to: string;
    children: React.ReactNode;
    "aria-current"?: "page";
  }) => (
    <a href={to} aria-current={current}>
      {children}
    </a>
  ),
}));
vi.mock("convex/react", () => ({
  useQuery: (reference: unknown) => {
    const name = getFunctionName(reference as never);
    if (name === "auth:getCurrentAdminAccess")
      return { role: "admin", status: "active", permissions: ["tournament_management"] };
    if (name === "tournaments:list") return harness.rows;
    throw new Error(`Unexpected query ${name}`);
  },
}));
import { TournamentListPage } from "./TournamentListPage";

function row(overrides: Partial<TournamentListRow>): TournamentListRow {
  return {
    _id: "t-a",
    roomId: "r-a",
    name: "Event A",
    participantMode: "team",
    formatPreset: "single_elimination",
    status: "registration_closed",
    participantCount: 10,
    room: { roomCode: "RA", title: "Room A", status: "Open" },
    registration: { state: "closed" },
    ...overrides,
  };
}

beforeEach(() => {
  harness.rows = [
    row({}),
    row({ _id: "t-b", roomId: "r-b", name: "Event B", status: "draft", room: null }),
  ];
});
afterEach(cleanup);

describe("Turnamen list (Pencil V01.1 WUBX0 / xWsbK)", () => {
  it("presents the Turnamen heading, Cari/Filter fields, Buat event and section navigation", () => {
    render(<TournamentListPage />);
    expect(screen.getByRole("heading", { level: 2, name: "Turnamen" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Cari" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Filter" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Buat event/ }).getAttribute("href")).toBe(
      "/admin/tournaments/new",
    );
    const sections = screen.getByRole("navigation", { name: "Bagian turnamen" });
    expect(within(sections).getByRole("link", { name: "Daftar event" }).getAttribute("aria-current")).toBe("page");
    expect(within(sections).getByRole("link", { name: "Room pendaftaran" }).getAttribute("href")).toBe(
      "/admin/tournaments/rooms",
    );
    expect(within(sections).getByRole("link", { name: "Legacy tools" }).getAttribute("href")).toBe(
      "/admin/tournaments/legacy-tools",
    );
  });

  it("lists events with Event, Lifecycle and Langkah berikutnya columns and keeps the real details", () => {
    render(<TournamentListPage />);
    const table = screen.getByRole("table", { name: "Daftar event" });
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Event",
      "Lifecycle",
      "Langkah berikutnya",
    ]);
    const [, first] = within(table).getAllByRole("row");
    expect(within(first).getByText("Event A")).toBeTruthy();
    expect(within(first).getByText("Pendaftaran ditutup")).toBeTruthy();
    expect(within(first).getByText(/Room A · RA/)).toBeTruthy();
    expect(within(first).getByText(/10 entrant terpilih/)).toBeTruthy();
    expect(within(first).getByRole("link", { name: /Atur format/ })).toBeTruthy();
    expect(within(first).getByRole("button", { name: "Hapus Event A" })).toBeTruthy();
  });

  it("explains the workspace tabs and readiness without inventing per-event controls", () => {
    render(<TournamentListPage />);
    expect(screen.getByRole("heading", { level: 3, name: "Workspace turnamen" })).toBeTruthy();
    expect(
      screen.getByText("Ringkasan, Peserta, Format, Matches, Settings, Activity tetap tersedia."),
    ).toBeTruthy();
    expect(within(screen.getByRole("note")).getByText("Readiness sebelum mulai")).toBeTruthy();
  });

  it("states loading, first-event empty and filtered-empty explicitly", () => {
    harness.rows = undefined;
    const view = render(<TournamentListPage />);
    expect(screen.getByRole("status").textContent).toBe("Memuat event…");
    harness.rows = [];
    view.rerender(<TournamentListPage />);
    expect(screen.getByText("Belum ada event. Buat event pertama untuk memulai.")).toBeTruthy();
    harness.rows = [row({})];
    view.rerender(<TournamentListPage />);
    fireEvent.change(screen.getByRole("textbox", { name: "Cari" }), { target: { value: "zzz" } });
    expect(screen.getByText("Tidak ada event yang cocok dengan filter.")).toBeTruthy();
    expect(screen.getByText("0 dari 1 event")).toBeTruthy();
  });
});
