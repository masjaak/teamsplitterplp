// @vitest-environment happy-dom

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import {
  ChampionShowcaseSlideEditor,
  CommunityForm,
  CommunitySettingsAccessGate,
} from "./admin_.community";

beforeEach(() => {
  useQueryMock.mockReset();
  useAdminMutationMock.mockClear();
});

afterEach(() => cleanup());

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

describe("new champion showcase image persistence", () => {
  const slide = {
    id: "new-showcase-1",
    seasonLabel: "Season 3",
    title: "",
    subtitle: null,
    championTeamName: "Belum diisi",
    imageUrl: null,
    mobileImageUrl: null,
    ctaLabel: null,
    ctaHref: null,
    isActive: false,
    sortOrder: 1,
    hasImage: false,
    willAppearOnHomepage: false,
    warning: null,
    updatedAt: 1,
  };

  function renderEditor(onSave = vi.fn(async () => ({ ok: true }))) {
    const onUpload = vi.fn(async () => "storageId-A");
    render(
      <ChampionShowcaseSlideEditor
        slide={slide}
        isFirst
        isLast
        onSave={onSave}
        onDelete={vi.fn(async () => ({ ok: true }))}
        onUpload={onUpload}
        onToggle={vi.fn(async () => ({ ok: true }))}
        onMove={vi.fn(async () => ({ ok: true }))}
      />,
    );
    return { onSave, onUpload };
  }

  it("retains the uploaded storage ID when another new-showcase field changes", async () => {
    const onSave = vi.fn(async () => ({ ok: true }));
    const { onUpload } = renderEditor(onSave);
    const image = new File(["image-a"], "image-a.png", { type: "image/png" });

    fireEvent.change(screen.getByLabelText("Banner"), { target: { files: [image] } });
    await waitFor(() => expect(onUpload).toHaveBeenCalledWith(image, "desktop"));

    fireEvent.change(screen.getByLabelText("Champion Team"), {
      target: { value: "Season 3 Winner" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Showcase" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        championTeamName: "Season 3 Winner",
        imageStorageId: "storageId-A",
      }),
    );
  });

  it("sends the replacement storage ID in the save payload", async () => {
    const onSave = vi.fn(async () => ({ ok: true }));
    const onUpload = vi
      .fn()
      .mockResolvedValueOnce("storageId-A")
      .mockResolvedValueOnce("storageId-B");
    render(
      <ChampionShowcaseSlideEditor
        slide={slide}
        isFirst
        isLast
        onSave={onSave}
        onDelete={vi.fn(async () => ({ ok: true }))}
        onUpload={onUpload}
        onToggle={vi.fn(async () => ({ ok: true }))}
        onMove={vi.fn(async () => ({ ok: true }))}
      />,
    );
    const imageA = new File(["image-a"], "image-a.png", { type: "image/png" });
    const imageB = new File(["image-b"], "image-b.png", { type: "image/png" });
    const banner = screen.getByLabelText("Banner");

    fireEvent.change(banner, { target: { files: [imageA] } });
    await waitFor(() => expect(onUpload).toHaveBeenCalledWith(imageA, "desktop"));
    fireEvent.change(banner, { target: { files: [imageB] } });
    await waitFor(() => expect(onUpload).toHaveBeenCalledWith(imageB, "desktop"));
    fireEvent.click(screen.getByRole("button", { name: "Simpan Showcase" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ imageStorageId: "storageId-B" }));
  });

  it("renders the image from persisted readback data", () => {
    render(
      <ChampionShowcaseSlideEditor
        slide={{ ...slide, imageUrl: "https://storage.example/image-a", hasImage: true }}
        isFirst
        isLast
        onSave={vi.fn(async () => ({ ok: true }))}
        onDelete={vi.fn(async () => ({ ok: true }))}
        onUpload={vi.fn(async () => "storageId-A")}
        onToggle={vi.fn(async () => ({ ok: true }))}
        onMove={vi.fn(async () => ({ ok: true }))}
      />,
    );

    expect(screen.getByRole("img").getAttribute("src")).toBe("https://storage.example/image-a");
    expect(screen.queryByText("Image belum diisi")).toBeNull();
  });
});
