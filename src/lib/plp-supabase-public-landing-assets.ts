import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { LandingImageAsset } from "@/features/landing/landingAssetUtils";
import type { PublicUpcomingEventSlide } from "@/features/upcoming-events/UpcomingEventCarousel";
import {
  DEV_SUPABASE_HOST,
  isSupabaseDevRoomsEnabled,
  validatedDevConfig,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-dev-config";

const PUBLIC_ASSET_RPC = `${DEV_SUPABASE_HOST}/rest/v1/rpc/plp_public_landing_assets_v1`;
const PUBLIC_MEDIA_URL = `${DEV_SUPABASE_HOST}/functions/v1/plp-media`;

export type SupabaseDevPublicLandingAssetsEnv = SupabaseDevRoomsEnv & {
  VITE_PLP_SUPABASE_LANDING_ASSETS?: string;
};

export type SupabaseDevPublicLandingAssets = {
  assets: LandingImageAsset[];
  upcomingEventSlides: PublicUpcomingEventSlide[];
};

const imageSchema = z
  .object({
    publicMediaId: z
      .string()
      .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
      .nullable(),
    directUrl: z.string().nullable(),
    alt: z.string().nullable(),
    caption: z.string().nullable(),
    sortOrder: z.number().finite(),
    isActive: z.boolean(),
    updatedAt: z.number().finite().nullable(),
  })
  .strict();

const assetSchema = z
  .object({
    slotKey: z.string().min(1),
    legacySlotKey: z.string().nullable().optional(),
    label: z.string(),
    section: z.string().nullable(),
    altText: z.string(),
    caption: z.string().nullable(),
    isActive: z.boolean(),
    updatedAt: z.number().finite(),
    createdAt: z.number().finite(),
    images: z.array(imageSchema).max(2),
  })
  .strict();

const eventSchema = z
  .object({
    slideKey: z.string().min(1),
    label: z.string(),
    description: z.string(),
    altText: z.string(),
    caption: z.string().nullable(),
    sortOrder: z.number().finite(),
    createdAt: z.number().finite(),
    updatedAt: z.number().finite(),
    images: z.array(imageSchema).max(2),
  })
  .strict();

const landingDataSchema = z
  .object({
    assets: z.array(assetSchema).max(100),
    upcomingEventSlides: z.array(eventSchema).max(8),
  })
  .strict();

export const SUPABASE_DEV_PUBLIC_LANDING_ASSETS_QUERY_KEY = [
  "plp",
  "staging",
  "supabase-dev",
  "public-landing-assets",
] as const;

export function getSupabaseDevPublicLandingAssetsEnvFromVite(): SupabaseDevPublicLandingAssetsEnv {
  return {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as
      string | undefined,
    VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
    VITE_PLP_SUPABASE_LANDING_ASSETS: import.meta.env.VITE_PLP_SUPABASE_LANDING_ASSETS as
      string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
      string | undefined,
  };
}

export function isSupabaseDevPublicLandingAssetsEnabled(
  env: SupabaseDevPublicLandingAssetsEnv,
): boolean {
  return isSupabaseDevRoomsEnabled(env) && env.VITE_PLP_SUPABASE_LANDING_ASSETS === "true";
}

function resolveImage(
  image: z.output<typeof imageSchema>,
  fallbackAlt: string,
  fallbackCaption: string | null,
) {
  const imageUrl = image.publicMediaId
    ? `${PUBLIC_MEDIA_URL}?publicId=${image.publicMediaId}`
    : typeof image.directUrl === "string" &&
        (image.directUrl.startsWith("/") || /^https?:\/\//i.test(image.directUrl))
      ? image.directUrl
      : null;
  if (!imageUrl) return null;
  return {
    imageUrl,
    altText: image.alt ?? fallbackAlt,
    caption: image.caption ?? fallbackCaption,
    sortOrder: image.sortOrder,
    isActive: true as const,
  };
}

function resolveImages(
  images: z.output<typeof imageSchema>[],
  fallbackAlt: string,
  fallbackCaption: string | null,
) {
  return images
    .filter((image) => image.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((image) => resolveImage(image, fallbackAlt, fallbackCaption))
    .filter((image): image is NonNullable<typeof image> => image !== null)
    .slice(0, 2);
}

export async function getSupabaseDevPublicLandingAssets(
  env: SupabaseDevPublicLandingAssetsEnv,
  fetcher: typeof fetch = fetch,
): Promise<SupabaseDevPublicLandingAssets> {
  if (!isSupabaseDevPublicLandingAssetsEnabled(env)) {
    throw new Error("PLP Supabase DEV landing assets require explicit staging opt-in");
  }
  const { publishableKey } = validatedDevConfig(env);
  const response = await fetcher(PUBLIC_ASSET_RPC, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      "Content-Type": "application/json",
      accept: "application/json",
    },
    body: "{}",
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(
      "Supabase DEV public landing assets request failed (HTTP " + response.status + ")",
    );
  }

  const data = landingDataSchema.parse(await response.json());
  const assets = data.assets.map((asset) => {
    const images = resolveImages(asset.images, asset.altText, asset.caption);
    return {
      slotKey: asset.slotKey,
      legacySlotKey: asset.legacySlotKey ?? undefined,
      title: asset.label,
      label: asset.label,
      section: asset.section ?? undefined,
      altText: asset.altText,
      caption: asset.caption,
      imageUrl: images[0]?.imageUrl ?? null,
      images,
    };
  });
  const upcomingEventSlides = data.upcomingEventSlides.flatMap((slide) => {
    const [desktop, mobile] = slide.images
      .filter((image) => image.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .slice(0, 2)
      .map((image) => resolveImage(image, slide.altText, slide.caption));
    if (!desktop) return [];
    return [
      {
        id: slide.slideKey,
        slideKey: slide.slideKey,
        label: slide.label,
        description: slide.description,
        altText: slide.altText,
        caption: slide.caption,
        imageUrl: desktop.imageUrl,
        mobileImageUrl: mobile?.imageUrl ?? null,
        sortOrder: slide.sortOrder,
      },
    ];
  });
  return { assets, upcomingEventSlides };
}

export function subscribeToSupabaseDevPublicLandingAssets(
  env: SupabaseDevPublicLandingAssetsEnv,
  onChange: () => void,
): (() => void) | undefined {
  if (!isSupabaseDevPublicLandingAssetsEnabled(env)) return;
  const { publishableKey } = validatedDevConfig(env);
  const client = createClient(DEV_SUPABASE_HOST, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  let disposed = false;
  const channel = client
    .channel("plp-public-landing-assets")
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "plp_public_landing_assets_invalidation_v1",
        filter: "id=eq.current",
      },
      () => {
        if (!disposed) onChange();
      },
    )
    .subscribe((status) => {
      if (
        !disposed &&
        (status === "SUBSCRIBED" ||
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED")
      ) {
        onChange();
      }
    });
  return () => {
    disposed = true;
    void client.removeChannel(channel);
  };
}
