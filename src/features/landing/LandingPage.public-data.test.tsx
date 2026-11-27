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
  const fetcher = vi.fn().mockResolvedValue({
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
  });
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
  expect(fetcher).toHaveBeenCalledTimes(1);
});
