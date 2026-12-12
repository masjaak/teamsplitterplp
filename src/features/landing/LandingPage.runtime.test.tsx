// @vitest-environment happy-dom
// Regression: production serves /api/plp-runtime envelopes ({ status, value }). The landing once
// unwrapped them twice (parsers saw no status) and still read the 402 Supabase summary RPC, so the
// map, merch, reviews and Admin photo stories all fell back. Real parsers, no landingPublicApi mock.
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PublicLanding } from "./LandingPage";

const receive = vi.hoisted(() => vi.fn());
vi.mock("./LandingPageContent", () => ({
  PublicLandingContent: (props: unknown) => {
    receive(props);
    return null;
  },
}));
vi.mock("@/components/RouteErrorBoundary", () => ({
  RouteErrorBoundary: ({ children }: { children: React.ReactNode }) => children,
}));

const photo = "https://plp-media-prod.palevvi-bfg.workers.dev/kg202?sig=a";
const values: Record<string, unknown> = {
  "memberDirectory:getLiveMemberDistribution": {
    totalMembers: 585,
    totalCities: 90,
    totalProvinces: 24,
    cities: [{ city: "Bandung", province: "Jawa Barat", count: 9, lat: -6.9, lng: 107.6 }],
  },
  "landingAssets:listPublic": [
    {
      slotKey: "photo_story_visual",
      active: true,
      imageUploadedAt: Date.parse("2026-12-12T00:00:00Z"),
      images: [{ imageUrl: photo, altText: "Foto kegiatan", caption: null }],
    },
  ],
  "merch:getLandingShowcase": [
    { slug: "tee", name: "Tee", coverUrl: "https://media.example/tee.webp", createdAt: Date.parse("2026-12-01T00:00:00Z") },
  ],
  "community:getCommunitySettings": { championShowcases: [] },
  "landingStats:getLandingStats": {
    signedInMembersCount: 1020,
    uniqueCitiesCount: 90,
    activeRoomCount: 1,
    activeRoomLabel: "SQUAD CLASH",
    seasonCount: 9,
  },
  "publicReviews:listApproved": Array.from({ length: 25 }, (_, i) => ({
    displayName: `Member ${i}`,
    username: `@member${i}`,
    roleLabel: "Member PLP",
    reviewText: `Review ${i}`,
    avatarUrl: i === 0 ? "https://img.clerk.com/a" : "https://tracker.example/b.png",
    createdAt: i,
  })),
  "publicContent:publicTournamentList": [{ id: "t1", title: "SQUAD CLASH", status: "Open" }],
};

const fetcher = vi.fn(async (url: string, init?: RequestInit): Promise<unknown> => {
  if (url !== "/api/plp-runtime") return { ok: false, status: 402, json: async () => ({}) };
  const { path } = JSON.parse(String(init?.body)) as { path: string };
  return { ok: true, json: async () => ({ status: "success", value: values[path] }) };
});

beforeEach(() => {
  vi.stubEnv("VITE_PLP_RUNTIME_ENVIRONMENT", "production");
  vi.stubEnv("VITE_PLP_RUNTIME_URL", "/api/plp-runtime");
  vi.stubEnv("VITE_SUPABASE_URL", "https://suvtgnqkjbafvaqcnpes.supabase.co");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  receive.mockClear();
  fetcher.mockClear();
});

it("renders every landing section from runtime envelopes without the Supabase RPC", async () => {
  render(<PublicLanding />);
  await waitFor(() =>
    expect(receive).toHaveBeenLastCalledWith(
      expect.objectContaining({
        publicDataError: false,
        distError: false,
        dist: expect.objectContaining({ totalMembers: 585, totalCities: 90, totalProvinces: 24 }),
        showcaseProducts: [expect.objectContaining({ slug: "tee" })],
        photoStories: {
          status: "ready",
          items: [expect.objectContaining({ imageUrl: photo, altText: "Foto kegiatan" })],
        },
        stats: expect.objectContaining({ signedInMembersCount: 1020, seasonCount: 9 }),
        tournaments: [expect.objectContaining({ id: "t1" })],
        reviews: expect.any(Array),
      }),
    ),
  );
  const { reviews } = receive.mock.lastCall![0] as { reviews: { avatarUrl?: string }[] };
  // Same contract as the retired summary RPC: newest 20, Clerk avatars only.
  expect(reviews).toHaveLength(20);
  expect(reviews[0].avatarUrl).toBe("https://img.clerk.com/a");
  expect(reviews[1].avatarUrl).toBeUndefined();
  expect(fetcher.mock.calls.every(([url]) => url === "/api/plp-runtime")).toBe(true);
});

it("reports the public data error when a runtime summary query fails", async () => {
  fetcher.mockImplementation(async (_url: string, init?: RequestInit) => {
    const { path } = JSON.parse(String(init?.body)) as { path: string };
    return path === "publicReviews:listApproved"
      ? { ok: true, json: async () => ({ status: "error", errorMessage: "boom" }) }
      : { ok: true, json: async () => ({ status: "success", value: values[path] }) };
  });
  render(<PublicLanding />);
  await waitFor(() =>
    expect(receive).toHaveBeenLastCalledWith(expect.objectContaining({ publicDataError: true })),
  );
});

it("ends merch loading when no product is published on the landing", async () => {
  const published = values["merch:getLandingShowcase"];
  // Live case 2026-12-12: one product, created before the cutoff, never toggled Show on landing.
  values["merch:getLandingShowcase"] = [
    { slug: "old-tee", name: "Old Tee", coverUrl: "https://media.example/o.webp", createdAt: Date.parse("2026-07-22T00:00:00Z") },
  ];
  try {
    render(<PublicLanding />);
    await waitFor(() =>
      expect(receive).toHaveBeenLastCalledWith(expect.objectContaining({ showcaseProducts: [] })),
    );
  } finally {
    values["merch:getLandingShowcase"] = published;
  }
});
