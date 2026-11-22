import { describe, expect, it, vi } from "vitest";
import {
  getSupabaseDevMerchCheckoutPreview,
  getSupabaseDevMerchOrderByNumber,
  isSupabaseDevMerchOrdersEnabled,
  submitSupabaseDevMerchOrder,
} from "./plp-supabase-merch-orders";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_PUBLIC_MERCH: "true",
  VITE_PLP_SUPABASE_MERCH_ORDERS: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_orders_test",
};
const token = "clerk-session-jwt";
const publicId = "10000000-0000-4000-8000-000000000001";
const preview = {
  ok: true,
  error: null,
  orderingMode: "request_order",
  lines: [
    {
      variantId: "merchProductVariants:variant-1",
      quantity: 2,
      productSlug: "jersey-plp",
      productName: "Jersey Pak Login Pak",
      variantName: "M",
      sizeLabel: "M",
      colorLabel: null,
      sku: "JERSEY-M",
      unitPrice: 150000,
      lineTotal: 300000,
      coverMediaId: publicId,
      valid: true,
      error: null,
    },
  ],
  subtotal: 300000,
  totalQuantity: 2,
  lineCount: 1,
  currency: "IDR",
};
const receipt = {
  orderNumber: "PLP-20261122-ABC123",
  status: "submitted",
  currency: "IDR",
  subtotalAmount: 300000,
  totalAmount: 300000,
  totalQuantity: 2,
  lineCount: 1,
  contactName: "Member One",
  contactPhone: "6281234567890",
  customerNote: null,
  submittedAt: 1,
  createdAt: 1,
  items: [
    {
      productSlugSnapshot: "jersey-plp",
      productNameSnapshot: "Jersey Pak Login Pak",
      variantNameSnapshot: "M",
      sizeLabelSnapshot: "M",
      colorLabelSnapshot: null,
      skuSnapshot: "JERSEY-M",
      unitPriceAmount: 150000,
      quantity: 2,
      lineTotalAmount: 300000,
      coverMediaIdSnapshot: publicId,
    },
  ],
  events: [{ eventType: "order_submitted", actorRole: "member", createdAt: 1 }],
};

describe("Supabase DEV merch order request", () => {
  it("requires both staging catalog and order flags", () => {
    expect(isSupabaseDevMerchOrdersEnabled(env)).toBe(true);
    expect(
      isSupabaseDevMerchOrdersEnabled({ ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" }),
    ).toBe(false);
    expect(
      isSupabaseDevMerchOrdersEnabled({ ...env, VITE_PLP_SUPABASE_PUBLIC_MERCH: undefined }),
    ).toBe(false);
    expect(
      isSupabaseDevMerchOrdersEnabled({ ...env, VITE_PLP_SUPABASE_MERCH_ORDERS: undefined }),
    ).toBe(false);
  });

  it("uses a Clerk token and maps only server-resolved preview data", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => preview,
    })) as unknown as typeof fetch;
    const result = await getSupabaseDevMerchCheckoutPreview(
      env,
      [{ variantId: "merchProductVariants:variant-1", quantity: 2 }],
      async () => token,
      fetcher,
    );
    expect(result.lines[0].coverUrl).toContain(`/plp-media?publicId=${publicId}`);
    expect(result.subtotal).toBe(300000);
    const [url, init] = vi.mocked(fetcher).mock.calls[0];
    expect(String(url)).toContain("/rest/v1/rpc/plp_merch_checkout_preview_v1");
    expect(init?.headers).toMatchObject({
      Authorization: `Bearer ${token}`,
      apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      p_lines: [{ variantId: "merchProductVariants:variant-1", quantity: 2 }],
    });
    expect(String(init?.body)).not.toContain("unitPrice");
    expect(String(init?.body)).not.toContain("ownerSubject");
  });

  it("submits without trusting client identity or price and reads back an owner-scoped receipt", async () => {
    const fetcher = vi.fn(async (url: RequestInfo | URL) => ({
      ok: true,
      status: 200,
      json: async () =>
        String(url).endsWith("plp_submit_merch_order_v1")
          ? {
              orderId: "merchOrders:supabase:order-1",
              orderNumber: receipt.orderNumber,
              created: true,
            }
          : receipt,
    })) as unknown as typeof fetch;
    const request = {
      lines: [{ variantId: "merchProductVariants:variant-1", quantity: 2 }],
      contactName: "Member One",
      contactPhone: "081234567890",
      idempotencyKey: "checkout-attempt-1",
    };
    await expect(
      submitSupabaseDevMerchOrder(env, request, async () => token, fetcher),
    ).resolves.toMatchObject({ created: true, orderNumber: receipt.orderNumber });
    await expect(
      getSupabaseDevMerchOrderByNumber(env, receipt.orderNumber, async () => token, fetcher),
    ).resolves.toMatchObject({ orderNumber: receipt.orderNumber, items: [{ quantity: 2 }] });
    const submitBody = JSON.parse(String(vi.mocked(fetcher).mock.calls[0][1]?.body));
    expect(submitBody).toEqual({ p_order: request });
    expect(JSON.stringify(submitBody)).not.toContain("clerkUserId");
    expect(JSON.stringify(submitBody)).not.toContain("priceAmount");
  });

  it("rejects missing sessions and malformed server responses before use", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    await expect(
      getSupabaseDevMerchCheckoutPreview(env, [], async () => null, fetcher),
    ).rejects.toThrow(/authenticated Clerk session/);
    expect(fetcher).not.toHaveBeenCalled();
    const leaked = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ...receipt, ownerSubject: "private" }),
    })) as unknown as typeof fetch;
    await expect(
      getSupabaseDevMerchOrderByNumber(env, receipt.orderNumber, async () => token, leaked),
    ).rejects.toThrow();
  });
});
