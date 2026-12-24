// @vitest-environment happy-dom
// Home per review status: pending_review → wait for the admin; needs_review → the member must act.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ profile: {} as Record<string, unknown> }));
vi.mock("convex/react", () => ({
  useQuery: (ref: unknown, args: unknown) =>
    args && typeof args === "object" && "clerkUserId" in args ? state.profile : undefined,
  useMutation: () => () => Promise.resolve(),
}));
vi.mock("@clerk/tanstack-react-start", () => ({
  useUser: () => ({ isLoaded: true, user: { id: "u1" } }),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@/components/HomeTab", () => ({ HomeTab: () => <p>HOME</p> }));

import { Route } from "./home";
const Home = (Route as unknown as { component: () => React.ReactNode }).component;

describe("/home while membership is under review", () => {
  afterEach(cleanup);

  // Regression 2026-12-23: needs_review members were told to wait, so nobody sent the missing data.
  it("shows the admin's reason and a way to fix it for needs_review", () => {
    state.profile = { memberStatus: "needs_review", needsReviewReason: "ID MLBB salah." };
    render(<Home />);
    expect(screen.getByText("ID MLBB salah.")).toBeTruthy();
    expect(screen.getByText("Lengkapi Data").getAttribute("href")).toBe("/complete-profile");
    expect(screen.queryByText("Akun Masih Dalam Proses Review")).toBeNull();
  });

  it("keeps the waiting screen for pending_review", () => {
    state.profile = { memberStatus: "pending_review" };
    render(<Home />);
    expect(screen.getByText("Akun Masih Dalam Proses Review")).toBeTruthy();
  });
});
