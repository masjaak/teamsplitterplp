import { describe, expect, it } from "vitest";
import { LANDING_PUBLISHED_AFTER, parsePublishedMerchShowcase } from "./landingPublicApi";

const product = (slug: string, createdAt: unknown) => ({
  slug,
  name: `Produk ${slug}`,
  category: "apparel",
  categoryLabel: "Apparel",
  status: "available",
  shortDescription: "Deskripsi produk",
  priceLabel: "Rp150.000",
  isFeatured: false,
  landingSortOrder: 1,
  coverUrl: "https://media.example/cover.webp",
  coverAlt: "Cover",
  images: [{ src: "https://media.example/cover.webp", alt: "Cover" }],
  createdAt,
  updatedAt: LANDING_PUBLISHED_AFTER + 10,
});
const body = (value: unknown) => ({ status: "success", value });

// Merch landing states: catalog not managed (null) / old runtime without createdAt / product
// created ≤ cutoff → bundled archive stays; product created > cutoff → shown.
// createdAt is set once on insert; updatedAt is bumped by reorder/sort edits, so it is not used.
describe("landing merch sync (Admin → Merch → Show on landing)", () => {
  it("keeps only products created after the cutoff, even when an old one was edited later", () => {
    const products = parsePublishedMerchShowcase(
      body([
        product("old", 1),
        product("new", LANDING_PUBLISHED_AFTER + 1),
        product("no-created-at", undefined),
      ]),
    );
    expect(products.map((item) => item.slug)).toEqual(["new"]);
    expect(products[0]).toMatchObject({ name: "Produk new", priceLabel: "Rp150.000" });
  });

  it("returns nothing for an unmanaged catalog or malformed response", () => {
    expect(parsePublishedMerchShowcase(body(null))).toEqual([]);
    expect(parsePublishedMerchShowcase({ status: "error" })).toEqual([]);
    expect(parsePublishedMerchShowcase(body([{ slug: 1 }]))).toEqual([]);
  });

  it("shows an old product an admin explicitly published after the cutoff", () => {
    const old = { ...product("lama", 1), landingPublishedAt: LANDING_PUBLISHED_AFTER + 5 };
    const stale = { ...product("arsip", 1), landingPublishedAt: 2 };
    expect(parsePublishedMerchShowcase(body([old, stale])).map((item) => item.slug)).toEqual(["lama"]);
  });
});
