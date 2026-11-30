import { describe, expect, it, vi } from "vitest";
import type { QueryCtx } from "./_generated/server";
import { readOpsDashboard } from "./hermesOpsReadModel";

describe("Hermes overview read budget", () => {
  it("reads only agent and feature tables for the compact dashboard card", async () => {
    const query = vi.fn((_table: string) => {
      const builder = {
        withIndex: () => builder,
        order: () => builder,
        take: async () => [],
        collect: async () => [],
        first: async () => null,
        unique: async () => null,
      };
      return builder;
    });
    const ctx = { db: { query } } as unknown as QueryCtx;

    const snapshot = await readOpsDashboard(ctx, undefined, true);

    expect(query.mock.calls.map(([table]) => table)).toEqual([
      "hermesAgents",
      "hermesFeatureFlags",
    ]);
    expect(snapshot).toMatchObject({ agent: null, runtimeHealth: "unknown" });
    expect(snapshot.features.length).toBeGreaterThan(0);
    expect(snapshot.events).toEqual([]);
    expect(snapshot.observability).toBeUndefined();
    expect(snapshot.webSystem).toBeUndefined();
  });
});
