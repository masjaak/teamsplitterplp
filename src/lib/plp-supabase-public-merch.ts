import { z } from "zod";
import type { LandingShowcaseProduct, LandingSettings, MerchSourceMode } from "@/lib/use-merch";
import type { MerchImage, MerchProduct, MerchVariant } from "@/data/merch";
import {
  DEV_SUPABASE_HOST,
  isSupabaseDevPublicMerchEnabled,
  validatedDevConfig,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-dev-config";

export { isSupabaseDevPublicMerchEnabled };

const mediaIdSchema = z.string().uuid().nullable();
const imageSchema = z
  .object({
    publicMediaId: mediaIdSchema,
    alt: z.string(),
    role: z.enum(["cover", "gallery"]),
    sortOrder: z.number().finite(),
  })
  .strict();
const variantSchema = z
  .object({
    variantId: z.string().min(1),
    sku: z.string(),
    name: z.string(),
    sizeLabel: z.string().nullable(),
    colorLabel: z.string().nullable(),
    resolvedPrice: z.number().finite().nullable(),
    sortOrder: z.number().finite(),
  })
  .strict();
const productSchema = z
  .object({
    slug: z.string().min(1),
    name: z.string(),
    category: z.enum(["apparel", "sticker", "patch", "accessory", "other"]),
    categoryLabel: z.string(),
    status: z.enum(["in_development", "coming_soon", "available"]),
    shortDescription: z.string(),
    description: z.string().nullable(),
    story: z.string().nullable(),
    priceAmount: z.number().finite().nullable(),
    priceLabel: z.string().nullable(),
    sizeLabels: z.array(z.string()).max(100),
    sizeGuideText: z.string().nullable(),
    materials: z.string().nullable(),
    careInstructions: z.string().nullable(),
    productionNote: z.string().nullable(),
    isFeatured: z.boolean(),
    sortOrder: z.number().finite(),
    isOrderable: z.boolean(),
    coverMediaId: mediaIdSchema,
    images: z.array(imageSchema).max(100),
    variants: z.array(variantSchema).max(100),
  })
  .strict();
const showcaseSchema = z
  .object({
    slug: z.string().min(1),
    name: z.string(),
    category: z.string(),
    categoryLabel: z.string(),
    status: z.string(),
    shortDescription: z.string(),
    priceLabel: z.string().nullable(),
    isFeatured: z.boolean(),
    landingSortOrder: z.number().finite(),
    coverMediaId: z.string().uuid(),
    coverAlt: z.string(),
    images: z.array(imageSchema).max(100),
  })
  .strict();
const catalogSchema = z
  .object({
    sourceMode: z.enum(["static_fallback", "managed"]),
    products: z.array(productSchema).max(200),
    featuredProduct: productSchema.nullable(),
    landingShowcase: z.array(showcaseSchema).max(200),
    settings: z
      .object({
        landingAutoplayEnabled: z.boolean(),
        landingAutoplayIntervalMs: z.number().finite(),
      })
      .strict(),
  })
  .strict();

export const SUPABASE_DEV_PUBLIC_MERCH_QUERY_KEY = [
  "plp",
  "staging",
  "supabase-dev",
  "public-merch-catalog",
] as const;

type Catalog = z.infer<typeof catalogSchema>;

function mediaUrl(publicMediaId: string) {
  return `${DEV_SUPABASE_HOST}/functions/v1/plp-media?publicId=${publicMediaId}`;
}

function mapImages(images: z.infer<typeof imageSchema>[]): MerchImage[] {
  return images.flatMap((image) =>
    image.publicMediaId ? [{ src: mediaUrl(image.publicMediaId), alt: image.alt }] : [],
  );
}

function mapProduct(product: z.infer<typeof productSchema>): MerchProduct {
  return {
    id: product.slug,
    slug: product.slug,
    name: product.name,
    category: product.category,
    status: product.status,
    shortDescription: product.shortDescription,
    description: product.description ?? "",
    story: product.story ?? "",
    images: mapImages(product.images),
    featured: product.isFeatured,
    sortOrder: product.sortOrder,
    price: product.priceAmount ?? undefined,
    priceLabel: product.priceLabel ?? undefined,
    sizes: product.sizeLabels,
    sizeGuide: product.sizeGuideText ?? undefined,
    variants: product.variants.map((variant): MerchVariant => ({
      variantId: variant.variantId,
      name: variant.name,
      sizeLabel: variant.sizeLabel,
      colorLabel: variant.colorLabel,
      resolvedPrice: variant.resolvedPrice,
      sortOrder: variant.sortOrder,
    })),
    isOrderable: product.isOrderable,
    materials: product.materials ?? undefined,
    careInstructions: product.careInstructions ?? undefined,
    productionNote: product.productionNote ?? undefined,
  };
}

export type SupabaseDevPublicMerchCatalog = {
  sourceMode: MerchSourceMode;
  products: MerchProduct[];
  featuredProduct: MerchProduct | null;
  landingShowcase: LandingShowcaseProduct[];
  settings: LandingSettings;
};

export async function getSupabaseDevPublicMerchCatalog(
  env: SupabaseDevRoomsEnv,
  fetcher: typeof fetch = fetch,
): Promise<SupabaseDevPublicMerchCatalog> {
  if (!isSupabaseDevPublicMerchEnabled(env)) {
    throw new Error("PLP Supabase DEV public merch requires explicit staging opt-in");
  }
  const { publishableKey } = validatedDevConfig(env);
  const response = await fetcher(`${DEV_SUPABASE_HOST}/rest/v1/rpc/plp_public_merch_catalog_v1`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      "Content-Type": "application/json",
      accept: "application/json",
    },
    body: "{}",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Supabase DEV merch catalog failed (HTTP ${response.status})`);
  const catalog = catalogSchema.parse(await response.json());
  const mapShowcase = (product: Catalog["landingShowcase"][number]): LandingShowcaseProduct => ({
    slug: product.slug,
    name: product.name,
    category: product.category,
    categoryLabel: product.categoryLabel,
    status: product.status,
    shortDescription: product.shortDescription,
    priceLabel: product.priceLabel,
    isFeatured: product.isFeatured,
    landingSortOrder: product.landingSortOrder,
    coverUrl: mediaUrl(product.coverMediaId),
    coverAlt: product.coverAlt,
    images: mapImages(product.images),
  });
  return {
    sourceMode: catalog.sourceMode,
    products: catalog.products.map(mapProduct),
    featuredProduct: catalog.featuredProduct ? mapProduct(catalog.featuredProduct) : null,
    landingShowcase: catalog.landingShowcase.map(mapShowcase),
    settings: {
      sourceMode: catalog.sourceMode,
      ...catalog.settings,
    },
  };
}

export function subscribeToSupabaseDevPublicMerch(
  env: SupabaseDevRoomsEnv,
  onChange: () => void,
): (() => void) | undefined {
  if (!isSupabaseDevPublicMerchEnabled(env)) return;
  const { publishableKey } = validatedDevConfig(env);
  let disposed = false;
  let removeChannel: (() => void) | undefined;
  void import("@supabase/supabase-js")
    .then(({ createClient: createRealtimeClient }) => {
      if (disposed) return;
      const client = createRealtimeClient(DEV_SUPABASE_HOST, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const channel = client
        .channel("plp-public-merch-catalog")
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "plp_public_merch_signal_v1",
            filter: "singleton=eq.true",
          },
          () => {
            if (!disposed) onChange();
          },
        )
        .subscribe((status) => {
          if (!disposed && ["SUBSCRIBED", "CHANNEL_ERROR", "TIMED_OUT"].includes(status)) {
            onChange();
          }
        });
      removeChannel = () => void client.removeChannel(channel);
    })
    .catch(() => {
      if (!disposed) onChange();
    });
  return () => {
    disposed = true;
    removeChannel?.();
  };
}
