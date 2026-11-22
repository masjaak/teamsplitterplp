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
  it("routes a read-only member verification queue only through admin RPC and validates pagination", async () => {
    const rpc = vi.fn(async () => ({ rows: [], totalMatched: 203, hasMore: false, readOnly: true, approvalEnabled: false }));
    const handler = createAdminHandler(rpc);
    const response = await handler(request({
      operation: "listMemberVerificationQueue",
      args: { adminToken: "a".repeat(64), limit: 5 },
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      result: { totalMatched: 203, readOnly: true, approvalEnabled: false },
    });
    expect(rpc).toHaveBeenCalledWith("plp_admin_member_review_queue_v1", {
      p_admin_token: "a".repeat(64), p_limit: 5, p_cursor: null,
    });
    for (const args of [
      { adminToken: "a".repeat(64), limit: 0 },
      { adminToken: "a".repeat(64), limit: 101 },
      { adminToken: "a".repeat(64), cursor: "x".repeat(201) },
    ]) {
      expect((await handler(request({
        operation: "listMemberVerificationQueue", args,
      }))).status).toBe(400);
    }
    expect(rpc).toHaveBeenCalledTimes(1);
  });

});
