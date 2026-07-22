import { useState, useEffect } from "react";
import { useConvex } from "convex/react";
import { anyApi } from "convex/server";
import {
  getAllProducts,
  getProductBySlug,
  getFeaturedProduct,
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
  const convex = useConvex();
  const [products, setProducts] = useState<MerchProduct[]>(getAllProducts);

  useEffect(() => {
    let cancelled = false;
    convex
      .query(anyApi.merch.getSourceMode)
      .then((mode: any) => {
        if (cancelled) return;
        if (mode === "managed") {
          return convex.query(anyApi.merch.listPublic).then((managed: any) => {
            if (cancelled) return;
            setProducts(managed ? managed.map(managedToMerchProduct) : []);
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [convex]);

  return products;
}

export function useMerchProductBySlug(
  slug: string,
): MerchProduct | null | undefined {
  const convex = useConvex();
  const [result, setResult] = useState<MerchProduct | null | undefined>(
    () => getProductBySlug(slug) ?? undefined,
  );

  useEffect(() => {
    let cancelled = false;
    convex
      .query(anyApi.merch.getSourceMode)
      .then((mode: any) => {
        if (cancelled) return;
        if (mode === "managed") {
          return convex
            .query(anyApi.merch.getPublicBySlug, { slug })
            .then((managed: any) => {
              if (cancelled) return;
              if (managed) {
                setResult(managedToMerchProduct(managed));
              } else if (!getProductBySlug(slug)) {
                setResult(null);
              }
            });
        }
        if (!getProductBySlug(slug)) setResult(null);
      })
      .catch(() => {
        if (cancelled) return;
        if (!getProductBySlug(slug)) setResult(null);
      });
    return () => {
      cancelled = true;
    };
  }, [convex, slug]);

  return result;
}

export function useFeaturedMerchProduct(): MerchProduct | null | undefined {
  const convex = useConvex();
  const [result, setResult] = useState<MerchProduct | null | undefined>(
    () => getFeaturedProduct() ?? undefined,
  );

  useEffect(() => {
    let cancelled = false;
    convex
      .query(anyApi.merch.getSourceMode)
      .then((mode: any) => {
        if (cancelled) return;
        if (mode === "managed") {
          return convex
            .query(anyApi.merch.getFeaturedPublic)
            .then((managed: any) => {
              if (cancelled) return;
              if (managed) setResult(managedToMerchProduct(managed));
            });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [convex]);

  return result;
}
