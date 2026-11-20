import { describe, expect, it, vi } from "vitest";
import { getSupabaseDevPortalStatus } from "./plp-supabase-public-portal";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
};

describe("Supabase DEV public portal status adapter", () => {
  it("reads only the public maintenance fields through the narrow RPC", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ portalStatus: "maintenance", portalMessage: "Pause", portalSubtext: "Later" }),
    })) as unknown as typeof fetch;
    expect(await getSupabaseDevPortalStatus(env, fetcher)).toEqual({
      portalStatus: "maintenance",
      portalMessage: "Pause",
      portalSubtext: "Later",
    });
    const [url, init] = vi.mocked(fetcher).mock.calls[0];
    expect(String(url)).toContain("/rpc/plp_public_portal_status_v1");
    expect(init?.headers).toEqual({
      apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      "Content-Type": "application/json",
      accept: "application/json",
    });
    expect(init?.body).toBe("{}");
  });

  it("returns a missing settings row as null and rejects other returned fields", async () => {
    const fetcher = vi.fn(async () => ({ ok: true, status: 200, json: async () => null })) as unknown as typeof fetch;
    await expect(getSupabaseDevPortalStatus(env, fetcher)).resolves.toBeNull();
    const extraField = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ portalStatus: "open", passwordHash: "x" }) })) as unknown as typeof fetch;
    await expect(getSupabaseDevPortalStatus(env, extraField)).rejects.toThrow();
  });

  it("refuses a non-DEV endpoint before issuing a request", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    await expect(getSupabaseDevPortalStatus({ ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" }, fetcher))
      .rejects.toThrow(/staging opt-in/);
    expect(vi.mocked(fetcher)).not.toHaveBeenCalled();
  });
});
