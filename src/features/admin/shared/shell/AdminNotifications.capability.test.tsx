import { renderToStaticMarkup } from "react-dom/server";
import { getFunctionName } from "convex/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminAccessSnapshot } from "@/lib/admin-access-state";

const harness = vi.hoisted(() => ({ access: undefined as unknown, query: vi.fn() }));
vi.mock("convex/react", () => ({ useQuery: harness.query, useMutation: vi.fn() }));
vi.mock("@/lib/admin-session-lifecycle", () => ({ useAdminSessionLifecycle: () => ({ token: "admin-token" }) }));

import { useAdminNotificationCounts } from "./AdminNotifications";

function Probe() { useAdminNotificationCounts("/admin/analytics"); return null; }

describe("shared notification review-count access", () => {
  it.each([
    [{ role: "admin", status: "active", permissions: ["review_approval"] }, true],
    [{ role: "superadmin", status: "active", permissions: [] }, true],
    [{ role: "admin", status: "active", permissions: ["analytics"] }, false],
    [{ role: "admin", status: "disabled", permissions: ["review_approval"] }, false],
    [{ role: "admin", status: "pending", permissions: ["review_approval"] }, false],
    [null, false],
    [undefined, false],
  ] satisfies Array<[AdminAccessSnapshot | null | undefined, boolean]>)("gates the subscription for %j", (access, allowed) => {
    harness.access = access;
    harness.query.mockReset();
    harness.query.mockImplementation((reference) => getFunctionName(reference) === "auth:getCurrentAdminAccess" ? harness.access : undefined);
    renderToStaticMarkup(<Probe />);
    const [, args] = harness.query.mock.calls.find(([reference]) => getFunctionName(reference) === "publicReviews:pendingCount")!;
    expect(args).toEqual(allowed ? { adminToken: "admin-token" } : "skip");
  });
});
