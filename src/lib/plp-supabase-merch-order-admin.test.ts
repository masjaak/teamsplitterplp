import { describe, expect, it, vi } from "vitest";
import {
  getSupabaseDevMerchOrderingReadiness,
  setSupabaseDevMerchOrderingMode,
} from "./plp-supabase-merch-order-admin";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_PUBLIC_MERCH: "true",
  VITE_PLP_SUPABASE_MERCH_ORDERS: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_orders_test",
};

const readiness = {
  ready: true,
  issues: [],
  catalogAuthorityTransferred: true,
  orderingMode: "disabled" as const,
  sourceMode: "managed" as const,
  orderableProductCount: 1,
  activeVariantCount: 2,
  pricedVariantCount: 2,
};

describe("Supabase DEV merch ordering admin adapter", () => {
  it("reads readiness and changes mode through the session-checked admin edge", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body)) as { operation: string };
      const result =
        request.operation === "getMerchOrderingReadiness"
          ? readiness
          : { ok: true, orderingMode: "request_order" };
      return { ok: true, status: 200, json: async () => ({ result }) };
    }) as unknown as typeof fetch;

    await expect(
      getSupabaseDevMerchOrderingReadiness(env, "a".repeat(64), fetcher),
    ).resolves.toEqual(readiness);
    await expect(
      setSupabaseDevMerchOrderingMode(env, "a".repeat(64), "request_order", fetcher),
    ).resolves.toEqual({ ok: true, orderingMode: "request_order" });

    const requests = vi.mocked(fetcher).mock.calls.map(([, init]) =>
      JSON.parse(String(init?.body)),
    );
    expect(requests).toEqual([
      { operation: "getMerchOrderingReadiness", args: { adminToken: "a".repeat(64) } },
      {
        operation: "setMerchOrderingMode",
        args: { adminToken: "a".repeat(64), orderingMode: "request_order" },
      },
    ]);
    expect(JSON.stringify(requests)).not.toContain("service_role");
  });

  it("refuses missing admin sessions and non-staging runtimes before fetch", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    await expect(getSupabaseDevMerchOrderingReadiness(env, "", fetcher)).rejects.toThrow();
    await expect(
      getSupabaseDevMerchOrderingReadiness(
        { ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" },
        "a".repeat(64),
        fetcher,
      ),
    ).rejects.toThrow(/staging/i);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
