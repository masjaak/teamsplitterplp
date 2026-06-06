import { describe, it, expect } from "vitest";
import { getCoverGeometry } from "./cover-fit";

// ---------------------------------------------------------------------------
// Pure helper: cover-fit canvas geometry
// ---------------------------------------------------------------------------
//
// Mirrors CSS `object-fit: cover`: scale the source rect so it fully covers
// the destination, preserving aspect ratio, then center-crop. Used by the
// OG image compressor to fit any uploaded photo into the canonical
// 1200×630 share-preview frame without distortion.
//
// Output:
//   - scale          : multiplier applied to source dimensions
//   - drawW / drawH  : the dimensions the source is rendered at (≥ dst)
//   - dx / dy        : offsets used in `ctx.drawImage(img, dx, dy, drawW, drawH)`
//                      — at least one will be ≤ 0 so the larger axis crops
//                      symmetrically.
//
// Defensive: invalid inputs (zero / negative / NaN dimensions) collapse to
// a 1:1 identity geometry rather than throwing — caller can render an empty
// canvas without crashing the upload flow.

describe("getCoverGeometry", () => {
  it("centers a square source inside a wider destination by scaling height to fit", () => {
    // 100×100 source → 200×100 destination.
    // Scale = max(200/100, 100/100) = 2 → drawn at 200×200, dy = -50.
    const g = getCoverGeometry(100, 100, 200, 100);
    expect(g.scale).toBe(2);
    expect(g.drawW).toBe(200);
    expect(g.drawH).toBe(200);
    expect(g.dx).toBe(0);
    expect(g.dy).toBe(-50);
  });

  it("centers a square source inside a taller destination by scaling width to fit", () => {
    // 100×100 → 100×200. Scale = max(1, 2) = 2 → drawn at 200×200, dx = -50.
    const g = getCoverGeometry(100, 100, 100, 200);
    expect(g.scale).toBe(2);
    expect(g.drawW).toBe(200);
    expect(g.drawH).toBe(200);
    expect(g.dx).toBe(-50);
    expect(g.dy).toBe(0);
  });

  it("does not enlarge a source that already covers the destination at scale 1", () => {
    // 1200×630 → 1200×630. Identity geometry.
    const g = getCoverGeometry(1200, 630, 1200, 630);
    expect(g.scale).toBe(1);
    expect(g.drawW).toBe(1200);
    expect(g.drawH).toBe(630);
    expect(g.dx).toBe(0);
    expect(g.dy).toBe(0);
  });

  it("scales DOWN when source is bigger than destination (still cover-fit)", () => {
    // 2400×1260 → 1200×630. Scale = max(0.5, 0.5) = 0.5 → drawn at 1200×630.
    const g = getCoverGeometry(2400, 1260, 1200, 630);
    expect(g.scale).toBe(0.5);
    expect(g.drawW).toBe(1200);
    expect(g.drawH).toBe(630);
    expect(g.dx).toBe(0);
    expect(g.dy).toBe(0);
  });

  it("crops a tall portrait source to a landscape destination", () => {
    // 600×1200 → 1200×630. Scale by width = 2 → drawn at 1200×2400, dy = -885.
    const g = getCoverGeometry(600, 1200, 1200, 630);
    expect(g.scale).toBe(2);
    expect(g.drawW).toBe(1200);
    expect(g.drawH).toBe(2400);
    expect(g.dx).toBe(0);
    expect(g.dy).toBe(-885);
  });

  it("real-world OG case: 1754×896 source → 1200×630 destination", () => {
    // Same as the user's banner. Scale = max(1200/1754, 630/896)
    //   = max(0.6841…, 0.7031…) = 0.7031… (height-driven).
    // drawH = 896 * 0.7031 ≈ 630. drawW = 1754 * 0.7031 ≈ 1233.
    // dx = (1200 - 1233) / 2 ≈ -16.5 (slight horizontal crop).
    const g = getCoverGeometry(1754, 896, 1200, 630);
    expect(g.scale).toBeCloseTo(630 / 896, 5);
    expect(g.drawH).toBeCloseTo(630, 1);
    expect(g.drawW).toBeGreaterThan(1200);
    expect(g.dx).toBeLessThan(0);
    expect(g.dy).toBeCloseTo(0, 1);
  });

  it("returns identity geometry for zero / negative source dimensions (defensive)", () => {
    const g = getCoverGeometry(0, 100, 1200, 630);
    expect(g.scale).toBe(1);
    expect(g.drawW).toBe(1200);
    expect(g.drawH).toBe(630);
    expect(g.dx).toBe(0);
    expect(g.dy).toBe(0);
  });

  it("returns identity geometry for zero / negative destination dimensions (defensive)", () => {
    const g = getCoverGeometry(100, 100, 0, 630);
    expect(g.scale).toBe(1);
    expect(g.drawW).toBe(100);
    expect(g.drawH).toBe(100);
  });

  it("returns identity geometry when any input is NaN / non-finite", () => {
    expect(getCoverGeometry(NaN, 100, 1200, 630).scale).toBe(1);
    expect(
      getCoverGeometry(100, Number.POSITIVE_INFINITY, 1200, 630).scale,
    ).toBe(1);
  });
});
