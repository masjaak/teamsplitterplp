import { beforeEach, describe, expect, it, vi } from "vitest";

const realtime = vi.hoisted(() => {
  const channel = { on: vi.fn(), subscribe: vi.fn() };
  const client = { channel: vi.fn(), removeChannel: vi.fn() };
  return { channel, client, createClient: vi.fn() };
});

vi.mock("@supabase/supabase-js", () => ({ createClient: realtime.createClient }));

import {
  getSupabaseDevPublicLandingAssets,
  isSupabaseDevPublicLandingAssetsEnabled,
  subscribeToSupabaseDevPublicLandingAssets,
} from "./plp-supabase-public-landing-assets";

const publicMediaId = "10000000-0000-4000-8000-000000000001";
const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_LANDING_ASSETS: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
};

const responseRows = [
  {
    slotKey: "hero_visual",
    label: "Hero Visual",
    section: "Hero",
    altText: "PLP hero",
    caption: null,
    isActive: true,
    updatedAt: 12,
    createdAt: 1,
    images: [
      {
        publicMediaId,
        directUrl: null,
        alt: "Burger image",
        caption: "Hero caption",
        sortOrder: 1,
        isActive: true,
        updatedAt: 12,
      },
    ],
  },
];
const eventRows = [
  {
    slideKey: "upcoming_event_charity_match",
    label: "Charity Match",
    description: "Fun match amal",
    altText: "Charity match banner",
    caption: "Dukung komunitas",
    sortOrder: 0,
    createdAt: 1,
    updatedAt: 12,
    images: [
      {
        publicMediaId,
        directUrl: null,
        alt: "Desktop banner",
        caption: "Dukung komunitas",
        sortOrder: 1,
        isActive: true,
        updatedAt: 12,
      },
      {
        publicMediaId: "20000000-0000-4000-8000-000000000002",
        directUrl: null,
        alt: "Mobile banner",
        caption: null,
        sortOrder: 2,
        isActive: true,
        updatedAt: 12,
      },
    ],
  },
];

describe("Supabase DEV public landing assets adapter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    realtime.channel.on.mockReturnValue(realtime.channel);
    realtime.channel.subscribe.mockReturnValue(realtime.channel);
    realtime.client.channel.mockReturnValue(realtime.channel);
    realtime.client.removeChannel.mockResolvedValue("ok");
    realtime.createClient.mockReturnValue(realtime.client);
  });

  it("maps public R2 aliases to image URLs without exposing storage IDs", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ assets: responseRows, upcomingEventSlides: eventRows }),
    })) as unknown as typeof fetch;

    const data = await getSupabaseDevPublicLandingAssets(env, fetcher);
    const mediaUrl =
      "https://rlbyswuwtbhssbicgeao.supabase.co/functions/v1/plp-media?publicId=" + publicMediaId;
    expect(data.assets[0]).toMatchObject({
      slotKey: "hero_visual",
      label: "Hero Visual",
      imageUrl: mediaUrl,
      images: [
        {
          imageUrl: mediaUrl,
          altText: "Burger image",
          caption: "Hero caption",
          sortOrder: 1,
          isActive: true,
        },
      ],
    });
    expect(data.upcomingEventSlides).toEqual([
      {
        id: "upcoming_event_charity_match",
        slideKey: "upcoming_event_charity_match",
        label: "Charity Match",
        description: "Fun match amal",
        altText: "Charity match banner",
        caption: "Dukung komunitas",
        imageUrl: mediaUrl,
        mobileImageUrl:
          "https://rlbyswuwtbhssbicgeao.supabase.co/functions/v1/plp-media?publicId=20000000-0000-4000-8000-000000000002",
        sortOrder: 0,
      },
    ]);
    expect(JSON.stringify(data)).not.toContain("publicMediaId");
    expect(JSON.stringify(data)).not.toContain("storageId");

    const [url, init] = vi.mocked(fetcher).mock.calls[0];
    expect(String(url)).toBe(
      "https://rlbyswuwtbhssbicgeao.supabase.co/rest/v1/rpc/plp_public_landing_assets_v1",
    );
    expect(init?.headers).toMatchObject({ apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY });
    expect(init?.body).toBe("{}");
  });

  it("requires an explicit staging flag and rejects private storage identifiers", async () => {
    expect(
      isSupabaseDevPublicLandingAssetsEnabled({
        ...env,
        VITE_PLP_SUPABASE_LANDING_ASSETS: undefined,
      }),
    ).toBe(false);
    expect(
      isSupabaseDevPublicLandingAssetsEnabled({
        ...env,
        VITE_PLP_RUNTIME_ENVIRONMENT: "production",
      }),
    ).toBe(false);

    const privateRows = [{ ...responseRows[0], storageId: "convex-private-storage-id" }];
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ assets: privateRows, upcomingEventSlides: [] }),
    })) as unknown as typeof fetch;
    await expect(getSupabaseDevPublicLandingAssets(env, fetcher)).rejects.toThrow();
  });

  it("does not promote a mobile event banner when its desktop image is unresolved", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        assets: [],
        upcomingEventSlides: [
          {
            ...eventRows[0],
            images: [
              {
                ...eventRows[0].images[0],
                publicMediaId: null,
                directUrl: "javascript:alert(1)",
              },
              eventRows[0].images[1],
            ],
          },
        ],
      }),
    })) as unknown as typeof fetch;
    const data = await getSupabaseDevPublicLandingAssets(env, fetcher);
    expect(data.upcomingEventSlides).toEqual([]);
  });

  it("refreshes the asset query when its safe Realtime signal changes and removes the channel", async () => {
    const onChange = vi.fn();
    const stop = subscribeToSupabaseDevPublicLandingAssets(env, onChange);
    await vi.waitFor(() => expect(realtime.createClient).toHaveBeenCalledOnce());
    expect(realtime.client.channel).toHaveBeenCalledWith("plp-public-landing-assets");
    const [event, filter, callback] = realtime.channel.on.mock.calls[0];
    expect(event).toBe("postgres_changes");
    expect(filter).toEqual({
      event: "UPDATE",
      schema: "public",
      table: "plp_public_landing_assets_invalidation_v1",
      filter: "id=eq.current",
    });
    (callback as () => void)();
    expect(onChange).toHaveBeenCalledOnce();
    stop?.();
    expect(realtime.client.removeChannel).toHaveBeenCalledWith(realtime.channel);
  });
});
