import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { UpcomingEventCarousel, type PublicUpcomingEventSlide } from "./UpcomingEventCarousel";

function slide(id: string, sortOrder: number): PublicUpcomingEventSlide {
  return {
    id,
    slideKey: `upcoming_event_${id}`,
    label: `Slide ${id}`,
    description: `Description ${id}`,
    altText: `Banner ${id}`,
    caption: `Caption ${id}`,
    imageUrl: `https://example.com/${id}.jpg`,
    sortOrder,
  };
}

describe("UpcomingEventCarousel", () => {
  it("does not crash or render a carousel for an empty slide array", () => {
    expect(renderToStaticMarkup(<UpcomingEventCarousel slides={[]} />)).toBe("");
  });

  it("renders one slide statically without carousel dots", () => {
    const html = renderToStaticMarkup(<UpcomingEventCarousel slides={[slide("one", 0)]} />);
    expect(html).toContain("Slide one");
    expect(html).toContain("upcoming-mobile-caption");
    expect(html).toContain('aria-label="Lihat detail Slide one"');
    expect(html).not.toContain("upcoming-carousel-dots");
    expect(html).not.toContain("Slide selector");
  });

  it("renders every slide and controls when there are more than two", () => {
    const html = renderToStaticMarkup(
      <UpcomingEventCarousel slides={[slide("one", 0), slide("two", 1), slide("three", 2)]} />,
    );
    expect(html).toContain("Slide one");
    expect(html).toContain("Slide two");
    expect(html).toContain("Slide three");
    expect(html).toContain("upcoming-carousel-dots");
    expect(html).toContain("upcoming-mobile-chevron");
    expect(html).toContain('aria-label="Lihat detail Slide one"');
  });

  it("keeps desktop overlay content while mobile CSS removes it from the poster", () => {
    const html = renderToStaticMarkup(<UpcomingEventCarousel slides={[slide("one", 0)]} />);
    const styles = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");

    expect(html).toContain("upcoming-carousel-overlay");
    expect(html).toContain("upcoming-carousel-copy");
    expect(styles).toContain(".upcoming-mobile-caption");
    expect(styles).toContain(".upcoming-carousel-overlay,");
    expect(styles).toContain(".upcoming-carousel-copy {\n    display: none;");
    expect(styles).toContain("aspect-ratio: 16 / 9");
    expect(readFileSync(resolve(__dirname, "UpcomingEventCarousel.tsx"), "utf8")).toContain(
      "prefers-reduced-motion: reduce",
    );
  });

  it("uses an accessible, dismissible mobile drawer without a separate event route", () => {
    const source = readFileSync(resolve(__dirname, "UpcomingEventCarousel.tsx"), "utf8");

    expect(source).toContain("<Drawer open={detailOpen} onOpenChange={setDrawerOpen}>");
    expect(source).toContain('role="dialog"');
    expect(source).toContain('aria-modal="true"');
    expect(source).toContain('aria-label="Tutup detail event"');
    expect(source).toContain("detailTriggerRef.current?.focus()");
  });

  it("renders a safe loading placeholder before query data arrives", () => {
    const html = renderToStaticMarkup(<UpcomingEventCarousel slides={[]} loading />);
    expect(html).toContain("upcoming-carousel-placeholder-loading");
  });
});
