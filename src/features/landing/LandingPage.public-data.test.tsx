// @vitest-environment happy-dom
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PublicLanding } from "./LandingPage";
const receive = vi.hoisted(() => vi.fn());
vi.mock("./LandingPageContent", () => ({
  PublicLandingContent: (props: unknown) => {
    receive(props);
    return null;
  },
}));
vi.mock("./landingPublicApi", () => ({
  landingPublicApiConfig: () => ({ url: "https://example.com/public-summary", key: "public" }),
  landingDistributionConfig: () => ({
    url: "https://example.com/plp-runtime",
    key: "public",
    body: "{}",
  }),
  parseLiveDistribution: (body: { value?: unknown }) => body.value ?? null,
  landingRuntimeQueryConfig: (_env: unknown, path: string) => ({
    url: `https://example.com/community-settings?${path}`,
    key: "public",
    body: "{}",
  }),
  parsePublishedChampionShowcases: (body: { published?: unknown[] }) => body.published ?? [],
  parsePublishedLandingSlots: (body: { slots?: unknown }) => body.slots ?? {},
  parsePublishedMerchShowcase: (body: { products?: unknown[] }) => body.products ?? [],
}));
vi.mock("@/components/RouteErrorBoundary", () => ({
  RouteErrorBoundary: ({ children }: { children: React.ReactNode }) => children,
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  receive.mockClear();
});
it("forwards only public supplied stories, champions and author avatars without profile lookups", async () => {
  const photoStories = {
    status: "ready",
    items: [
      {
        id: "published-photo",
        imageUrl: "https://example.com/photo.webp",
        label: "Published",
        altText: "Authorized member story",
        description: "Public story",
      },
    ],
  };
  const championShowcases = [{ id: "published-winner" }];
  const reviews = [
    {
      displayName: "Actual Author",
      username: "@actual",
      roleLabel: "Member PLP",
      reviewText: "Actual review",
      avatarUrl: "https://example.com/actual-author.webp",
    },
  ];
  const fetcher = vi.fn((url: string) =>
    Promise.resolve(url.endsWith("plp-runtime") ? { ok: true, json: async () => ({}) } : summary),
  );
  const summary = {
    ok: true,
    json: async () => ({
      signedInMembersCount: 1,
      uniqueCitiesCount: 1,
      activeRoomCount: 0,
      seasonCount: 3,
      photoStories,
      championShowcases,
      reviews,
    }),
  };
  vi.stubGlobal("fetch", fetcher);
  render(<PublicLanding />);
  await waitFor(() =>
    expect(receive).toHaveBeenLastCalledWith(
      expect.objectContaining({
        photoStories,
        settings: expect.objectContaining({ championShowcases }),
        reviews,
      }),
    ),
  );
  // summary RPC + live distribution + champion showcases + landing asset slots + merch showcase
  expect(fetcher).toHaveBeenCalledTimes(5);
});

it("feeds merch products published in Admin to the landing merch section", async () => {
  const products = [{ slug: "kaos-baru", name: "Kaos Baru", createdAt: 2 }];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        url.includes("merch:getLandingShowcase")
          ? { ok: true, json: async () => ({ products }) }
          : { ok: false, json: async () => ({}) },
      ),
    ),
  );
  render(<PublicLanding />);
  await waitFor(() =>
    expect(receive).toHaveBeenLastCalledWith(
      expect.objectContaining({ showcaseProducts: products }),
    ),
  );
});

it("feeds published Landing Assets slots to the community image and photo stories", async () => {
  const editorial = { imageUrl: "https://media.example/e.webp", altText: "E", caption: null };
  const photo = { imageUrl: "https://media.example/p.webp", altText: "Alt P", caption: "Cap P" };
  const slots = { community_editorial_visual: [editorial], photo_story_visual: [photo] };
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        url.includes("landingAssets:listPublic")
          ? { ok: true, json: async () => ({ slots }) }
          : { ok: false, json: async () => ({}) },
      ),
    ),
  );
  render(<PublicLanding />);
  await waitFor(() =>
    expect(receive).toHaveBeenLastCalledWith(
      expect.objectContaining({
        communityImage: editorial,
        photoStories: {
          status: "ready",
          items: [
            {
              id: "photo_story_visual-0",
              imageUrl: "https://media.example/p.webp",
              label: "Cap P",
              altText: "Alt P",
              description: "",
            },
          ],
        },
      }),
    ),
  );
});

it("leaves the community image and photo stories untouched without a publication", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve({ ok: true, json: async () => ({}) })),
  );
  render(<PublicLanding />);
  await waitFor(() => expect(receive).toHaveBeenCalled());
  expect(receive).toHaveBeenLastCalledWith(
    expect.objectContaining({
      communityImage: undefined,
      photoStories: undefined,
      showcaseProducts: undefined,
    }),
  );
});

it("adds champion showcases published in Admin to the landing champions", async () => {
  const published = [{ id: "admin-season-4", updatedAt: 2 }];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        url.includes("community:getCommunitySettings")
          ? { ok: true, json: async () => ({ published }) }
          : { ok: false, json: async () => ({}) },
      ),
    ),
  );
  render(<PublicLanding />);
  await waitFor(() =>
    expect(receive).toHaveBeenLastCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({ championShowcases: published }),
      }),
    ),
  );
});

it("keeps the verified champion archive when the settings request fails", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("offline"))),
  );
  render(<PublicLanding />);
  await waitFor(() =>
    expect(receive).toHaveBeenLastCalledWith(expect.objectContaining({ distError: true })),
  );
  expect(receive).toHaveBeenLastCalledWith(expect.objectContaining({ settings: undefined }));
});

it("feeds the landing map from the canonical live distribution and flags failures", async () => {
  const dist = { totalMembers: 4, totalClaimed: 0, totalCities: 2, totalProvinces: 1, cities: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        url.endsWith("plp-runtime")
          ? { ok: true, json: async () => ({ value: dist }) }
          : { ok: false, json: async () => ({}) },
      ),
    ),
  );
  render(<PublicLanding />);
  await waitFor(() =>
    expect(receive).toHaveBeenLastCalledWith(expect.objectContaining({ dist, distError: false })),
  );
  cleanup();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("offline"))),
  );
  render(<PublicLanding />);
  await waitFor(() =>
    expect(receive).toHaveBeenLastCalledWith(expect.objectContaining({ distError: true })),
  );
});
