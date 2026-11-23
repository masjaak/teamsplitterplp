// @vitest-environment happy-dom
import type { ComponentType } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const harness = vi.hoisted(() => ({
  access: undefined as { role: string; status: string; permissions: string[] } | undefined,
  queries: vi.fn(),
  allowUnknown: false,
}));
vi.mock("@/lib/admin-auth", () => ({
  getAdminToken: () => "tournament-page-token",
  getSupabaseAdminToken: () => null,
}));
vi.mock("@/lib/admin-session-lifecycle", () => ({
  useAdminSessionLifecycle: () => ({ token: "tournament-page-token" }),
}));
vi.mock("@/components/admin/AdminNav", () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/admin/AdminLoginGate", () => ({ AdminLoginGate: () => null }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => vi.fn(),
}));
vi.mock("convex/react", () => ({
  useMutation: () => vi.fn(),
  useQuery: (reference: unknown, args: unknown) => {
    const name = getFunctionName(reference as never);
    harness.queries(name, args);
    if (name === "auth:getCurrentAdminAccess") return harness.access;
    if (
      name === "tournaments:list" ||
      name === "tournaments:roomOptions" ||
      name === "rooms:listRoomsWithCounts"
    )
      return [];
    if (name === "tournaments:getAdmin") return undefined;
    if (args === "skip") return undefined;
    if (harness.allowUnknown) return undefined;
    throw new Error(`Unexpected query ${name}`);
  },
}));
import { TournamentListPage } from "./TournamentListPage";
import { RoomManagementPage } from "./RoomManagementPage";
import { TournamentDetailPage } from "./TournamentDetailPage";
import { TournamentNewPage } from "./TournamentNewPage";
import { LegacyRoomToolsRoute } from "./LegacyRoomToolsPage";
const pages: Array<[string, ComponentType<any>, any]> = [
  ["list", TournamentListPage, {}],
  ["rooms", RoomManagementPage, { fromLegacy: false, onSelectRoom: vi.fn() }],
  ["detail", TournamentDetailPage, { tournamentId: "t-a", tab: "overview" }],
  ["new", TournamentNewPage, {}],
  ["legacy tools", LegacyRoomToolsRoute, {}],
];
beforeEach(() => {
  harness.access = undefined;
  harness.queries.mockClear();
  harness.allowUnknown = false;
});
afterEach(cleanup);

describe("Tournament Management query admission", () => {
  it.each(pages)(
    "does not subscribe from the %s page while access is unresolved or denied",
    (_name, Page, props) => {
      harness.allowUnknown = _name === "legacy tools";
      const view = render(<Page {...props} />);
      expect(
        harness.queries.mock.calls.filter(([name]) => name !== "auth:getCurrentAdminAccess"),
      ).toEqual([]);
      harness.access = { role: "admin", status: "active", permissions: ["hermes_ops"] };
      view.rerender(<Page {...props} />);
      expect(
        harness.queries.mock.calls.filter(([name]) => name !== "auth:getCurrentAdminAccess"),
      ).toEqual([]);
    },
  );
  it.each(pages)(
    "starts the authorized %s subscription only after tournament_management resolves",
    (_name, Page, props) => {
      harness.allowUnknown = _name === "legacy tools";
      const view = render(<Page {...props} />);
      harness.access = { role: "admin", status: "active", permissions: ["tournament_management"] };
      view.rerender(<Page {...props} />);
      const subscriptions = harness.queries.mock.calls.filter(
        ([name]) => name !== "auth:getCurrentAdminAccess",
      );
      if (_name === "new") {
        expect(subscriptions).toEqual([]);
        expect(
          screen.getByRole("heading", { name: "Apa yang akan diselenggarakan?" }),
        ).toBeTruthy();
      } else {
        expect(subscriptions.length).toBeGreaterThan(0);
      }
    },
  );
});
