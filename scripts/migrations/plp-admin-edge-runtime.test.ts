import { describe, expect, it, vi } from "vitest";
import {
  AdminRpcError,
  createAdminHandler,
  runtimeForSupabaseUrl,
} from "../../supabase/functions/plp-admin/handler";

const DEV_URL = "https://rlbyswuwtbhssbicgeao.supabase.co";
const PROD_URL = "https://suvtgnqkjbafvaqcnpes.supabase.co";

function request(operation: string, args: Record<string, unknown>, origin: string): Request {
  return new Request("https://project.supabase.co/functions/v1/plp-admin", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ operation, args }),
  });
}

describe("plp-admin runtime binding and production operation gate", () => {
  it("binds only the existing DEV and PROD Supabase projects", () => {
    expect(runtimeForSupabaseUrl(DEV_URL)).toBe("development");
    expect(runtimeForSupabaseUrl(PROD_URL)).toBe("production");
    expect(() => runtimeForSupabaseUrl("https://other.supabase.co")).toThrow();
    expect(() => runtimeForSupabaseUrl(undefined)).toThrow();
  });

  it("allows profile-update review in PROD but keeps member claims disabled", async () => {
    const rpc = vi.fn(async () => ({
      rows: [],
      totalMatched: 0,
      hasMore: false,
      nextCursor: null,
    }));
    const handler = createAdminHandler(rpc, "production");
    const adminToken = "synthetic-admin-token-not-a-credential";

    const list = await handler(
      request(
        "listPendingProfileUpdateRequests",
        { adminToken, limit: 25 },
        "https://pakloginpak.web.id",
      ),
    );
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({ result: { rows: [], totalMatched: 0 } });
    expect(rpc).toHaveBeenLastCalledWith("plp_member_profile_updates_admin_v1", {
      p_admin_token: adminToken,
      p_operation: "listPendingProfileUpdateRequests",
      p_args: { adminToken, limit: 25 },
    });

    const review = await handler(
      request(
        "reviewProfileUpdateRequest",
        {
          adminToken,
          requestId: "synthetic-request",
          decision: "approved",
        },
        "https://www.pakloginpak.web.id",
      ),
    );
    expect(review.status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("plp_member_profile_updates_admin_v1", {
      p_admin_token: adminToken,
      p_operation: "reviewProfileUpdateRequest",
      p_args: { adminToken, requestId: "synthetic-request", decision: "approved" },
    });

    const callsBeforeDeniedClaim = rpc.mock.calls.length;
    const claim = await handler(
      request("listPendingMemberClaims", { adminToken }, "https://pakloginpak.web.id"),
    );
    expect(claim.status).toBe(503);
    expect(rpc).toHaveBeenCalledTimes(callsBeforeDeniedClaim);
  });

  it("routes member approval through the guarded RPC with the optimistic-concurrency timestamp", async () => {
    const result = { ok: true, profileId: "synthetic-profile", status: "verified_member" };
    const rpc = vi.fn(async () => result);
    const handler = createAdminHandler(rpc, "production");
    const args = {
      adminToken: "synthetic-admin-token",
      profileId: "synthetic-profile",
      expectedUpdatedAt: 1234,
      reason: "identity checked",
    };

    const response = await handler(
      request("manualApproveMember", args, "https://pakloginpak.web.id"),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result });
    expect(rpc).toHaveBeenCalledWith("plp_admin_manual_approve_member_v1", {
      p_admin_token: args.adminToken,
      p_profile_id: args.profileId,
      p_expected_updated_at: args.expectedUpdatedAt,
      p_reason: args.reason,
    });
  });

  it("routes portal settings through the DEV runtime and denies them before RPC in PROD", async () => {
    const rpc = vi.fn(async () => ({ _id: "synthetic-settings", portalStatus: "open" }));
    const dev = createAdminHandler(rpc, "development");
    const settings = await dev(request("getSettings", {}, "http://localhost:5173"));
    expect(settings.status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("plp_settings_v1", {
      p_operation: "getSettings",
      p_args: {},
    });

    const prodRpc = vi.fn();
    const prod = createAdminHandler(prodRpc, "production");
    const denied = await prod(
      request(
        "setPortalStatus",
        {
          adminToken: "synthetic-admin-token",
          id: "synthetic-settings",
          status: "maintenance",
        },
        "https://pakloginpak.web.id",
      ),
    );
    expect(denied.status).toBe(503);
    expect(prodRpc).not.toHaveBeenCalled();
  });

  it("returns a correlation ID and logs upstream failures without request secrets", async () => {
    const privateValue = "synthetic-private-value-for-log-check";
    const rpc = vi.fn(async () => {
      throw new Error(`upstream failed with ${privateValue}`);
    });
    const logFailure = vi.fn();
    const handler = createAdminHandler(rpc, "production", logFailure);
    const response = await handler(
      request(
        "listPendingProfileUpdateRequests",
        { adminToken: privateValue, limit: 25 },
        "https://pakloginpak.web.id",
      ),
    );
    const correlationId = response.headers.get("x-correlation-id");
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(correlationId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(body).toEqual({
      error: {
        message: "Layanan admin belum tersedia. Coba lagi.",
        correlationId,
      },
    });
    expect(logFailure).toHaveBeenCalledWith({
      event: "plp-admin-upstream-failure",
      correlationId,
      operation: "listPendingProfileUpdateRequests",
    });
    expect(JSON.stringify(logFailure.mock.calls)).not.toContain(privateValue);
    expect(JSON.stringify(body)).not.toContain(privateValue);
  });

  it("preserves the admin authorization response and does not log it as infrastructure failure", async () => {
    const rpc = vi.fn(async () => {
      throw new AdminRpcError(
        { code: "ADMIN_RBAC_FORBIDDEN", message: "Akses admin ditolak." },
        403,
      );
    });
    const logFailure = vi.fn();
    const handler = createAdminHandler(rpc, "production", logFailure);
    const response = await handler(
      request(
        "reviewProfileUpdateRequest",
        { adminToken: "synthetic-token", requestId: "synthetic-request", decision: "approved" },
        "https://pakloginpak.web.id",
      ),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "ADMIN_RBAC_FORBIDDEN", message: "Akses admin ditolak." },
    });
    expect(logFailure).not.toHaveBeenCalled();
  });

  it("rejects malformed profile-review requests before calling the backend", async () => {
    const rpc = vi.fn();
    const handler = createAdminHandler(rpc, "production");
    const response = await handler(
      request(
        "reviewProfileUpdateRequest",
        { adminToken: "synthetic-token", decision: "approved" },
        "https://pakloginpak.web.id",
      ),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { message: "Invalid request." } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("routes canonical dashboard and analytics reads to their Supabase RPC contracts", async () => {
    const adminToken = "synthetic-dashboard-admin-token";
    const results = {
      plp_admin_dashboard_summary_v1: {
        activeRooms: 2,
        registrationOpen: 1,
        upcomingTournaments: 1,
        participantCount: 1,
        needsAttention: 1,
      },
      plp_admin_analytics_stats_v1: { complete: true, landingViews: { today: 3 } },
    };
    const rpc = vi.fn(async (name: string) => results[name as keyof typeof results]);
    const handler = createAdminHandler(rpc, "development");

    for (const [operation, rpcName] of [
      ["dashboardSummary", "plp_admin_dashboard_summary_v1"],
      ["getAdminAnalyticsStats", "plp_admin_analytics_stats_v1"],
    ] as const) {
      const response = await handler(
        request(operation, { adminToken }, "http://localhost:5173"),
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ result: results[rpcName] });
      expect(rpc).toHaveBeenLastCalledWith(rpcName, { p_admin_token: adminToken });
    }
  });

  it("keeps dashboard authorization in the database RPC", async () => {
    const rpc = vi.fn(async () => {
      throw new AdminRpcError(
        { code: "ADMIN_RBAC_FORBIDDEN", message: "Akses admin ditolak." },
        403,
      );
    });
    const handler = createAdminHandler(rpc, "production");
    const response = await handler(
      request(
        "dashboardSummary",
        { adminToken: "synthetic-token" },
        "https://pakloginpak.web.id",
      ),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "ADMIN_RBAC_FORBIDDEN", message: "Akses admin ditolak." },
    });
    expect(rpc).toHaveBeenCalledWith("plp_admin_dashboard_summary_v1", {
      p_admin_token: "synthetic-token",
    });
  });

  it("routes existing DEV review and merch operations without widening the PROD allowlist", async () => {
    const rpc = vi.fn(async () => ({ rows: [], ready: true }));
    const dev = createAdminHandler(rpc, "development");
    for (const [operation, args] of [
      ["getMerchOrderingReadiness", { adminToken: "synthetic-token" }],
      ["setMerchOrderingMode", { adminToken: "synthetic-token", orderingMode: "request_order" }],
      ["listPublicReviews", { adminToken: "synthetic-token" }],
      ["setPublicReviewVisibility", { adminToken: "synthetic-token", reviewId: "review-1", isVisible: true }],
    ] as const) {
      const response = await dev(request(operation, args, "http://localhost:5173"));
      expect(response.status).toBe(200);
    }
    expect(rpc).toHaveBeenCalledWith("plp_merch_ordering_admin_v1", {
      p_admin_token: "synthetic-token",
      p_operation: "setMerchOrderingMode",
      p_args: { orderingMode: "request_order" },
    });
    expect(rpc).toHaveBeenCalledWith("plp_public_reviews_admin_v1", {
      p_admin_token: "synthetic-token",
      p_operation: "setPublicReviewVisibility",
      p_args: { adminToken: "synthetic-token", reviewId: "review-1", isVisible: true },
    });

    const prodRpc = vi.fn();
    const prod = createAdminHandler(prodRpc, "production");
    const denied = await prod(
      request(
        "setMerchOrderingMode",
        { adminToken: "synthetic-token", orderingMode: "request_order" },
        "https://pakloginpak.web.id",
      ),
    );
    expect(denied.status).toBe(503);
    expect(prodRpc).not.toHaveBeenCalled();
  });
});
