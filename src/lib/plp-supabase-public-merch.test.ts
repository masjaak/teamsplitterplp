import { afterEach, describe, expect, it, vi } from "vitest";

const realtime = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: realtime.createClient }));

import {
  getSupabaseDevPublicMerchCatalog,
  isSupabaseDevPublicMerchEnabled,
  subscribeToSupabaseDevPublicMerch,
} from "./plp-supabase-public-merch";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_PUBLIC_MERCH: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_merch_test",
};
const publicId = "10000000-0000-4000-8000-000000000001";
const product = {
  slug: "jersey-plp",
  name: "Jersey Pak Login Pak",
  category: "apparel",
  categoryLabel: "Apparel",
  status: "in_development",
  shortDescription: "Jersey komunitas PLP.",
  description: "Detail jersey.",
  story: null,
  priceAmount: null,
  priceLabel: "Harga akan diumumkan",
  sizeLabels: ["M", "L"],
  sizeGuideText: null,
  materials: null,
  careInstructions: null,
  productionNote: "Sampel sedang dibuat.",
  isFeatured: true,
  sortOrder: 1,
  isOrderable: false,
  variants: [],
  coverMediaId: publicId,
  images: [{ publicMediaId: publicId, alt: "Jersey depan", role: "cover", sortOrder: 0 }],
};
const catalog = {
  sourceMode: "managed",
  products: [product],
  featuredProduct: product,
  landingShowcase: [
    {
      slug: product.slug,
      name: product.name,
      category: product.category,
      categoryLabel: product.categoryLabel,
      status: product.status,
      shortDescription: product.shortDescription,
      priceLabel: product.priceLabel,
      isFeatured: true,
      landingSortOrder: 0,
      coverMediaId: publicId,
      coverAlt: "Jersey depan",
      images: [{ publicMediaId: publicId, alt: "Jersey depan", role: "cover", sortOrder: 0 }],
    },
  ],
  settings: { landingAutoplayEnabled: false, landingAutoplayIntervalMs: 4200 },
};

describe("Supabase DEV public merch catalog", () => {
  afterEach(() => realtime.createClient.mockReset());

  it("fails closed to staging and maps only public R2 aliases", async () => {
    expect(isSupabaseDevPublicMerchEnabled(env)).toBe(true);
    expect(
      isSupabaseDevPublicMerchEnabled({ ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" }),
    ).toBe(false);
    expect(
      isSupabaseDevPublicMerchEnabled({ ...env, VITE_PLP_SUPABASE_PUBLIC_MERCH: undefined }),
    ).toBe(false);
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => catalog,
    })) as unknown as typeof fetch;

    const result = await getSupabaseDevPublicMerchCatalog(env, fetcher);
    expect(result.sourceMode).toBe("managed");
    expect(result.products[0]).toMatchObject({
      id: "jersey-plp",
      slug: "jersey-plp",
      isOrderable: false,
      images: [
        {
          src: `https://rlbyswuwtbhssbicgeao.supabase.co/functions/v1/plp-media?publicId=${publicId}`,
        },
      ],
    });
    expect(result.featuredProduct?.slug).toBe("jersey-plp");
    expect(result.landingShowcase[0].coverUrl).toContain("plp-media?publicId=");
    expect(JSON.stringify(result)).not.toContain("publicMediaId");
    expect(JSON.stringify(result)).not.toContain("storageId");
    const [url, init] = vi.mocked(fetcher).mock.calls[0];
    expect(String(url)).toContain("/rest/v1/rpc/plp_public_merch_catalog_v1");
    expect(init?.headers).toMatchObject({ apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY });
  });

  it("rejects private fields and keeps Realtime invalidation cleanup scoped", async () => {
    const leaked = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ...catalog,
        products: [{ ...product, sourcePayload: { owner: "private" } }],
      }),
    })) as unknown as typeof fetch;
    await expect(getSupabaseDevPublicMerchCatalog(env, leaked)).rejects.toThrow();

    const channel = { on: vi.fn(), subscribe: vi.fn() };
    channel.on.mockReturnValue(channel);
    channel.subscribe.mockReturnValue(channel);
    const removeChannel = vi.fn(async () => "ok");
    realtime.createClient.mockReturnValue({ channel: vi.fn(() => channel), removeChannel });
    const onChange = vi.fn();
    const dispose = subscribeToSupabaseDevPublicMerch(env, onChange);
    await vi.waitFor(() => expect(realtime.createClient).toHaveBeenCalledOnce());
    expect(channel.on).toHaveBeenCalledWith(
      "postgres_changes",
      expect.objectContaining({ table: "plp_public_merch_signal_v1" }),
      expect.any(Function),
    );
    channel.on.mock.calls[0][2]();
    channel.subscribe.mock.calls[0][0]("SUBSCRIBED");
    expect(onChange).toHaveBeenCalledTimes(2);
    dispose?.();
    expect(removeChannel).toHaveBeenCalledWith(channel);
  });
});
