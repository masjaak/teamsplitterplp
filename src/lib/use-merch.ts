import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import {
  getAllProducts,
  getProductBySlug,
  getFeaturedProduct,
  MERCH_PRODUCTS,
  type MerchProduct,
  type MerchImage,
} from "@/data/merch";

function managedImageToMerchImage(
  img: { url: string | null; alt: string },
): MerchImage {
  return { src: img.url ?? "/merch/placeholder-generic.svg", alt: img.alt };
}

function managedToMerchProduct(p: any): MerchProduct {
  return {
    id: p.slug,
    slug: p.slug,
    name: p.name,
    category: p.category,
    status: p.status,
    shortDescription: p.shortDescription,
    description: p.description ?? "",
    story: p.story ?? "",
    images: p.images?.map(managedImageToMerchImage) ?? [],
    featured: p.isFeatured ?? false,
    sortOrder: p.sortOrder ?? 0,
    priceLabel: p.priceLabel ?? null,
    sizes: p.sizeLabels ?? [],
    sizeGuide: p.sizeGuideText ?? null,
    materials: p.materials ?? null,
    careInstructions: p.careInstructions ?? null,
    productionNote: p.productionNote ?? null,
  };
}

export function useMerchProducts(): MerchProduct[] {
  const sourceMode = useQuery(api.merch.getSourceMode);
  const managedProducts = useQuery(api.merch.listPublic);

  if (sourceMode !== "managed" || !managedProducts) {
    return getAllProducts();
  }

  return managedProducts.map(managedToMerchProduct);
}

export function useMerchProductBySlug(
  slug: string,
): MerchProduct | null | undefined {
  const sourceMode = useQuery(api.merch.getSourceMode);
  const managedProduct = useQuery(api.merch.getPublicBySlug, { slug });

  if (sourceMode === undefined) {
    const staticProduct = getProductBySlug(slug);
    if (staticProduct) return staticProduct;
    return undefined;
  }

  if (sourceMode !== "managed") {
    return getProductBySlug(slug);
  }

  if (managedProduct === undefined) return undefined;

  return managedProduct ? managedToMerchProduct(managedProduct) : null;
}

export function useFeaturedMerchProduct(): MerchProduct | null | undefined {
  const sourceMode = useQuery(api.merch.getSourceMode);
  const managedFeatured = useQuery(api.merch.getFeaturedPublic);

  if (sourceMode === undefined) {
    const staticFeatured = getFeaturedProduct();
    if (staticFeatured) return staticFeatured;
    return undefined;
  }

  if (sourceMode !== "managed") {
    return getFeaturedProduct();
  }

  if (managedFeatured === undefined) return undefined;

  return managedFeatured ? managedToMerchProduct(managedFeatured) : null;
}
