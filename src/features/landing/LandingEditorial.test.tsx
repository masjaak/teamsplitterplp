// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
    if (count === 0) {
      expect(document.querySelector(".plp-activity-section")).toBeNull();
      expect(screen.getByRole("link", { name: "Player Passport" }).getAttribute("href")).toBe(
        "/profile",
      );
    }
  });

  it("shows loading and error states as status messages", () => {
    const { rerender } = render(<LandingActivityCards collection={{ status: "loading" }} />);
    expect(screen.getByRole("status").textContent).toMatch(/memuat kegiatan/i);
    rerender(<LandingActivityCards collection={{ status: "error" }} />);
    expect(screen.getByRole("alert").textContent).toMatch(/belum dapat memuat kegiatan/i);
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
});

describe("published photo stories", () => {
  it("places the editorial heading and story selector over the photo without a caption block", () => {
    const items = records(3).map((item, index) => ({
      ...item,
      imageUrl: index === 0 ? "/photo-0.webp" : null,
      objectPosition: index === 0 ? "35% 50%" : undefined,
    }));
    render(<LandingPhotoStories collection={ready(items)} preview />);

    const stage = document.querySelector(".plp-photo-stage");
    const overlay = stage?.querySelector(".plp-photo-overlay") ?? null;
    const heading = screen.getByRole("heading", { name: "KEGIATAN MEMBER." });
    const selectors = screen.getByRole("group", { name: "Pilih cerita foto" });

    expect(stage?.contains(overlay)).toBe(true);
    expect(overlay?.contains(heading)).toBe(true);
    expect(overlay?.contains(selectors)).toBe(true);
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
    expect(overlay?.contains(status)).toBe(false);

    rerender(<LandingPhotoStories collection={{ status: "error" }} />);
    stage = document.querySelector(".plp-photo-stage");
    overlay = stage?.querySelector(".plp-photo-overlay") ?? null;
    status = screen.getByRole("alert");
    expect(stage?.contains(screen.getByRole("heading", { name: "KEGIATAN MEMBER." }))).toBe(true);
    expect(stage?.contains(status)).toBe(true);
    expect(overlay?.contains(status)).toBe(false);
  });

  it("omits the gallery when the published collection is empty", () => {
    const { container } = render(<LandingPhotoStories collection={{ status: "empty" }} />);
    expect(container.firstChild).toBeNull();
  });

  it("shows loading and error states without inventing story media", () => {
    const { rerender } = render(<LandingPhotoStories collection={{ status: "loading" }} />);
    expect(screen.getByRole("status").textContent).toMatch(/memuat cerita/i);
    rerender(<LandingPhotoStories collection={{ status: "error" }} />);
    expect(screen.getByRole("alert").textContent).toMatch(/cerita komunitas tidak tersedia/i);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("labels missing authentic photography and omits selectors for one story", () => {
    render(<LandingPhotoStories collection={ready(records(1))} />);
    expect(screen.getByText(/foto asli belum tersedia/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /lihat cerita/i })).toBeNull();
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
      fireEvent.click(screen.getByRole("button", { name: "Cerita 1 Lihat cerita" }));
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

  it("selects the next published story if the current item is removed", () => {
    const all = records(3);
    const { rerender } = render(<LandingPhotoStories collection={ready(all)} />);
    fireEvent.click(screen.getByRole("button", { name: "Cerita 1 Lihat cerita" }));
    rerender(<LandingPhotoStories collection={ready([all[0], all[2]])} />);
    expect(
      screen.getByRole("button", { name: "Cerita 0 Dipilih" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });
});
