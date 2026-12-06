import { describe, expect, it } from "vitest";
import { MODULES } from "../../supabase/runtime/modules.ts";
import { buildRegistry } from "../../supabase/runtime/invoke.ts";
import { createRuntimeHttpHandler } from "../../supabase/runtime/request_handler.ts";

describe("Neon runtime Admin parity", () => {
  it("registers the existing Admin workflows on the serverless runtime", () => {
    const registry = buildRegistry(MODULES);
    const operations = [
      "auth:loginAdmin",
      "auth:createAdminInvite",
      "auth:getCurrentAdminAccess",
      "settings:getSettings",
      "settings:setPortalStatus",
      "profiles:listMemberVerificationProfiles",
      "profiles:manualApproveMemberVerificationProfile",
      "profiles:approveProfileUpdateRequest",
      "profiles:rejectProfileUpdateRequest",
      "memberLink:listPendingMemberClaims",
      "memberLink:reviewMemberClaim",
      "tournamentSquads:listAdmin",
      "tournamentSquads:review",
      "tournaments:transition",
      "tournaments:startStage",
      "tournaments:setTournamentMatchSchedule",
      "tournaments:updateMatchResult",
      "tournaments:setTournamentMatchBroadcast",
      "tournaments:publishStage",
      "auditLogs:createAuditLog",
      "auditLogs:listAuditLogsByRoom",
      "hermesOnboarding:exportMemberCache",
    ];

    for (const operation of operations) {
      expect(registry.get(operation)?.isPublic, operation).toBe(true);
    }
  });

  it("reads an active Admin session through the Neon runtime tables", async () => {
    const statements: string[] = [];
    const sql: any = (parts: TemplateStringsArray) => {
      const query = Array.from(parts).join("?");
      statements.push(query);
      if (query.includes("plp_app.admin_sessions")) {
        return Promise.resolve([
          {
            id: "session-1",
            admin_id: "admin-1",
            expires_at_ms: Date.now() + 60_000,
            created_at_ms: Date.now(),
            label: "Owner",
          },
        ]);
      }
      if (query.includes("plp_app.admin_access")) {
        return Promise.resolve([
          {
            id: "access-1",
            admin_id: "admin-1",
            role: "superadmin",
            status: "active",
            permissions: [],
            created_at_ms: Date.now(),
            updated_at_ms: Date.now(),
          },
        ]);
      }
      if (query.includes("plp_app.admins")) {
        return Promise.resolve([
          { id: "admin-1", username: "owner", label: "Owner", created_at_ms: Date.now() },
        ]);
      }
      return Promise.resolve([]);
    };
    sql.begin = async (_mode: string, run: (tx: any) => Promise<unknown>) => run(sql);
    sql.unsafe = async () => [];
    sql.json = (value: unknown) => value;

    const handler = createRuntimeHttpHandler({
      sql,
      issuer: "https://issuer.example",
      production: false,
      media: { mediaUrl: "", signingKey: "" },
      writableAdminAuth: true,
    });
    const response = await handler(
      new Request("https://pakloginpak.web.id/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "query",
          path: "auth:getCurrentAdminAccess",
          args: { adminToken: "a".repeat(64) },
        }),
      }),
    );
    const body = await response.json();

    expect(body.status).toBe("success");
    expect(body.value).toMatchObject({ role: "superadmin", status: "active" });
    expect(statements.some((query) => query.includes("plp_app.admin_sessions"))).toBe(true);
    expect(statements.some((query) => query.includes("plp_app.admin_access"))).toBe(true);
  });
});

describe("Neon Admin credential writes", () => {
  it("keeps stored credentials when a login stamp patches an Admin read by id", async () => {
    const { PostgresStore } = await import("../../supabase/runtime/postgres_store.ts");
    const calls: { query: string; values: unknown[] }[] = [];
    const sql: any = (parts: TemplateStringsArray, ...values: unknown[]) => {
      calls.push({ query: Array.from(parts).join("?"), values });
      return Promise.resolve([{ "?column?": 1 }]);
    };
    sql.json = (value: unknown) => value;
    const store = new PostgresStore(sql, true);
    // Admins read by id never carry passwordHash/salt/iterations (credentials stay in plp_app).
    await store.replace("admins", {
      _id: "admin-1", _creationTime: 1, username: "owner", label: "Owner", createdAt: 1, lastLoginAt: 2,
    } as never);
    const update = calls.find((call) => call.query.includes("update plp_app.admins"));
    expect(update).toBeDefined();
    expect(update!.values).not.toContain(undefined);
    expect(update!.query).toMatch(/password_hash\s*=\s*coalesce\(/);
  });
});
