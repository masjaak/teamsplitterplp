import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const STYLES_PATH = resolve(HERE, "../../../src/styles.css");

const CSS = readFileSync(STYLES_PATH, "utf-8");

describe("Merch contrast contract", () => {
  it(".merch-shell defines --landing-dark so hero background resolves", () => {
    const match = CSS.match(/\.merch-shell\s*\{([^}]+)\}/);
    expect(match).not.toBeNull();
    const block = match![1];
    expect(block).toContain("--landing-dark");
    expect(block).toContain("--landing-blue");
    expect(block).toContain("--landing-blue-light");
    expect(block).toContain("--landing-muted");
  });

  it("merch hero has dark background via --landing-dark", () => {
    const heroBg = CSS.match(/\.merch-hero\s*\{[^}]*background[^}]*\}/);
    if (heroBg) {
      expect(heroBg[0]).toMatch(/var\(--landing-dark\)/);
    }
  });
});

describe("Merch full-bleed contract", () => {
  it(".merch-hero-card-img uses object-fit cover with no padding", () => {
    const match = CSS.match(/\.merch-hero-card-img\s*\{([^}]+)\}/);
    expect(match).not.toBeNull();
    const block = match![1];
    expect(block).toContain("object-fit: cover");
    expect(block).not.toContain("padding");
  });
});

describe("Merch Quick View gallery contract", () => {
  it("MerchQuickViewContent has gallery navigation", () => {
    const content = readFileSync(
      resolve(HERE, "../../../src/features/merch/MerchQuickViewContent.tsx"),
      "utf-8",
    );
    expect(content).toContain("selectedImage");
    expect(content).toContain("goNext");
    expect(content).toContain("goPrev");
    expect(content).toContain("ArrowLeft");
    expect(content).toContain("ArrowRight");
  });

  it("MerchQuickViewModal wraps content in error boundary", () => {
    const content = readFileSync(
      resolve(HERE, "../../../src/features/merch/MerchQuickViewModal.tsx"),
      "utf-8",
    );
    expect(content).toContain("MerchModalErrorBoundary");
    expect(content).toContain("MerchQuickViewContent");
  });
});
