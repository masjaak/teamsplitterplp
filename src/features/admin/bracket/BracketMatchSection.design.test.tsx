// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "token" }));
vi.mock("@/components/admin/AdminNav", () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="#">{children}</a>,
}));
vi.mock("convex/react", () => ({ useQuery: () => [] }));
vi.mock("./TournamentBracketPanel", () => ({
  TournamentPanel: () => <p>Panel tournament</p>,
}));
import { BracketMatchContent } from "./BracketMatchSection";

afterEach(cleanup);

describe("Bracket Match page (Pencil V01.1 gU0Df / vtlKj)", () => {
  it("shows the page heading, a labeled bracket source and the separation note", () => {
    render(<BracketMatchContent />);
    expect(screen.getByRole("heading", { level: 2, name: "Bracket Match" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Sumber bracket" })).toBeTruthy();
    expect(screen.getByText("Panel tournament")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).toBeNull();
    expect(within(screen.getByRole("note")).getByText("Hasil dan jadwal terpisah")).toBeTruthy();
  });
});
