import { describe, expect, it, vi } from "vitest";
import { createAdminHandler, passwordHash } from "../../supabase/functions/plp-admin/handler";

describe("replacement admin credential boundary", () => {
  const request = (body: unknown) =>
    new Request("https://example.test/plp-admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  it("uses the legacy PBKDF2 SHA-256 format", async () => {
    expect(await passwordHash("password", "73616c74", 1)).toBe(
      "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b",
    );
  });

  it("normalizes all JavaScript whitespace before database lookup", async () => {
    const rpc = vi.fn(async () => ({ kind: "rate_limited", retryAfterMs: 60000 }));
    const response = await createAdminHandler(rpc)(
      request({
        operation: "loginAdmin",
        args: { username: "\t\n\u00a0USER\u00a0\r", password: "password" },
      }),
    );
    expect(response.status).toBe(429);
    expect(rpc.mock.calls[0]).toEqual(["plp_admin_login_begin_v1", { p_username: "user" }]);
  });

  it("routes public settings reads and rejects protected or malformed patches", async () => {
    const rpc = vi.fn(async () => ({ _id: "settings-fixture", registrationStatus: "Open" }));
    const handler = createAdminHandler(rpc);
    const response = await handler(request({ operation: "getSettings", args: {} }));
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("plp_settings_v1", { p_operation: "getSettings", p_args: {} });
    for (const patch of [
      { createdAt: 1 },
      { maxPlayers: 4 },
      { maxPlayers: "50" },
      { closedMessage: "   " },
      { registrationStatus: "invalid" },
    ]) {
      expect(
        (
          await handler(
            request({
              operation: "saveSettings",
              args: { id: "settings-fixture", adminToken: "a".repeat(64), patch },
            }),
          )
        ).status,
      ).toBe(400);
    }
  });

  it("rejects malformed, oversized and internal operations before database access", async () => {
    const rpc = vi.fn();
    const handler = createAdminHandler(rpc);
    for (const body of [
      null,
      { operation: "_getAdminByUsername", args: {} },
      { operation: "loginAdmin", args: { username: "user", password: 42 } },
      { operation: "loginAdmin", args: { username: "user", password: "x".repeat(1025) } },
      { operation: "loginAdmin", args: { username: "user", password: "ok", adminId: "spoof" } },
    ]) {
      expect((await handler(request(body))).status).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("returns a safe session and never exposes credential material", async () => {
    const rpc = vi.fn(async (name: string) =>
      name === "plp_admin_login_begin_v1"
        ? { kind: "challenge", attemptId: "id", salt: "73616c74", iterations: 1 }
        : { kind: "authenticated", expiresAt: 123, label: "Fixture" },
    );
    const response = await createAdminHandler(rpc)(
      request({ operation: "loginAdmin", args: { username: "user", password: "secret" } }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.result).toMatchObject({ expiresAt: 123, label: "Fixture" });
    expect(body.result.token).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(body)).not.toMatch(/salt|password|attemptId/);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("does not finish rate-limited attempts and preserves user-facing errors", async () => {
    const rpc = vi.fn(async () => ({ kind: "rate_limited", retryAfterMs: 60000 }));
    const response = await createAdminHandler(rpc)(
      request({ operation: "loginAdmin", args: { username: "user", password: "secret" } }),
    );
    expect(response.status).toBe(429);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(await response.json()).toMatchObject({
      error: { message: expect.stringContaining("Terlalu banyak") },
    });
  });

  it("fails closed when the rate-limit RPC omits its retry delay", async () => {
    const rpc = vi.fn(async () => ({ kind: "rate_limited" }));
    const response = await createAdminHandler(rpc)(
      request({ operation: "loginAdmin", args: { username: "user", password: "secret" } }),
    );
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error.message).toBe("Layanan admin belum tersedia. Coba lagi.");
    expect(body.error.correlationId).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it("masks infrastructure failures and rejects wrong origins", async () => {
    const rpc = vi.fn(async () => {
      throw new Error("postgres password=never-disclose");
    });
    const handler = createAdminHandler(rpc);
    const response = await handler(
      request({ operation: "getCurrentAdmin", args: { adminToken: "a".repeat(64) } }),
    );
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("never-disclose");
    const evil = request({ operation: "getCurrentAdmin", args: { adminToken: "a".repeat(64) } });
    evil.headers.set("Origin", "https://evil.example");
    expect((await handler(evil)).status).toBe(403);
  });

  it("rejects management privilege escalation before forwarding internal credentials", async () => {
    const rpc = vi.fn(async () => ({ admin: { _id: "fixture" }, access: { role: "admin" } }));
    const handler = createAdminHandler(rpc);
    const response = await handler(
      request({
        operation: "createAdminInvite",
        args: { adminToken: "a".repeat(64), permissions: ["member_review"] },
      }),
    );
    expect(response.status).toBe(403);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][0]).toBe("plp_admin_session_v1");
  });

  it("never forwards plaintext registration passwords and rejects invalid grants", async () => {
    const rpc = vi.fn(async () => ({ kind: "created", username: "fixture" }));
    const handler = createAdminHandler(rpc);
    const response = await handler(
      request({
        operation: "registerAdminWithInvite",
        args: {
          username: "fixture",
          password: "password-123",
          inviteCode: "plp-fixture",
          label: "Fixture",
        },
      }),
    );
    expect(response.status).toBe(200);
    expect(JSON.stringify(rpc.mock.calls)).not.toContain("password-123");
    expect(rpc.mock.calls[0][1]).toMatchObject({
      p_operation: "_registerInvite",
      p_args: { iterations: 600000 },
    });
    expect(
      (
        await handler(
          request({
            operation: "grantPermission",
            args: { adminToken: "a".repeat(64), accessId: "id", capability: "invented" },
          }),
        )
      ).status,
    ).toBe(400);
  });

  it("rejects unsafe retry and passes through safe backend authorization errors", async () => {
    const { AdminRpcError } = await import("../../supabase/functions/plp-admin/handler");
    const rpc = vi.fn(async () => {
      throw new AdminRpcError(
        { code: "ADMIN_SESSION_INVALID", message: "Akses admin ditolak." },
        403,
      );
    });
    const response = await createAdminHandler(rpc)(
      request({ operation: "listAdmins", args: { adminToken: "a".repeat(64) } }),
    );
    expect(response.status).toBe(403);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(await response.json()).toEqual({
      error: { code: "ADMIN_SESSION_INVALID", message: "Akses admin ditolak." },
    });
  });

  it("routes member-claim operations through the Supabase admin boundary", async () => {
    const rpc = vi.fn(async () => [{ _id: "memberClaims:fixture", status: "pending" }]);
    const handler = createAdminHandler(rpc);
    const token = "a".repeat(64);
    const listed = await handler(
      request({ operation: "listPendingMemberClaims", args: { adminToken: token } }),
    );
    expect(listed.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("plp_member_claims_admin_v1", {
      p_admin_token: token,
      p_operation: "listPendingMemberClaims",
      p_args: { adminToken: token },
    });

    rpc.mockClear();
    const reviewed = await handler(
      request({
        operation: "reviewMemberClaim",
        args: {
          adminToken: token,
          claimId: "memberClaims:fixture",
          decision: "approved",
          adminNote: "checked",
        },
      }),
    );
    expect(reviewed.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "plp_member_claims_admin_v1",
      expect.objectContaining({
        p_admin_token: token,
        p_operation: "reviewMemberClaim",
      }),
    );
    rpc.mockClear();
    expect(
      (
        await handler(
          request({
            operation: "reviewMemberClaim",
            args: { adminToken: token, claimId: "memberClaims:fixture", decision: "promote" },
          }),
        )
      ).status,
    ).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("allows only bounded claim review decisions through the service-role RPC", async () => {
    const rpc = vi.fn(async () => ({ rows: [], total: 0 }));
    const handler = createAdminHandler(rpc);
    const token = "a".repeat(64);
    const listed = await handler(
      request({ operation: "listClaimedMemberRows", args: { adminToken: token } }),
    );
    expect(listed.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("plp_member_claims_admin_v1", {
      p_admin_token: token,
      p_operation: "listClaimedMemberRows",
      p_args: { adminToken: token },
    });
    rpc.mockClear();
    for (const args of [
      { adminToken: token, claimId: "claim", decision: "approve" },
      { adminToken: token, claimId: "claim", decision: "approved", adminNote: "x".repeat(501) },
    ]) {
      expect((await handler(request({ operation: "reviewMemberClaim", args }))).status).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("routes profile update listing and review through the member-review capability RPC", async () => {
    const rpc = vi.fn(async () => ({
      rows: [],
      totalMatched: 0,
      hasMore: false,
      nextCursor: null,
    }));
    const handler = createAdminHandler(rpc);
    const token = "a".repeat(64);
    const listed = await handler(
      request({
        operation: "listPendingProfileUpdateRequests",
        args: { adminToken: token, search: "Member", limit: 25 },
      }),
    );
    expect(listed.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("plp_member_profile_updates_admin_v1", {
      p_admin_token: token,
      p_operation: "listPendingProfileUpdateRequests",
      p_args: { adminToken: token, search: "Member", limit: 25 },
    });

    rpc.mockClear();
    const reviewed = await handler(
      request({
        operation: "reviewProfileUpdateRequest",
        args: {
          adminToken: token,
          requestId: "profileUpdateRequests:fixture",
          decision: "rejected",
          reason: "Needs proof",
        },
      }),
    );
    expect(reviewed.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "plp_member_profile_updates_admin_v1",
      expect.objectContaining({
        p_admin_token: token,
        p_operation: "reviewProfileUpdateRequest",
      }),
    );

    rpc.mockClear();
    for (const args of [
      { adminToken: token, requestId: "profileUpdateRequests:fixture", decision: "promote" },
      {
        adminToken: token,
        requestId: "profileUpdateRequests:fixture",
        decision: "rejected",
        reason: "x".repeat(501),
      },
      { adminToken: token, search: "x".repeat(101), limit: 1000 },
      { adminToken: token, search: "member", limit: 1001 },
    ]) {
      const operation =
        "requestId" in args ? "reviewProfileUpdateRequest" : "listPendingProfileUpdateRequests";
      expect((await handler(request({ operation, args }))).status).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("routes analytics reads through the admin-token-only RPC", async () => {
    const stats = {
      complete: true,
      capturedAt: 123,
      recentCapped: false,
      landingViews: { total: 10, today: 2, last7d: 3, trend7d: [0, 0, 0, 0, 0, 1, 2] },
      appOpens: {
        total: 20,
        last24h: 4,
        activeUsersLast24h: 2,
        trend7d: [0, 0, 0, 0, 0, 2, 2],
      },
    };
    const rpc = vi.fn(async () => stats);
    const token = "b".repeat(64);
    const response = await createAdminHandler(rpc)(
      request({ operation: "getAdminAnalyticsStats", args: { adminToken: token } }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result: stats });
    expect(rpc).toHaveBeenCalledWith("plp_admin_analytics_stats_v1", {
      p_admin_token: token,
    });
  });

  it("routes merch readiness and mode changes through the capability-checked service RPC", async () => {
    const rpc = vi.fn(async (_name: string, args: Record<string, unknown>) =>
      args.p_operation === "getMerchOrderingReadiness"
        ? {
            ready: false,
            issues: ["Belum ada produk yang siap dipesan."],
            catalogAuthorityTransferred: false,
          }
        : { ok: true, orderingMode: "request_order" },
    );
    const token = "c".repeat(64);
    const handler = createAdminHandler(rpc);
    const readiness = await handler(
      request({ operation: "getMerchOrderingReadiness", args: { adminToken: token } }),
    );
    expect(readiness.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("plp_merch_ordering_admin_v1", {
      p_admin_token: token,
      p_operation: "getMerchOrderingReadiness",
      p_args: {},
    });
    rpc.mockClear();
    const opened = await handler(
      request({
        operation: "setMerchOrderingMode",
        args: { adminToken: token, orderingMode: "request_order" },
      }),
    );
    expect(opened.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("plp_merch_ordering_admin_v1", {
      p_admin_token: token,
      p_operation: "setMerchOrderingMode",
      p_args: { orderingMode: "request_order" },
    });
    rpc.mockClear();
    expect(
      (
        await handler(
          request({
            operation: "setMerchOrderingMode",
            args: { adminToken: token, orderingMode: "open_payments" },
          }),
        )
      ).status,
    ).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("routes public-review admin reads and decisions through the review capability RPC", async () => {
    const rpc = vi.fn(async (_name: string, args: Record<string, unknown>) =>
      args.p_operation === "listPublicReviews"
        ? []
        : { ok: true, reviewId: "review-1", adminStatus: "approved" },
    );
    const token = "f".repeat(64);
    const handler = createAdminHandler(rpc);
    const listed = await handler(
      request({ operation: "listPublicReviews", args: { adminToken: token } }),
    );
    expect(listed.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("plp_public_reviews_admin_v1", {
      p_admin_token: token,
      p_operation: "listPublicReviews",
      p_args: { adminToken: token },
    });
    rpc.mockClear();
    const reviewed = await handler(
      request({
        operation: "setPublicReviewStatus",
        args: { adminToken: token, reviewId: "review-1", status: "approved" },
      }),
    );
    expect(reviewed.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "plp_public_reviews_admin_v1",
      expect.objectContaining({ p_admin_token: token, p_operation: "setPublicReviewStatus" }),
    );
  });

  it("keeps public-review admin operations behind the session-checked RPC", async () => {
    const rpc = vi.fn(async () => ({ rows: [], counts: { pending: 0 } }));
    const token = "e".repeat(64);
    const response = await createAdminHandler(rpc)(
      request({ operation: "listPublicReviews", args: { adminToken: token } }),
    );
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("plp_public_reviews_admin_v1", {
      p_admin_token: token,
      p_operation: "listPublicReviews",
      p_args: { adminToken: token },
    });
    rpc.mockClear();
    expect(
      (
        await createAdminHandler(rpc)(
          request({
            operation: "setPublicReviewStatus",
            args: { adminToken: token, reviewId: "review-1", status: "approve" },
          }),
        )
      ).status,
    ).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["setPublicReviewVisibility", { reviewId: "review-1", isVisible: false }],
    ["setPublicReviewRoleLabel", { reviewId: "review-1", roleLabel: "MEMBER PLP" }],
    ["setPublicReviewerModerationStatus", { reviewId: "review-1", moderationStatus: "blocked" }],
  ])("routes %s through the review capability RPC", async (operation, extraArgs) => {
    const rpc = vi.fn(async () => ({ ok: true }));
    const token = "d".repeat(64);
    const response = await createAdminHandler(rpc)(
      request({ operation, args: { adminToken: token, ...extraArgs } }),
    );
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("plp_public_reviews_admin_v1", {
      p_admin_token: token,
      p_operation: operation,
      p_args: { adminToken: token, ...extraArgs },
    });
  });
});
