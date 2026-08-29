// @vitest-environment happy-dom

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  token: "admin-session-token",
  getAdminToken: vi.fn(),
}));

vi.mock("./admin-auth", () => ({
  ADMIN_ACCESS_CHANGED_EVENT: "plp:admin-access-changed",
  getAdminToken: harness.getAdminToken,
}));

import { useAdminSessionLifecycle } from "./admin-session-lifecycle";

describe("useAdminSessionLifecycle", () => {
  let visibility: DocumentVisibilityState;

  beforeEach(() => {
    visibility = "visible";
    harness.getAdminToken.mockReset();
    harness.getAdminToken.mockImplementation(() => harness.token);
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibility,
    });
  });

  function resumeTab() {
    visibility = "hidden";
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    visibility = "visible";
    act(() => document.dispatchEvent(new Event("visibilitychange")));
  }

  it("revalidates a still-valid session on hidden→visible without reloading", () => {
    const { result } = renderHook(() => useAdminSessionLifecycle());
    const revisionBeforeResume = result.current.revision;

    resumeTab();

    expect(result.current.token).toBe(harness.token);
    expect(result.current.revision).toBeGreaterThan(revisionBeforeResume);
  });

  it("moves to the login gate when the session expires during idle resume", () => {
    const { result } = renderHook(() => useAdminSessionLifecycle());
    const revisionBeforeResume = result.current.revision;
    harness.getAdminToken.mockReturnValue(null);

    resumeTab();

    expect(result.current.token).toBeNull();
    expect(result.current.revision).toBeGreaterThan(revisionBeforeResume);
  });

  it("revalidates when browser focus returns without a visibility transition", () => {
    const { result } = renderHook(() => useAdminSessionLifecycle());
    const revisionBeforeFocus = result.current.revision;

    act(() => window.dispatchEvent(new Event("focus")));

    expect(result.current.token).toBe(harness.token);
    expect(result.current.revision).toBeGreaterThan(revisionBeforeFocus);
  });
});
