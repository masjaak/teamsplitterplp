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

  it("routes portal settings through plp_settings_v1 in DEV and PROD", async () => {
    const rpc = vi.fn(async () => ({ _id: "synthetic-settings", portalStatus: "open" }));
    const dev = createAdminHandler(rpc, "development");
    const settings = await dev(request("getSettings", {}, "http://localhost:5173"));
    expect(settings.status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("plp_settings_v1", {
      p_operation: "getSettings",
      p_args: {},
    });

    const prodRpc = vi.fn(async () => null);
    const prod = createAdminHandler(prodRpc, "production");
    const allowed = await prod(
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
    expect(allowed.status).toBe(200);
    expect(prodRpc).toHaveBeenCalledWith(
      "plp_settings_v1",
      expect.objectContaining({ p_operation: "setPortalStatus" }),
    );
  });

  it("routes scoped settings reads and writes through the guarded admin RPC", async () => {
    const adminToken = "synthetic-admin-token";
    const args = { adminToken, collection: "merchSettings", id: "fixture-settings" };
    const rpc = vi.fn(async () => ({ _id: "fixture-settings" }));
    const dev = createAdminHandler(rpc, "development");

    const read = await dev(request("getAdminSettings", args, "http://localhost:5173"));
    expect(read.status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("plp_admin_settings_v1", {
      p_operation: "get",
      p_collection: "merchSettings",
      p_args: args,
    });

    const saveArgs = { ...args, id: "fixture-settings", patch: { sourceMode: "managed" } };
    const save = await dev(request("saveAdminSettings", saveArgs, "http://localhost:5173"));
    expect(save.status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("plp_admin_settings_v1", {
      p_operation: "save",
      p_collection: "merchSettings",
      p_args: saveArgs,
    });

    const prodRpc = vi.fn(async () => ({ _id: "fixture-settings" }));
    const prod = createAdminHandler(prodRpc, "production");
    const allowed = await prod(
      request("saveAdminSettings", saveArgs, "https://pakloginpak.web.id"),
    );
    expect(allowed.status).toBe(200);
    expect(prodRpc).toHaveBeenCalledTimes(1);
  });

  it("rejects merch orderingMode through generic settings so catalog readiness cannot be skipped", async () => {
    for (const runtime of ["development", "production"] as const) {
      const rpc = vi.fn();
      const handler = createAdminHandler(rpc, runtime);
      const response = await handler(
        request(
          "saveAdminSettings",
          {
            adminToken: "synthetic-admin-token",
            collection: "merchSettings",
            id: "fixture-settings",
            patch: { orderingMode: "request_order" },
          },
          runtime === "production" ? "https://pakloginpak.web.id" : "http://localhost:5173",
        ),
      );
      expect(response.status).toBe(400);
      expect(rpc).not.toHaveBeenCalled();
    }
  });

  it("keeps PROD fail-closed for operations without a verified frontend consumer", async () => {
    const rpc = vi.fn();
    const prod = createAdminHandler(rpc, "production");
    for (const [operation, args] of [
      ["openRegistration", { adminToken: "synthetic-admin-token", id: "x" }],
      ["listPendingMemberClaims", { adminToken: "synthetic-admin-token" }],
      [
        "reviewMemberClaim",
        { adminToken: "synthetic-admin-token", claimId: "x", decision: "approved" },
      ],
    ] as const) {
      const response = await prod(request(operation, args, "https://pakloginpak.web.id"));
      expect(response.status, operation).toBe(503);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("routes the dashboard summary through its guarded RPC in DEV and PROD", async () => {
    const adminToken = "synthetic-admin-token";
    const summary = {
      activeRooms: 1,
      registrationOpen: 1,
      upcomingTournaments: 2,
      participantCount: 3,
      needsAttention: 0,
    };
    const devRpc = vi.fn(async () => summary);
    const dev = createAdminHandler(devRpc, "development");
    const response = await dev(
      request("dashboardSummary", { adminToken }, "http://localhost:5173"),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result: summary });
    expect(devRpc).toHaveBeenCalledWith("plp_admin_dashboard_summary_v1", {
      p_admin_token: adminToken,
    });

    const invalid = await dev(request("dashboardSummary", {}, "http://localhost:5173"));
    expect(invalid.status).toBe(400);
    expect(devRpc).toHaveBeenCalledTimes(1);

    const prodRpc = vi.fn(async () => summary);
    const prod = createAdminHandler(prodRpc, "production");
    const allowed = await prod(
      request("dashboardSummary", { adminToken }, "https://pakloginpak.web.id"),
    );
    expect(allowed.status).toBe(200);
    expect(prodRpc).toHaveBeenCalledWith("plp_admin_dashboard_summary_v1", {
      p_admin_token: adminToken,
    });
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
});
