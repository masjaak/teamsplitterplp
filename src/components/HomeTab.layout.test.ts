import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Pen V01.3 Home layout (Gux6j 390 / iPcEU 768 / SEfku 1024 / OGo6M 1440).
const homeSource = readFileSync(new URL("./HomeTab.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../styles/member-redesign.css", import.meta.url), "utf8");

describe("member Home layout contract", () => {
  it("uses the shared member page frame instead of the legacy v2 frame", () => {
    expect(homeSource).toContain('className="plp-m-page plp-home-page"');
    expect(homeSource).not.toContain("member-v2");
    expect(homeSource).not.toContain("page-frame");
  });

  it("stacks carousels on phones and pins the champions column at 232/320/400px", () => {
    expect(css).toMatch(/min-width: 768px[\s\S]*plp-m-home-carousels \{[^}]*flex-direction: row;/);
    expect(css).toMatch(/\.plp-m-carousel--raised \{\s*flex: 0 0 232px;/);
    expect(css).toMatch(/\.plp-m-carousel--raised \{\s*flex-basis: 320px;/);
    expect(css).toMatch(/\.plp-m-carousel--raised \{\s*flex-basis: 400px;/);
  });

  it("reserves 16:9 media and the 52px pagination row", () => {
    expect(css).toMatch(/\.plp-m-slide-media \{[^}]*aspect-ratio: 16 \/ 9;/);
    expect(css).toMatch(/\.plp-m-pager \{[^}]*height: 52px;/);
    expect(css).toMatch(/\.plp-m-pager button \{[^}]*width: 44px;[^}]*height: 44px;/);
  });

  it("uses no gradients in the member layer", () => {
    expect(css).not.toMatch(/gradient\(/);
  });
});
