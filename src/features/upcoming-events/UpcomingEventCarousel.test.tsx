import { renderToStaticMarkup } from "react-dom/server";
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
  });

  it("renders a safe loading placeholder before query data arrives", () => {
    const html = renderToStaticMarkup(<UpcomingEventCarousel slides={[]} loading />);
    expect(html).toContain("upcoming-carousel-placeholder-loading");
  });
});
