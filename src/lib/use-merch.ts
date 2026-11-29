import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import {
  getAllProducts,
  getProductBySlug,
  getFeaturedProduct,
  type MerchProduct,
  type MerchImage,
  type MerchVariant,
} from "@/data/merch";

function managedImageToMerchImage(
  img: { url: string | null; alt: string },
): MerchImage {
  return { src: img.url ?? "/merch/placeholder-generic.svg", alt: img.alt };
}

function managedVariantsToMerchVariants(
  variants: Array<{
    variantId: string;
    name: string;
    sizeLabel: string | null;
    colorLabel: string | null;
    resolvedPrice: number | null;
    sortOrder: number;
  }> | undefined,
): MerchVariant[] | undefined {
  if (!variants || variants.length === 0) return undefined;
  return variants.map((v) => ({
    variantId: v.variantId,
    name: v.name,
    sizeLabel: v.sizeLabel,
    colorLabel: v.colorLabel,
    resolvedPrice: v.resolvedPrice,
    sortOrder: v.sortOrder,
  }));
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
    price: p.priceAmount ?? undefined,
    priceLabel: p.priceLabel ?? null,
    sizes: p.sizeLabels ?? [],
    sizeGuide: p.sizeGuideText ?? null,
    variants: managedVariantsToMerchVariants(p.variants),
    isOrderable: p.isOrderable ?? false,
    materials: p.materials ?? null,
    careInstructions: p.careInstructions ?? null,
    productionNote: p.productionNote ?? null,
  };
}

export type MerchSourceMode = "static_fallback" | "managed";

export function useSourceMode(): MerchSourceMode | undefined {
  return useQuery(api.merch.getSourceMode) as MerchSourceMode | undefined;
}

export function useMerchProducts(): MerchProduct[] {
  const sourceMode = useSourceMode();
  const managedProducts = useQuery(
    api.merch.listPublic,
    sourceMode === "managed" ? {} : "skip",
  );

  if (sourceMode === undefined) {
    return getAllProducts();
  }

  if (sourceMode !== "managed") {
    return getAllProducts();
  }

  if (managedProducts === undefined || managedProducts === null) {
    return [];
  }

  if (managedProducts.length === 0) {
    return [];
  }

  return managedProducts.map(managedToMerchProduct);
}

export function useMerchProductBySlug(
  slug: string,
): MerchProduct | null | undefined {
  const sourceMode = useSourceMode();
  const managedProduct = useQuery(
    api.merch.getPublicBySlug,
    sourceMode === "managed" ? { slug } : "skip",
  );

  if (sourceMode === undefined) {
    const staticProduct = getProductBySlug(slug);
    if (staticProduct) return staticProduct;
    return undefined;
  }

  if (sourceMode !== "managed") {
    return getProductBySlug(slug);
  }

  if (managedProduct === undefined) {
    const staticProduct = getProductBySlug(slug);
    if (staticProduct) return staticProduct;
    return undefined;
  }

  if (!managedProduct) return null;

  return managedToMerchProduct(managedProduct);
}

export type LandingShowcaseProduct = {
  slug: string;
  name: string;
  category: string;
  categoryLabel: string;
  status: string;
  shortDescription: string;
  priceLabel: string | null;
  isFeatured: boolean;
  landingSortOrder: number;
  coverUrl: string;
  coverAlt: string;
  images?: Array<{ src: string; alt: string }>;
  createdAt?: number;
  landingPublishedAt?: number;
};

export type LandingSettings = {
  sourceMode: MerchSourceMode;
  landingAutoplayEnabled: boolean;
  landingAutoplayIntervalMs: number;
};

export function useLandingShowcase(): {
  products: LandingShowcaseProduct[] | null | undefined;
  settings: LandingSettings | undefined;
} {
  const sourceMode = useSourceMode();
  const showcase = useQuery(
    api.merch.getLandingShowcase,
    sourceMode === "managed" ? {} : "skip",
  );
  const publicSettings = useQuery(api.merch.getPublicLandingSettings);

  return {
    products: showcase,
    settings: publicSettings,
  };
}

export function useFeaturedMerchProduct(): MerchProduct | null | undefined {
  const sourceMode = useSourceMode();
  const managedFeatured = useQuery(
    api.merch.getFeaturedPublic,
    sourceMode === "managed" ? {} : "skip",
  );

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
