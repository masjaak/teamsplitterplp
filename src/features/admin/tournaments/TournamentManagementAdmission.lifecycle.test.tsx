// @vitest-environment happy-dom
import type { ComponentType } from "react";
import { cleanup, render } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const harness = vi.hoisted(() => ({ access: undefined as any, queries: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "tournament-page-token" }));
vi.mock("@/lib/admin-session-lifecycle", () => ({ useAdminSessionLifecycle: () => ({ token: "tournament-page-token" }) }));
vi.mock("@/components/admin/AdminNav", () => ({ AdminShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/admin/AdminLoginGate", () => ({ AdminLoginGate: () => null }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a> }));
vi.mock("convex/react", () => ({ useQuery: (reference: unknown, args: unknown) => {
  const name = getFunctionName(reference as never); harness.queries(name, args);
  if (name === "auth:getCurrentAdminAccess") return harness.access;
  if (name === "tournaments:list" || name === "rooms:listRoomsWithCounts") return [];
  if (name === "tournaments:getAdmin") return undefined;
  if (args === "skip") return undefined;
  throw new Error(`Unexpected query ${name}`);
} }));
import { TournamentListPage } from "./TournamentListPage";
import { RoomManagementPage } from "./RoomManagementPage";
import { TournamentDetailPage } from "./TournamentDetailPage";
const pages: Array<[string, ComponentType<any>, any]> = [
  ["list", TournamentListPage, {}],
  ["rooms", RoomManagementPage, { fromLegacy: false, onSelectRoom: vi.fn() }],
  ["detail", TournamentDetailPage, { tournamentId: "t-a", tab: "overview" }],
];
beforeEach(() => { harness.access = undefined; harness.queries.mockClear(); });
afterEach(cleanup);

describe("Tournament Management query admission", () => {
  it.each(pages)("does not subscribe from the %s page while access is unresolved or denied", (_name, Page, props) => {
    const view = render(<Page {...props} />);
    expect(harness.queries.mock.calls.filter(([name]) => name !== "auth:getCurrentAdminAccess")).toEqual([]);
    harness.access = { role: "admin", status: "active", permissions: ["hermes_ops"] };
    view.rerender(<Page {...props} />);
    expect(harness.queries.mock.calls.filter(([name]) => name !== "auth:getCurrentAdminAccess")).toEqual([]);
  });
  it.each(pages)("starts the authorized %s subscription only after tournament_management resolves", (_name, Page, props) => {
    const view = render(<Page {...props} />);
    harness.access = { role: "admin", status: "active", permissions: ["tournament_management"] };
    view.rerender(<Page {...props} />);
    expect(harness.queries.mock.calls.filter(([name]) => name !== "auth:getCurrentAdminAccess").length).toBeGreaterThan(0);
  });
});
