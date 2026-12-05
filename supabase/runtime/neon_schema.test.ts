import { describe, expect, it, vi } from "vitest";
import { ensureNeonRuntimeSchema } from "./neon_schema.ts";

describe("Neon runtime bootstrap", () => {
  it("creates the runtime document store and pushdown indexes once per client", async () => {
    const unsafe = vi.fn(async () => []);
    const sql = Object.assign(vi.fn(), { unsafe });
    await ensureNeonRuntimeSchema(sql as never);
    await ensureNeonRuntimeSchema(sql as never);
    const statements = unsafe.mock.calls.map(([query]) => query as string);
    expect(statements.some((query) => query.includes("CREATE SCHEMA IF NOT EXISTS plp_runtime"))).toBe(true);
    expect(statements.some((query) => query.includes("CREATE TABLE IF NOT EXISTS plp_runtime.documents"))).toBe(true);
    expect(statements.some((query) => query.includes("USING gin (payload jsonb_path_ops)"))).toBe(true);
    expect(statements.some((query) => query.includes("whatsappPhoneNormalized"))).toBe(true);
    expect(unsafe).toHaveBeenCalledTimes(statements.length);
  });
});
