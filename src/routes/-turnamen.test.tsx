// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => ({
  state: { data: undefined, error: false } as { data: unknown; error: boolean },
}));
vi.mock("@/features/landing/landingPublicApi", () => ({ usePublicRpc: () => rpc.state }));
vi.mock("convex/react", () => ({
  useQuery: () => {
    throw new Error("Convex must not be used");
  },
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component: () => ReactNode }) => ({ options }),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));

import { Route } from "./turnamen";
const Page = (Route as unknown as { options: { component: () => ReactNode } }).options.component;
afterEach(cleanup);

describe("/turnamen on the Supabase public RPC", () => {
  it("renders rooms with their bracket champion", () => {
    rpc.state = {
      error: false,
      data: [
        {
          id: "r1",
          title: "Season 2",
          status: "Archived",
          matchLabel: "21.00",
          timezoneLabel: "WIB",
          champion: "Kredit Immortal",
          bracketStatus: "Finished",
        },
      ],
    };
    render(<Page />);
    expect(screen.getByText("Season 2")).not.toBeNull();
    expect(screen.getByText(/Kredit Immortal/)).not.toBeNull();
  });

  it("shows a truthful error instead of an empty list when the read fails", () => {
    rpc.state = { data: undefined, error: true };
    render(<Page />);
    expect(screen.getByRole("alert").textContent).toMatch(/belum bisa dimuat/);
    expect(screen.queryByText(/Belum ada turnamen/)).toBeNull();
  });
});
