// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  user: {
    id: "test-user",
    fullName: "Test Member",
    firstName: "Test",
    username: "test-member",
    primaryEmailAddress: { emailAddress: "member@example.test" },
    imageUrl: "https://images.test/avatar.png",
  },
  loaded: true,
  seen: vi.fn(),
  router: { state: { location: { pathname: "/home" } }, navigate: vi.fn() },
}));
vi.mock("convex/react", () => ({ useQuery: () => undefined, useMutation: () => h.seen }));
vi.mock("@clerk/tanstack-react-start", () => ({
  useUser: () => ({ user: h.user, isLoaded: h.loaded }),
}));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => h.router, Outlet: () => null }));
vi.mock("../MobileShell", () => ({ MobileShell: () => null }));
vi.mock("../PortalGate", () => ({ GlobalPortalGate: () => null }));
vi.mock("../PlpLoadingScreen", () => ({ PlpLoadingScreen: () => <p>Loading</p> }));
vi.mock("../RouteErrorBoundary", () => ({ RouteErrorBoundary: () => null }));

import { SignedInWithProfileGate } from "./SignedInWithProfileGate";

beforeEach(() => {
  h.user = {
    id: "test-user",
    fullName: "Test Member",
    firstName: "Test",
    username: "test-member",
    primaryEmailAddress: { emailAddress: "member@example.test" },
    imageUrl: "https://images.test/avatar.png",
  };
  h.loaded = true;
  h.router.state.location.pathname = "/home";
  h.router.navigate.mockReset().mockResolvedValue(undefined);
  h.seen.mockReset().mockResolvedValue(null);
});
afterEach(cleanup);

describe("member seen tracking transitions", () => {
  // Same identity/metadata -> no write; navigation stays local.
  // Admin and auth callback -> no member-tracking write. Profile queries remain loading.
  it("does not write again when Clerk supplies an equivalent new User object", () => {
    const view = render(<SignedInWithProfileGate />);
    expect(h.seen).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 3; i++) {
      h.user = { ...h.user, primaryEmailAddress: { ...h.user.primaryEmailAddress } };
      view.rerender(<SignedInWithProfileGate />);
    }
    expect(h.seen).toHaveBeenCalledTimes(1);
  });

  it.each(["metadata", "identity"])("keeps tracking a changed %s", (change) => {
    const view = render(<SignedInWithProfileGate />);
    if (change === "metadata") h.user = { ...h.user, fullName: "Updated Name" };
    if (change === "identity") h.user = { ...h.user, id: "other-test-user" };
    view.rerender(<SignedInWithProfileGate />);
    expect(h.seen).toHaveBeenCalledTimes(2);
    if (change === "metadata")
      expect(h.seen).toHaveBeenLastCalledWith(
        expect.objectContaining({ displayName: "Updated Name" }),
      );
  });

  it("does not send another presence mutation for member route changes", () => {
    const view = render(<SignedInWithProfileGate />);
    h.router.state.location.pathname = "/profile";
    view.rerender(<SignedInWithProfileGate />);
    expect(h.seen).toHaveBeenCalledTimes(1);
  });

  it.each(["/admin", "/auth-callback"])("does not track member activity on %s", (path) => {
    h.router.state.location.pathname = path;
    render(<SignedInWithProfileGate />);
    expect(h.seen).not.toHaveBeenCalled();
  });

  it("does not redirect an authenticated member while the profile query is unresolved", () => {
    render(<SignedInWithProfileGate />);

    expect(h.router.navigate).not.toHaveBeenCalled();
  });
});
