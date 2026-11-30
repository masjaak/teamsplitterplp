// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";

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
  useNavigate: () => vi.fn(),
}));
vi.mock("convex/react", () => ({
  useMutation: () => vi.fn(),
  useQuery: (reference: unknown) => {
    const name = getFunctionName(reference as never);
    if (name === "auth:getCurrentAdminAccess")
      return { role: "admin", status: "active", permissions: ["tournament_management"] };
    return [];
  },
}));
import { RoomManagementPage } from "./RoomManagementPage";

afterEach(cleanup);

describe("Room pendaftaran section (Turnamen V01.1 section navigation)", () => {
  it("shares the Turnamen section navigation and leaves the breadcrumb to the shell", () => {
    render(<RoomManagementPage fromLegacy={false} onSelectRoom={vi.fn()} />);
    expect(screen.getByRole("heading", { level: 2, name: "Room pendaftaran" })).toBeTruthy();
    const sections = screen.getByRole("navigation", { name: "Bagian turnamen" });
    expect(
      within(sections).getByRole("link", { name: "Room pendaftaran" }).getAttribute("aria-current"),
    ).toBe("page");
    expect(within(sections).getByRole("link", { name: "Daftar event" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).toBeNull();
  });
});
