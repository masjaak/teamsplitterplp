// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const harness = vi.hoisted(() => ({ token: "search-administrator", queries: vi.fn(), navigate: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => harness.navigate }));
vi.mock("./AdminNotifications", () => ({ useHydratedAdminToken: () => harness.token }));
vi.mock("convex/react", () => ({ useQuery: (ref: unknown, args: unknown) => {
  harness.queries(getFunctionName(ref as never), args);
  return args === "skip" ? undefined : [{ _id: "t-alpha", name: "Alpha Cup", room: { roomCode: "alpha / room", title: "Alpha Room" } }];
} }));
import { AdminSearch } from "./AdminSearch";
beforeEach(() => { harness.token = "search-administrator"; harness.queries.mockClear(); harness.navigate.mockReset(); });
afterEach(cleanup);
const type = (value: string) => fireEvent.change(screen.getByPlaceholderText("Cari menu admin..."), { target: { value } });
describe("admin entity search admission", () => {
  it.each([undefined, null, [], ["hermes_ops"], ["bracket_match"]].map(capabilities => ({ capabilities })))("skips private tournament subscription for $capabilities", ({ capabilities }) => {
    render(<AdminSearch enabled myCapabilities={capabilities} />); type("  al  ");
    expect(harness.queries).toHaveBeenLastCalledWith("tournaments:list", "skip");
    expect(screen.queryByRole("button", { name: "Alpha Cup" })).toBeNull();
  });
  it.each(["disabled", "no-token"])("skips when %s even with permission", state => {
    if (state === "no-token") harness.token = "";
    render(<AdminSearch enabled={state !== "disabled"} myCapabilities="all" />); type("alpha");
    expect(harness.queries).toHaveBeenLastCalledWith("tournaments:list", "skip");
  });
  it.each([{ capabilities: ["tournament_management"] }, { capabilities: "all" as const }])("requires normalized search length for $capabilities", ({ capabilities }) => {
    render(<AdminSearch enabled myCapabilities={capabilities === "all" ? "all" : [...capabilities]} />);
    type(" a "); expect(harness.queries).toHaveBeenLastCalledWith("tournaments:list", "skip");
    type("  al  "); expect(harness.queries).toHaveBeenLastCalledWith("tournaments:list", { adminToken: harness.token });
    expect(screen.getByRole("button", { name: "Alpha Cup" })).not.toBeNull();
  });
  it("revokes/resumes without erasing input and preserves encoded destinations", () => {
    const view = render(<AdminSearch enabled myCapabilities="all" />); type("alpha");
    view.rerender(<AdminSearch enabled myCapabilities={["hermes_ops"]} />);
    expect(harness.queries).toHaveBeenLastCalledWith("tournaments:list", "skip");
    expect(screen.queryByRole("button", { name: "Alpha Cup" })).toBeNull();
    expect((screen.getByPlaceholderText("Cari menu admin...") as HTMLInputElement).value).toBe("alpha");
    view.rerender(<AdminSearch enabled myCapabilities={["tournament_management"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Alpha Cup" }));
    expect(harness.navigate).toHaveBeenLastCalledWith({ href: "/admin/tournaments/t-alpha" });
    expect((screen.getByPlaceholderText("Cari menu admin...") as HTMLInputElement).value).toBe("");
    type("alpha"); fireEvent.click(screen.getByRole("button", { name: "Room Pendaftaran · Alpha Room" }));
    expect(harness.navigate).toHaveBeenLastCalledWith({ href: "/admin/tournaments/rooms?room=alpha%20%2F%20room" });
  });
});
