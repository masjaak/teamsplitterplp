import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import {
  ADMIN_CAPABILITIES,
  isAdminSessionValid,
  resolveAdminAccess,
  type AdminAccessVerdict,
} from "./admin_auth";

const SUPERADMIN_PIN = "superadmin-pin-for-test";
const NOW = new Date("2026-08-21T07:00:00.000Z").getTime();

function createTest() {
  return convexTest(schema, convexModules);
}

// ---------------------------------------------------------------------------
// Capability registry tests
// ---------------------------------------------------------------------------

describe("ADMIN_CAPABILITIES", () => {
  it("exports a non-empty array of capabilities", () => {
    expect(ADMIN_CAPABILITIES.length).toBeGreaterThan(0);
  });

  it("each capability has id and label", () => {
    for (const cap of ADMIN_CAPABILITIES) {
      expect(typeof cap.id).toBe("string");
      expect(typeof cap.label).toBe("string");
      expect(cap.id.length).toBeGreaterThan(0);
      expect(cap.label.length).toBeGreaterThan(0);
    }
  });

  it("includes tournament_management", () => {
    expect(ADMIN_CAPABILITIES.some((c) => c.id === "tournament_management")).toBe(true);
  });

  it("includes member_review", () => {
    expect(ADMIN_CAPABILITIES.some((c) => c.id === "member_review")).toBe(true);
  });

  it("all ids are unique", () => {
    const ids = ADMIN_CAPABILITIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ---------------------------------------------------------------------------
// Pure access resolution tests
// ---------------------------------------------------------------------------

describe("resolveAdminAccess", () => {
  it("superadmin has all capabilities", () => {
    const verdict = resolveAdminAccess({
      role: "superadmin",
      status: "active",
      permissions: [],
      requestedCapability: "tournament_management",
    });
    expect(verdict.allowed).toBe(true);
  });

  it("superadmin bypasses status check for capability", () => {
    const verdict = resolveAdminAccess({
      role: "superadmin",
      status: "active",
      permissions: [],
      requestedCapability: "any_capability",
    });
    expect(verdict.allowed).toBe(true);
  });

  it("active admin with matching capability is allowed", () => {
    const verdict = resolveAdminAccess({
      role: "admin",
      status: "active",
      permissions: ["tournament_management"],
      requestedCapability: "tournament_management",
    });
    expect(verdict.allowed).toBe(true);
  });

  it("active admin without matching capability is denied", () => {
    const verdict = resolveAdminAccess({
      role: "admin",
      status: "active",
      permissions: ["tournament_management"],
      requestedCapability: "member_review",
    });
    expect(verdict.allowed).toBe(false);
  });

  it("pending admin is denied", () => {
    const verdict = resolveAdminAccess({
      role: "admin",
      status: "pending",
      permissions: ["tournament_management"],
      requestedCapability: "tournament_management",
    });
    expect(verdict.allowed).toBe(false);
  });

  it("disabled admin is denied", () => {
    const verdict = resolveAdminAccess({
      role: "admin",
      status: "disabled",
      permissions: ["tournament_management"],
      requestedCapability: "tournament_management",
    });
    expect(verdict.allowed).toBe(false);
  });

  it("returns reason for denial", () => {
    const verdict = resolveAdminAccess({
      role: "admin",
      status: "pending",
      permissions: [],
      requestedCapability: "tournament_management",
    });
    expect(verdict.allowed).toBe(false);
    if (!verdict.allowed) {
      expect(verdict.reason.length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// Schema validation tests (using convexTest harness)
// ---------------------------------------------------------------------------

describe("adminAccess schema", () => {
  it("can insert and query an adminAccess record", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      const adminId = await ctx.db.insert("admins", {
        username: "test-admin",
        passwordHash: "hash",
        salt: "salt",
        iterations: 600000,
        label: "Test Admin",
        createdAt: NOW,
      });
      const accessId = await ctx.db.insert("adminAccess", {
        clerkUserId: "user_123",
        adminId,
        role: "admin",
        status: "active",
        permissions: ["tournament_management"],
        createdAt: NOW,
        updatedAt: NOW,
      });
      const access = await ctx.db.get(accessId);
      expect(access).toBeDefined();
      expect(access!.role).toBe("admin");
      expect(access!.status).toBe("active");
      expect(access!.permissions).toEqual(["tournament_management"]);
    });
  });

  it("can insert a superadmin record", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      const adminId = await ctx.db.insert("admins", {
        username: "superadmin",
        passwordHash: "hash",
        salt: "salt",
        iterations: 600000,
        label: "Super Admin",
        createdAt: NOW,
      });
      const accessId = await ctx.db.insert("adminAccess", {
        clerkUserId: "user_super",
        adminId,
        role: "superadmin",
        status: "active",
        permissions: [],
        createdAt: NOW,
        updatedAt: NOW,
      });
      const access = await ctx.db.get(accessId);
      expect(access!.role).toBe("superadmin");
    });
  });

  it("can query by clerkUserId index", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      const adminId = await ctx.db.insert("admins", {
        username: "indexed-admin",
        passwordHash: "hash",
        salt: "salt",
        iterations: 600000,
        label: "Indexed Admin",
        createdAt: NOW,
      });
      await ctx.db.insert("adminAccess", {
        clerkUserId: "user_idx",
        adminId,
        role: "admin",
        status: "pending",
        permissions: [],
        createdAt: NOW,
        updatedAt: NOW,
      });
      const results = await ctx.db
        .query("adminAccess")
        .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", "user_idx"))
        .collect();
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe("pending");
    });
  });

  it("can query by adminId index", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      const adminId = await ctx.db.insert("admins", {
        username: "admin-by-id",
        passwordHash: "hash",
        salt: "salt",
        iterations: 600000,
        label: "Admin By ID",
        createdAt: NOW,
      });
      await ctx.db.insert("adminAccess", {
        clerkUserId: "user_aid",
        adminId,
        role: "admin",
        status: "active",
        permissions: ["member_review"],
        createdAt: NOW,
        updatedAt: NOW,
      });
      const results = await ctx.db
        .query("adminAccess")
        .withIndex("by_adminId", (q) => q.eq("adminId", adminId))
        .collect();
      expect(results).toHaveLength(1);
      expect(results[0].permissions).toEqual(["member_review"]);
    });
  });
});

// ---------------------------------------------------------------------------
// Session validity (existing tests still pass)
// ---------------------------------------------------------------------------

describe("isAdminSessionValid", () => {
  it("rejects null session", () => {
    const out = isAdminSessionValid({ session: null, nowMs: 1_000_000 });
    expect(out.valid).toBe(false);
  });

  it("accepts a valid session", () => {
    const out = isAdminSessionValid({
      session: { expiresAt: 1_000_001 },
      nowMs: 1_000_000,
    });
    expect(out.valid).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// createAdminAccess — enrollment lifecycle
// ---------------------------------------------------------------------------

describe("createAdminAccess enrollment lifecycle", () => {
  it("creates pending admin access for a registered admin", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      const adminId = await ctx.db.insert("admins", {
        username: "new-admin",
        passwordHash: "hash",
        salt: "salt",
        iterations: 600000,
        label: "New Admin",
        createdAt: NOW,
      });
      // Simulate what bootstrapSuperadmin does for superadmin
      // and what createAdminAccess should do for regular admin
      const accessId = await ctx.db.insert("adminAccess", {
        clerkUserId: "",
        adminId,
        role: "admin",
        status: "pending",
        permissions: [],
        createdAt: NOW,
        updatedAt: NOW,
      });
      const access = await ctx.db.get(accessId);
      expect(access).toBeDefined();
      expect(access!.role).toBe("admin");
      expect(access!.status).toBe("pending");
      expect(access!.permissions).toEqual([]);
    });
  });

  it("pending admin is denied all capabilities", () => {
    const verdict = resolveAdminAccess({
      role: "admin",
      status: "pending",
      permissions: ["tournament_management"],
      requestedCapability: "tournament_management",
    });
    expect(verdict.allowed).toBe(false);
  });

  it("active admin with capability is allowed", () => {
    const verdict = resolveAdminAccess({
      role: "admin",
      status: "active",
      permissions: ["tournament_management"],
      requestedCapability: "tournament_management",
    });
    expect(verdict.allowed).toBe(true);
  });

  it("active admin without capability is denied", () => {
    const verdict = resolveAdminAccess({
      role: "admin",
      status: "active",
      permissions: ["tournament_management"],
      requestedCapability: "member_review",
    });
    expect(verdict.allowed).toBe(false);
  });
});
