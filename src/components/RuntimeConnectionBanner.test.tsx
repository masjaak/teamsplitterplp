// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  status: "healthy" as "healthy" | "degraded" | "quota_blocked",
  listener: undefined as ((status: "healthy" | "degraded" | "quota_blocked") => void) | undefined,
  retry: vi.fn(),
  runtimeWithoutStatus: false,
}));

vi.mock("@/lib/convex", () => ({
  getRuntimeClient: () => harness.runtimeWithoutStatus ? {} : ({
    runtimeStatus: () => harness.status,
    subscribeToRuntimeStatus: (listener: typeof harness.listener) => {
      harness.listener = listener;
      return () => {
        harness.listener = undefined;
      };
    },
    retryConnection: harness.retry,
  }),
}));

import { RuntimeConnectionBanner } from "./RuntimeConnectionBanner";

afterEach(() => {
  cleanup();
  harness.status = "healthy";
  harness.listener = undefined;
  harness.retry.mockReset();
  harness.runtimeWithoutStatus = false;
});

describe("runtime connection banner", () => {
  it("stays hidden while the runtime is healthy", () => {
    render(<RuntimeConnectionBanner />);

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("stays hidden when the configured client does not expose runtime status", () => {
    harness.runtimeWithoutStatus = true;
    render(<RuntimeConnectionBanner />);

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("renders a stable quota message and lets the user retry explicitly", () => {
    harness.status = "quota_blocked";
    render(<RuntimeConnectionBanner />);

    expect(screen.getByRole("status").textContent).toContain("Layanan database membatasi koneksi");
    fireEvent.click(screen.getByRole("button", { name: "Coba sambungkan lagi" }));
    expect(harness.retry).toHaveBeenCalledTimes(1);
  });

  it("updates the same status region when connectivity changes", () => {
    const view = render(<RuntimeConnectionBanner />);
    act(() => harness.listener?.("degraded"));
    view.rerender(<RuntimeConnectionBanner />);

    expect(screen.getByRole("status").textContent).toContain("Koneksi database sedang terganggu");
  });
});
