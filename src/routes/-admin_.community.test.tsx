// @vitest-environment happy-dom

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const useQueryMock = vi.fn();
const useAdminMutationMock = vi.fn(
  (_fn?: unknown): ((...args: unknown[]) => Promise<unknown>) => async () => ({ ok: true }),
);

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (config: unknown) => config,
}));

vi.mock("convex/react", () => ({
  useConvex: () => ({ query: vi.fn() }),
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

import { ChampionShowcaseSlideEditor } from "@/features/admin/community/components/ChampionShowcaseSlideEditor";
import { CommunityForm } from "@/features/admin/community/CommunityForm";
import { CommunitySettingsAccessGate } from "@/features/admin/community/CommunitySettingsAccessGate";

beforeEach(() => {
  useQueryMock.mockReset();
  useAdminMutationMock.mockReset();
  useAdminMutationMock.mockImplementation(() => vi.fn(async () => ({ ok: true })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderCommunityForm(
  settings: unknown,
  props: { diagnosticsEnabled?: boolean; adminRole?: string; canCommunitySettings?: boolean } = {},
) {
  useQueryMock.mockReturnValue(settings);
  return renderToStaticMarkup(React.createElement(CommunityForm, props));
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

  it("shows Season 3 upload diagnostics only for Superadmin", () => {
    const settings = {
      heroImageUrl: null,
      introText: null,
      sosmedLinks: [],
      adminWhatsappNumber: null,
      championPhotoUrl: null,
      championTeamName: null,
      championCaption: null,
      upcomingEvents: [],
      championShowcases: [
        {
          id: "champion-season-3",
          seasonLabel: "Season 3",
          title: "",
          subtitle: null,
          championTeamName: "Season 3 Winner",
          imageUrl: null,
          mobileImageUrl: null,
          ctaLabel: null,
          ctaHref: null,
          isActive: true,
          sortOrder: 3,
          hasImage: false,
          hasImageStorageId: false,
          willAppearOnHomepage: false,
          warning: null,
          updatedAt: 7,
        },
      ],
    };

    const superadminHtml = renderCommunityForm(settings, {
      diagnosticsEnabled: true,
      adminRole: "superadmin",
      canCommunitySettings: true,
    });
    expect(superadminHtml).toContain("Season 3 Banner upload diagnostic");
    expect(superadminHtml).toContain("champion-season-3");
    expect(superadminHtml).toContain("imageStorageId exists: NO");

    const adminHtml = renderCommunityForm(settings, {
      diagnosticsEnabled: false,
      adminRole: "admin",
      canCommunitySettings: true,
    });
    expect(adminHtml).not.toContain("Season 3 Banner upload diagnostic");
  });

  it("creates one missing Season 3 record and captures its stable ID", async () => {
    useQueryMock.mockReturnValue({ championShowcases: [] });
    const create = vi.fn(async () => ({ id: "created-season-3", ok: true }));
    useAdminMutationMock.mockImplementation((reference) =>
      reference === "community:createChampionShowcaseSlide"
        ? create
        : vi.fn(async () => ({ ok: true })),
    );
    const props = {
      diagnosticsEnabled: true,
      adminRole: "superadmin",
      canCommunitySettings: true,
    };
    const { rerender } = render(<CommunityForm {...props} />);

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("Stable ID: created-season-3")).toBeTruthy());
    rerender(<CommunityForm {...props} />);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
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
    hasImageStorageId: false,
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
    await waitFor(() => expect(onUpload).toHaveBeenCalledWith(image, "desktop", slide.updatedAt));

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

  it("reports the selected File and exact showcase stable ID from Banner onChange", () => {
    const onFileSelected = vi.fn();
    const file = new File(["image-a"], "image-a.png", { type: "image/png" });
    render(
      <ChampionShowcaseSlideEditor
        slide={slide}
        isFirst
        isLast
        onSave={vi.fn(async () => ({ ok: true }))}
        onDelete={vi.fn(async () => ({ ok: true }))}
        onUpload={vi.fn(async () => "storageId-A")}
        onToggle={vi.fn(async () => ({ ok: true }))}
        onMove={vi.fn(async () => ({ ok: true }))}
        onFileSelected={onFileSelected}
      />,
    );

    fireEvent.change(screen.getByLabelText("Banner"), { target: { files: [file] } });

    expect(onFileSelected).toHaveBeenCalledWith(file, slide.id, false, slide.updatedAt);
  });

  it("allows selecting the same filename again after the first upload completes", async () => {
    const onUpload = vi.fn(async () => "storageId-A");
    render(
      <ChampionShowcaseSlideEditor
        slide={slide}
        isFirst
        isLast
        onSave={vi.fn(async () => ({ ok: true }))}
        onDelete={vi.fn(async () => ({ ok: true }))}
        onUpload={onUpload}
        onToggle={vi.fn(async () => ({ ok: true }))}
        onMove={vi.fn(async () => ({ ok: true }))}
      />,
    );
    const banner = screen.getByLabelText("Banner") as HTMLInputElement;
    const file = new File(["image-a"], "same-name.png", { type: "image/png" });

    fireEvent.change(banner, { target: { files: [file] } });
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(banner.disabled).toBe(false));
    expect(banner.value).toBe("");

    fireEvent.change(banner, { target: { files: [file] } });
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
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
    await waitFor(() => expect(onUpload).toHaveBeenCalledWith(imageA, "desktop", slide.updatedAt));
    fireEvent.change(banner, { target: { files: [imageB] } });
    await waitFor(() => expect(onUpload).toHaveBeenCalledWith(imageB, "desktop", slide.updatedAt));
    fireEvent.click(screen.getByRole("button", { name: "Simpan Showcase" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ imageStorageId: "storageId-B" }));
  });

  it.each([
    {
      target: "desktop" as const,
      label: "Banner",
      imageStorageId: "imageStorageId",
      imageUrl: "https://storage.example/remote-desktop",
    },
    {
      target: "mobile" as const,
      label: "Mobile",
      imageStorageId: "mobileImageStorageId",
      imageUrl: "https://storage.example/remote-mobile",
    },
  ])("does not restore a stale $target image after reactive replacement", async ({
    target,
    label,
    imageStorageId,
    imageUrl,
  }) => {
    const onSave = vi.fn(async (_payload: unknown) => ({ ok: true }));
    const onUpload = vi.fn(async () => `stale-${target}-storage-id`);
    const props = {
      isFirst: true,
      isLast: true,
      onSave,
      onDelete: vi.fn(async () => ({ ok: true })),
      onUpload,
      onToggle: vi.fn(async () => ({ ok: true })),
      onMove: vi.fn(async () => ({ ok: true })),
    };
    const view = render(<ChampionShowcaseSlideEditor slide={slide} {...props} />);

    fireEvent.change(screen.getByLabelText(label), {
      target: { files: [new File([`${target}-image`], `${target}.png`, { type: "image/png" })] },
    });
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));

    view.rerender(
      <ChampionShowcaseSlideEditor
        slide={{
          ...slide,
          imageUrl: target === "desktop" ? imageUrl : slide.imageUrl,
          mobileImageUrl: target === "mobile" ? imageUrl : slide.mobileImageUrl,
          hasImageStorageId: true,
          updatedAt: slide.updatedAt + 1,
        }}
        {...props}
      />,
    );
    fireEvent.change(screen.getByLabelText("Champion Team"), {
      target: { value: "Local metadata edit" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Showcase" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0]).not.toHaveProperty(
      imageStorageId,
      `stale-${target}-storage-id`,
    );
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

  it("uploads a new row to its own ID without creating another showcase", async () => {
    const settings = {
      heroImageUrl: null,
      introText: null,
      sosmedLinks: [],
      adminWhatsappNumber: null,
      championPhotoUrl: null,
      championTeamName: null,
      championCaption: null,
      upcomingEvents: [],
      championShowcases: [
        { ...slide, id: "existing-season-1", seasonLabel: "Season 1", championTeamName: "Winner 1" },
        { ...slide, id: "new-showcase-2", seasonLabel: "Season Baru", championTeamName: "Tim Juara" },
      ],
    };
    useQueryMock.mockReturnValue(settings);
    const update = vi.fn(async () => ({ ok: true }));
    const create = vi.fn(async () => ({ id: "unexpected-showcase" }));
    const generateUploadUrl = vi.fn(async () => "https://storage.example/signed-upload");
    useAdminMutationMock.mockImplementation((reference) => {
      if (reference === "community:updateChampionShowcaseSlide") return update;
      if (reference === "community:createChampionShowcaseSlide") return create;
      if (reference === "community:generateCommunityImageUploadUrl") return generateUploadUrl;
      return vi.fn(async () => ({ ok: true }));
    });
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ storageId: "new-row-storage-id" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<CommunityForm />);

    const bannerInputs = screen.getAllByLabelText("Banner");
    fireEvent.change(bannerInputs[1]!, {
      target: { files: [new File(["image-b"], "new-row.png", { type: "image/png" })] },
    });

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({
        id: "new-showcase-2",
        imageStorageId: "new-row-storage-id",
      }),
    );
    expect(generateUploadUrl).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalledWith(
      expect.objectContaining({ id: "existing-season-1" }),
    );
  });
});
