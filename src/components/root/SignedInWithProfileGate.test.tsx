// @vitest-environment happy-dom
// Transition table for /complete-profile, driven through the real gate component:
//   loading            → stay put (loading screen, no navigation)
//   null               → registration form, no navigation
//   pending on arrival → /home
//   null → pending     → stay: this visit submitted the form and owns its success screen
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  pathname: "/complete-profile",
  profile: undefined as unknown,
  navigate: vi.fn(() => Promise.resolve()),
}));

vi.mock("convex/react", () => ({
  useQuery: () => state.profile,
  useMutation: () => () => Promise.resolve(),
}));
vi.mock("@clerk/tanstack-react-start", () => ({
  useUser: () => ({ isLoaded: true, user: { id: "u1" } }),
}));
vi.mock("@tanstack/react-router", () => {
  const router = {
    navigate: state.navigate,
    get state() {
      return { location: { pathname: state.pathname } };
    },
  };
  return {
    useRouter: () => router,
    Outlet: () => <div>HALAMAN</div>,
    Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
  };
});
vi.mock("../MobileShell", () => ({
  MobileShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import { SignedInWithProfileGate } from "./SignedInWithProfileGate";

const pending = { memberStatus: "pending_review" };

describe("SignedInWithProfileGate on /complete-profile", () => {
  beforeEach(() => {
    state.pathname = "/complete-profile";
    state.profile = undefined;
    state.navigate.mockClear();
  });
  afterEach(cleanup);

  it("does not navigate while the profile is still loading", () => {
    render(<SignedInWithProfileGate />);
    expect(state.navigate).not.toHaveBeenCalled();
    expect(screen.queryByText("HALAMAN")).toBeNull();
  });

  it("opens the registration form once the profile is confirmed absent", () => {
    const view = render(<SignedInWithProfileGate />);
    state.profile = null;
    view.rerender(<SignedInWithProfileGate />);
    expect(screen.getByText("HALAMAN")).toBeTruthy();
    expect(state.navigate).not.toHaveBeenCalled();
  });

  it("sends a member who is already pending to /home", () => {
    state.profile = pending;
    render(<SignedInWithProfileGate />);
    expect(state.navigate).toHaveBeenCalledWith({ href: "/home", replace: true });
  });

  it("keeps the page that just submitted, so its success screen is not cut off", () => {
    state.profile = null;
    const view = render(<SignedInWithProfileGate />);
    state.profile = pending;
    view.rerender(<SignedInWithProfileGate />);
    expect(screen.getByText("HALAMAN")).toBeTruthy();
    expect(state.navigate).not.toHaveBeenCalled();
  });
});
