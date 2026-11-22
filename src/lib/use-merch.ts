import { useEffect, useMemo } from "react";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useQuery as useTanstackQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../convex/_generated/api";
import {
  getAllProducts,
  getProductBySlug,
  getFeaturedProduct,
  type MerchProduct,
  type MerchImage,
  type MerchVariant,
} from "@/data/merch";
import {
  getSupabaseDevRoomsEnvFromVite,
  isSupabaseDevPublicMerchEnabled,
} from "./plp-supabase-dev-config";
import {
  getSupabaseDevPublicMerchCatalog,
  subscribeToSupabaseDevPublicMerch,
  SUPABASE_DEV_PUBLIC_MERCH_QUERY_KEY,
} from "./plp-supabase-public-merch";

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

type ManagedPublicProduct = NonNullable<FunctionReturnType<typeof api.merch.listPublic>>[number];

function managedToMerchProduct(p: ManagedPublicProduct): MerchProduct {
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
    priceLabel: p.priceLabel ?? undefined,
    sizes: p.sizeLabels ?? [],
    sizeGuide: p.sizeGuideText ?? undefined,
    variants: managedVariantsToMerchVariants(p.variants),
    isOrderable: p.isOrderable ?? false,
    materials: p.materials ?? undefined,
    careInstructions: p.careInstructions ?? undefined,
    productionNote: p.productionNote ?? undefined,
  };
}

export type MerchSourceMode = "static_fallback" | "managed";

function useMerchContext() {
  const env = useMemo(() => getSupabaseDevRoomsEnvFromVite(), []);
  const useSupabase = isSupabaseDevPublicMerchEnabled(env);
  const queryClient = useQueryClient();
  const supabaseCatalog = useTanstackQuery({
    queryKey: SUPABASE_DEV_PUBLIC_MERCH_QUERY_KEY,
    queryFn: () => getSupabaseDevPublicMerchCatalog(env),
    enabled: useSupabase,
    retry: false,
    staleTime: 30_000,
  });
  const convexSourceMode = useQuery(
    api.merch.getSourceMode,
    useSupabase ? "skip" : {},
  ) as MerchSourceMode | undefined;

  useEffect(() => {
    if (!useSupabase) return;
    return subscribeToSupabaseDevPublicMerch(env, () => {
      void queryClient.invalidateQueries({ queryKey: SUPABASE_DEV_PUBLIC_MERCH_QUERY_KEY });
    });
  }, [env, queryClient, useSupabase]);

  if (useSupabase && supabaseCatalog.error) throw supabaseCatalog.error;
  return {
    useSupabase,
    sourceMode: useSupabase ? supabaseCatalog.data?.sourceMode : convexSourceMode,
    catalog: supabaseCatalog.data,
  };
}

export function useSourceMode(): MerchSourceMode | undefined {
  return useMerchContext().sourceMode;
}

export function useMerchProducts(): MerchProduct[] {
  const { sourceMode, useSupabase, catalog } = useMerchContext();
  const managedProducts = useQuery(
    api.merch.listPublic,
    !useSupabase && sourceMode === "managed" ? {} : "skip",
  );

  if (useSupabase) {
    return sourceMode === "managed" ? catalog?.products ?? [] : getAllProducts();
  }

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
  const { sourceMode, useSupabase, catalog } = useMerchContext();
  const managedProduct = useQuery(
    api.merch.getPublicBySlug,
    !useSupabase && sourceMode === "managed" ? { slug } : "skip",
  );

  if (useSupabase) {
    if (sourceMode !== "managed") return getProductBySlug(slug);
    if (!catalog) return getProductBySlug(slug) ?? undefined;
    return catalog.products.find((product) => product.slug === slug) ?? null;
  }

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
  const { sourceMode, useSupabase, catalog } = useMerchContext();
  const showcase = useQuery(
    api.merch.getLandingShowcase,
    !useSupabase && sourceMode === "managed" ? {} : "skip",
  );
  const publicSettings = useQuery(api.merch.getPublicLandingSettings, useSupabase ? "skip" : {});

  if (useSupabase) {
    return {
      products: sourceMode === "managed" ? catalog?.landingShowcase : null,
      settings: catalog?.settings,
    };
  }

  return {
    products: showcase,
    settings: publicSettings,
  };
}

export function useFeaturedMerchProduct(): MerchProduct | null | undefined {
  const { sourceMode, useSupabase, catalog } = useMerchContext();
  const managedFeatured = useQuery(
    api.merch.getFeaturedPublic,
    !useSupabase && sourceMode === "managed" ? {} : "skip",
  );

  if (useSupabase) {
    if (sourceMode !== "managed") return getFeaturedProduct();
    return catalog?.featuredProduct;
  }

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
