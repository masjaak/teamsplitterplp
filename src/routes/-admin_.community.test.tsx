import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useQueryMock = vi.fn();
const useAdminMutationMock = vi.fn((_fn?: unknown) => vi.fn(async () => ({ ok: true })));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (config: unknown) => config,
}));

vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
}));

vi.mock("convex/server", () => ({
  componentsGeneric: () => ({}),
  anyApi: {
    auth: {
      getCurrentAdminAccess: "auth:getCurrentAdminAccess",
    },
    community: {
      getAdminCommunitySettings: "community:getAdminCommunitySettings",
      upsertCommunitySettings: "community:upsertCommunitySettings",
      generateCommunityImageUploadUrl: "community:generateCommunityImageUploadUrl",
      setHeroImage: "community:setHeroImage",
      clearHeroImage: "community:clearHeroImage",
      setChampionPhoto: "community:setChampionPhoto",
      clearChampionPhoto: "community:clearChampionPhoto",
      createUpcomingEventSlide: "community:createUpcomingEventSlide",
      updateUpcomingEventSlide: "community:updateUpcomingEventSlide",
      deleteUpcomingEventSlide: "community:deleteUpcomingEventSlide",
      reorderUpcomingEventSlides: "community:reorderUpcomingEventSlides",
      toggleUpcomingEventSlide: "community:toggleUpcomingEventSlide",
      createChampionShowcaseSlide: "community:createChampionShowcaseSlide",
      updateChampionShowcaseSlide: "community:updateChampionShowcaseSlide",
      deleteChampionShowcaseSlide: "community:deleteChampionShowcaseSlide",
      reorderChampionShowcaseSlides: "community:reorderChampionShowcaseSlides",
      toggleChampionShowcaseSlide: "community:toggleChampionShowcaseSlide",
    },
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/lib/admin-auth", () => ({
  getAdminToken: () => "0123456789abcdef0123456789abcdef",
}));

vi.mock("@/lib/use-admin-mutation", () => ({
  useAdminMutation: (arg: unknown) => useAdminMutationMock(arg),
}));

vi.mock("@/lib/use-slow-loading", () => ({
  useSlowLoading: () => false,
}));

vi.mock("@/components/admin/AdminLoginGate", () => ({
  AdminLoginGate: () => React.createElement("div", null, "Admin Login"),
}));

vi.mock("@/components/admin/AdminNav", () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
}));

import { CommunityForm, CommunitySettingsAccessGate } from "./admin_.community";

beforeEach(() => {
  useQueryMock.mockReset();
  useAdminMutationMock.mockClear();
  vi.stubGlobal("window", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});

function renderCommunityForm(settings: unknown) {
  useQueryMock.mockReturnValue(settings);
  return renderToStaticMarkup(React.createElement(CommunityForm));
}

describe("CommunityForm safety", () => {
  it("renders safely with the old community settings shape", () => {
    const html = renderCommunityForm({
      heroImageUrl: null,
      introText: "PLP",
      championPhotoUrl: null,
      championTeamName: "Legacy Team",
      championCaption: "Legacy Caption",
    });

    expect(html).toContain("Community Settings");
    expect(html).not.toContain("Upcoming Event Slider");
    expect(html).toContain("Belum ada champion showcase slide.");
    expect(html).not.toContain("Legacy Champion Fallback");
  });

  it("does not expose the deprecated community Upcoming Event editor", () => {
    const html = renderCommunityForm({
      ...{
        heroImageUrl: null,
        introText: null,
        sosmedLinks: [],
        adminWhatsappNumber: null,
        championPhotoUrl: null,
        championTeamName: null,
        championCaption: null,
        championShowcases: [],
      },
      upcomingEvents: undefined,
    });

    expect(html).not.toContain("Upcoming Event Slider");
    expect(useAdminMutationMock).not.toHaveBeenCalledWith("community:createUpcomingEventSlide");
  });

  it("renders safely when championShowcases is undefined", () => {
    const html = renderCommunityForm({
      ...{
        heroImageUrl: null,
        introText: null,
        sosmedLinks: [],
        adminWhatsappNumber: null,
        championPhotoUrl: null,
        championTeamName: null,
        championCaption: null,
        upcomingEvents: [],
      },
      championShowcases: undefined,
    });

    expect(html).toContain("Champion Showcase Slider");
    expect(html).toContain("Belum ada champion showcase slide.");
  });

  it("does not expose the editor to an active admin without community_settings", () => {
    useQueryMock.mockReturnValue({ role: "admin", status: "active", permissions: [] });
    const html = renderToStaticMarkup(
      React.createElement(CommunitySettingsAccessGate, {
        children: React.createElement("p", null, "editor"),
      }),
    );

    expect(html).toContain("Akses Community Settings diperlukan");
    expect(html).not.toContain("editor");
  });

  it("keeps the canonical editor reachable for the community capability", () => {
    useQueryMock.mockReturnValue({
      role: "admin",
      status: "active",
      permissions: ["community_settings"],
    });
    const html = renderToStaticMarkup(
      React.createElement(CommunitySettingsAccessGate, {
        children: React.createElement("p", null, "editor"),
      }),
    );

    expect(html).toContain("editor");
  });
});
