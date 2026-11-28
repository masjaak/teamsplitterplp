// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LandingActivityCards } from "./LandingActivityCards";
import { LandingPhotoStories } from "./LandingPhotoStories";
import type { EditorialRecord } from "./landingEditorialTypes";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: ComponentProps<"a"> & { to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

const records = (count: number): EditorialRecord[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `id-${index}`,
    label: `Cerita ${index}`,
    description: `Keterangan ${index}`,
    altText: `Foto ${index}`,
    imageUrl: index === 0 ? null : `/photo-${index}.webp`,
    destination: index % 2 === 0 ? "/jadwal" : null,
  }));

const ready = (items: EditorialRecord[]) => ({ status: "ready" as const, items });

describe("published activity cards", () => {
  it.each([0, 1, 2, 3, 4, 20])("renders all %i items without a presentation cap", (count) => {
    const items = records(count);
    render(<LandingActivityCards collection={ready(items)} />);
    expect(document.querySelectorAll(".plp-editorial-activity-card")).toHaveLength(count);
  });

  it("keeps the Activity composition and established destinations when no records are published", () => {
    const { rerender } = render(<LandingActivityCards collection={{ status: "empty" }} />);

    for (const collection of [{ status: "empty" as const }, ready([])]) {
      rerender(<LandingActivityCards collection={collection} />);
      expect(document.querySelector("#mabar.plp-activity-section")).not.toBeNull();
      expect(screen.getByRole("heading", { name: /beda kota.*satu room/i })).toBeTruthy();
      expect(screen.getByRole("status").textContent).toMatch(/belum ada kegiatan terbit/i);
      expect(document.querySelectorAll(".plp-editorial-activity-card")).toHaveLength(0);
      expect(
        screen.getByRole("navigation", { name: "Tujuan kegiatan PLP" }).getAttribute("data-empty"),
      ).toBe("true");
      expect(screen.getByRole("link", { name: /jadwal plp/i }).getAttribute("href")).toBe(
        "/jadwal",
      );
      expect(screen.getByRole("link", { name: "Player Passport" }).getAttribute("href")).toBe(
        "/profile",
      );
    }
  });

  it("shows loading and error states as status messages", () => {
    const { rerender } = render(<LandingActivityCards collection={{ status: "loading" }} />);
    expect(screen.getByRole("status").textContent).toMatch(/memuat kegiatan/i);
    expect(
      screen.getByRole("navigation", { name: "Tujuan kegiatan PLP" }).getAttribute("data-empty"),
    ).toBe("true");
    expect(screen.getByRole("link", { name: /jadwal plp/i }).getAttribute("href")).toBe("/jadwal");
    rerender(<LandingActivityCards collection={{ status: "error" }} />);
    expect(screen.getByRole("alert").textContent).toMatch(/belum dapat memuat kegiatan/i);
    expect(
      screen.getByRole("navigation", { name: "Tujuan kegiatan PLP" }).getAttribute("data-empty"),
    ).toBe("true");
    expect(screen.getByRole("link", { name: /jadwal plp/i }).getAttribute("href")).toBe("/jadwal");
  });

  it("links only records with a supported destination", () => {
    render(<LandingActivityCards collection={ready(records(2))} />);
    expect(
      screen
        .getAllByRole("link", { name: /cerita 0/i })
        .every((link) => link.getAttribute("href") === "/jadwal"),
    ).toBe(true);
    expect(screen.queryByRole("link", { name: /cerita 1/i })).toBeNull();
  });

  it("returns every card to normal flow when keyboard focus enters the active link", () => {
    const original = {
      width: Object.getOwnPropertyDescriptor(window, "innerWidth"),
      height: Object.getOwnPropertyDescriptor(window, "innerHeight"),
      offsetHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight"),
      matchMedia: Object.getOwnPropertyDescriptor(window, "matchMedia"),
      requestAnimationFrame: Object.getOwnPropertyDescriptor(window, "requestAnimationFrame"),
      cancelAnimationFrame: Object.getOwnPropertyDescriptor(window, "cancelAnimationFrame"),
      scrollBy: Object.getOwnPropertyDescriptor(window, "scrollBy"),
    };
    Object.defineProperties(window, {
      innerWidth: { configurable: true, value: 390 },
      innerHeight: { configurable: true, value: 844 },
      matchMedia: {
        configurable: true,
        value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
      },
      requestAnimationFrame: {
        configurable: true,
        value: (callback: FrameRequestCallback) => {
          callback(0);
          return 1;
        },
      },
      cancelAnimationFrame: { configurable: true, value: vi.fn() },
      scrollBy: { configurable: true, value: vi.fn() },
    });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get() {
        return this.classList.contains("plp-editorial-activity-card") ? 480 : 0;
      },
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    try {
      const { container } = render(<LandingActivityCards collection={ready(records(3))} />);
      const section = container.querySelector<HTMLElement>(".plp-activity-section");
      const cards = Array.from(
        container.querySelectorAll<HTMLElement>(".plp-editorial-activity-card"),
      );
      expect(section?.dataset.enhanced).toBe("true");

      act(() => cards[0].focus());

      expect(document.activeElement).toBe(cards[0]);
      expect(section?.dataset.enhanced).toBe("false");
      expect(cards.every((card) => !card.inert)).toBe(true);
    } finally {
      if (original.width) Object.defineProperty(window, "innerWidth", original.width);
      if (original.height) Object.defineProperty(window, "innerHeight", original.height);
      if (original.offsetHeight)
        Object.defineProperty(HTMLElement.prototype, "offsetHeight", original.offsetHeight);
      for (const property of [
        "matchMedia",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "scrollBy",
      ] as const) {
        const descriptor = original[property];
        if (descriptor) Object.defineProperty(window, property, descriptor);
        else Reflect.deleteProperty(window, property);
      }
      vi.unstubAllGlobals();
    }
  });
});

describe("published photo stories", () => {
  it("retains the native three pending photo slots without inventing published stories", () => {
    render(<LandingPhotoStories collection={{ status: "empty" }} />);
    expect(document.querySelectorAll('[data-photo-slot="pending"]')).toHaveLength(3);
    expect(screen.queryAllByRole("button")).toHaveLength(3);
    expect(screen.getByRole("status").textContent).toMatch(/belum tersedia/i);
  });

  it("keeps three presentation states when only one photograph is published", async () => {
    const bounds = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue({ height: window.innerHeight, top: 0 } as DOMRect);
    try {
      render(<LandingPhotoStories collection={ready(records(1))} />);
      await act(
        async () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      expect(document.querySelector(".plp-photo-track")?.getAttribute("data-scroll-driven")).toBe(
        "true",
      );
    } finally {
      bounds.mockRestore();
    }
  });

  it("places the editorial heading and story selector over the photo without a caption block", () => {
    const items = records(3).map((item, index) => ({
      ...item,
      imageUrl: index === 0 ? "/photo-0.webp" : null,
      objectPosition: index === 0 ? "35% 50%" : undefined,
    }));
    render(
      <LandingPhotoStories collection={ready(items)}>
        <p className="plp-photo-preview-note">
          Foto asli belum tersedia. Pratinjau ini memakai placeholder.
        </p>
      </LandingPhotoStories>,
    );

    const stage = document.querySelector(".plp-photo-stage");
    const overlay = stage?.querySelector(".plp-photo-overlay") ?? null;
    const heading = screen.getByRole("heading", { name: "KEGIATAN MEMBER." });
    const selectors = screen.getByRole("group", { name: "Pilih cerita foto" });

    expect(stage?.contains(overlay)).toBe(true);
    expect(overlay?.contains(heading)).toBe(true);
    expect(overlay?.contains(selectors)).toBe(true);
    expect(overlay?.contains(screen.getByText(/pratinjau ini memakai placeholder/i))).toBe(true);
    expect(heading.compareDocumentPosition(selectors) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(screen.getByRole("img", { name: "Foto 0" }).getAttribute("style")).toContain(
      "object-position: 35% 50%",
    );
    expect(document.querySelector(".plp-photo-story figcaption")).toBeNull();
    expect(screen.queryByText("Keterangan 0")).toBeNull();
    expect(items[0].description).toBe("Keterangan 0");
  });

  it("keeps loading and error feedback inside the full-bleed gallery composition", () => {
    const { rerender } = render(<LandingPhotoStories collection={{ status: "loading" }} />);
    let stage = document.querySelector(".plp-photo-stage");
    let overlay = stage?.querySelector(".plp-photo-overlay") ?? null;
    let status = screen.getByRole("status");

    expect(stage?.contains(screen.getByRole("heading", { name: "KEGIATAN MEMBER." }))).toBe(true);
    expect(stage?.contains(status)).toBe(true);
    expect(overlay?.contains(status)).toBe(true);
    expect(overlay?.querySelector(".plp-photo-selectors--empty")).not.toBeNull();

    rerender(<LandingPhotoStories collection={{ status: "error" }} />);
    stage = document.querySelector(".plp-photo-stage");
    overlay = stage?.querySelector(".plp-photo-overlay") ?? null;
    status = screen.getByRole("alert");
    expect(stage?.contains(screen.getByRole("heading", { name: "KEGIATAN MEMBER." }))).toBe(true);
    expect(stage?.contains(status)).toBe(true);
    expect(overlay?.contains(status)).toBe(true);
    expect(overlay?.querySelector(".plp-photo-selectors--empty")).not.toBeNull();
  });

  it("keeps the full-bleed Gallery stage with an honest empty state and community route", () => {
    const { rerender } = render(<LandingPhotoStories collection={{ status: "empty" }} />);

    for (const collection of [{ status: "empty" as const }, ready([])]) {
      rerender(<LandingPhotoStories collection={collection} />);
      const section = document.querySelector<HTMLElement>("#gallery");
      const stage = section?.querySelector<HTMLElement>(".plp-photo-stage");
      expect(section).not.toBeNull();
      expect(section?.querySelector(".plp-photo-track")).not.toBeNull();
      expect(["empty", "ready"]).toContain(stage?.getAttribute("data-gallery-state"));
      expect(stage?.contains(screen.getByRole("heading", { name: "KEGIATAN MEMBER." }))).toBe(true);
      expect(screen.getByRole("status").textContent).toMatch(/belum tersedia/i);
      expect(screen.getByRole("link", { name: /kenali komunitas plp/i }).getAttribute("href")).toBe(
        "/about",
      );
      expect(section?.querySelector(".plp-photo-empty-emblem")).toBeNull();
      expect(section?.querySelector(".plp-photo-story img")).toBeNull();
      const emptySelector = section?.querySelector(".plp-photo-selectors--empty");
      expect(emptySelector).not.toBeNull();
      expect(emptySelector?.querySelectorAll("button")).toHaveLength(3);
      expect(section?.querySelector(".plp-photo-empty-status")).not.toBeNull();
      expect(section?.querySelector(".plp-photo-status")).toBeNull();
    }
  });

  it.each([
    [1440, 900],
    [768, 844],
    [390, 844],
  ])("pins all five stories for their full viewport sequence at %i×%i", async (width, height) => {
    const originalWidth = window.innerWidth;
    const originalHeight = window.innerHeight;
    Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
    const bounds = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        const stageHeight = window.innerHeight;
        return {
          top: this.classList.contains("plp-photo-track") ? 0 : 0,
          height: stageHeight,
          width: window.innerWidth,
          x: 0,
          y: 0,
          left: 0,
          right: window.innerWidth,
          bottom: stageHeight,
          toJSON() {},
        };
      });
    try {
      const { container, unmount } = render(
        <LandingPhotoStories
          collection={ready(records(5).map((item) => ({ ...item, imageUrl: null })))}
        />,
      );
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      const track = container.querySelector<HTMLElement>(".plp-photo-track");
      expect(track?.dataset.scrollDriven).toBe("true");
      expect(track?.style.getPropertyValue("--plp-story-stage-height")).toBe(`${height}px`);
      expect(track?.style.getPropertyValue("--plp-story-travel")).toBe(`${height * 5}px`);
      expect(container.querySelectorAll(".plp-photo-selectors button")).toHaveLength(4);
      fireEvent.click(screen.getByRole("button", { name: "Semua cerita (5)" }));
      expect(container.querySelectorAll(".plp-photo-selectors button")).toHaveLength(6);
      unmount();
    } finally {
      bounds.mockRestore();
      Object.defineProperty(window, "innerWidth", { value: originalWidth, configurable: true });
      Object.defineProperty(window, "innerHeight", { value: originalHeight, configurable: true });
    }
  });

  it("shows loading and error states without inventing story media", () => {
    const { rerender } = render(<LandingPhotoStories collection={{ status: "loading" }} />);
    expect(screen.getByRole("status").textContent).toMatch(/memuat cerita/i);
    rerender(<LandingPhotoStories collection={{ status: "error" }} />);
    expect(screen.getByRole("alert").textContent).toMatch(/cerita komunitas tidak tersedia/i);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("labels missing authentic photography and retains all presentation selectors", () => {
    render(<LandingPhotoStories collection={ready(records(1))} />);
    expect(screen.getByText(/foto asli belum tersedia/i)).toBeTruthy();
    expect(screen.queryAllByRole("button", { name: /foto belum tersedia/i })).toHaveLength(2);
  });

  it("replaces failed selector thumbnails with the approved placeholder", () => {
    const items = records(3).map((item) => ({ ...item, imageUrl: `/missing-${item.id}.webp` }));
    const { container } = render(<LandingPhotoStories collection={ready(items)} />);
    const button = screen.getByRole("button", { name: "Cerita 0 Dipilih" });
    const thumbnail = button.querySelector("img");

    expect(thumbnail).not.toBeNull();
    fireEvent.error(thumbnail!);
    expect(button.querySelector("img")).toBeNull();
    expect(button.querySelector(".plp-photo-selector-placeholder")).not.toBeNull();
    expect(container.querySelector("#gallery .plp-photo-stage")).not.toBeNull();
  });

  it("keeps later published stories reachable and commits image and identity together", () => {
    const items = records(5);
    const { container } = render(<LandingPhotoStories collection={ready(items)} />);
    fireEvent.click(screen.getByRole("button", { name: "Semua cerita (5)" }));
    fireEvent.click(screen.getByRole("button", { name: "Cerita 4 Lihat cerita" }));

    const preload = container.querySelector<HTMLImageElement>('img[data-story-preload="true"]');
    expect(preload?.getAttribute("src")).toBe("/photo-4.webp");
    fireEvent.load(preload!);

    expect(screen.getByRole("img", { name: "Foto 4" }).getAttribute("src")).toBe("/photo-4.webp");
    expect(
      screen.getByRole("button", { name: "Cerita 4 Dipilih" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("retains the current story when the next image fails", () => {
    const items = records(2);
    const { container } = render(<LandingPhotoStories collection={ready(items)} />);
    fireEvent.click(screen.getByRole("button", { name: "Cerita 1 Lihat cerita" }));
    fireEvent.error(container.querySelector('img[data-story-preload="true"]')!);

    expect(
      screen.getByRole("button", { name: "Cerita 0 Dipilih" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.queryByText("Keterangan 0")).toBeNull();
    expect(screen.getByRole("alert").textContent).toMatch(/cerita sebelumnya tetap dipilih/i);
  });

  it("preserves manual story selection after the scroll stage ends", async () => {
    const originalWidth = window.innerWidth;
    const originalHeight = window.innerHeight;
    Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 1000, configurable: true });
    const bounds = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        return {
          top: this.classList.contains("plp-photo-track") ? -2000 : 0,
          height: 600,
          width: 1280,
          x: 0,
          y: 0,
          left: 0,
          right: 1280,
          bottom: 600,
          toJSON() {},
        };
      });
    try {
      render(
        <LandingPhotoStories
          collection={ready(records(3).map((item) => ({ ...item, imageUrl: null })))}
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Cerita 1 Foto belum tersedia" }));
      fireEvent.scroll(window);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      expect(
        screen.getByRole("button", { name: "Cerita 1 Dipilih" }).getAttribute("aria-pressed"),
      ).toBe("true");
    } finally {
      bounds.mockRestore();
      Object.defineProperty(window, "innerWidth", { value: originalWidth, configurable: true });
      Object.defineProperty(window, "innerHeight", { value: originalHeight, configurable: true });
    }
  });

  it("preserves the presentation position if published content changes", () => {
    const all = records(3);
    const { rerender } = render(<LandingPhotoStories collection={ready(all)} />);
    fireEvent.click(screen.getByRole("button", { name: "Cerita 1 Lihat cerita" }));
    fireEvent.load(document.querySelector('img[data-story-preload="true"]')!);
    rerender(<LandingPhotoStories collection={ready([all[0], all[2]])} />);
    expect(
      screen.getByRole("button", { name: "Cerita 2 Dipilih" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });
});
