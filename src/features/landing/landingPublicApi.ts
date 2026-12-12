export type LandingPublicApiEnvironment = {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
  VITE_PLP_RUNTIME_URL?: string;
};

const PROD_SUPABASE = "https://suvtgnqkjbafvaqcnpes.supabase.co";
const DEV_SUPABASE = "https://rlbyswuwtbhssbicgeao.supabase.co";

import { useEffect, useState } from "react";
import type { Distribution } from "./landingTypes";
import type { ChampionShowcaseSlideResolved } from "@/lib/homepage-slides";
import type { LandingShowcaseProduct } from "@/lib/use-merch";
import type { PublicReview } from "./landingReviewUtils";

export type PublicRpc = "plp_public_landing_summary_v1" | "plp_public_tournament_list_v1";

export function landingPublicApiConfig(env: LandingPublicApiEnvironment) {
  return publicRpcConfig(env, "plp_public_landing_summary_v1");
}

export function publicRpcConfig(env: LandingPublicApiEnvironment, rpc: PublicRpc) {
  const target =
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "production"
      ? PROD_SUPABASE
      : env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging"
        ? DEV_SUPABASE
        : null;
  if (!target || env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== target) return null;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(key)) return null;
  return { url: `${target}/rest/v1/rpc/${rpc}`, key };
}

/** Anonymous plp-runtime query (public Convex function) for the configured environment. */
export function landingRuntimeQueryConfig(env: LandingPublicApiEnvironment, path: string) {
  if (env.VITE_PLP_RUNTIME_URL) {
    return {
      url: env.VITE_PLP_RUNTIME_URL,
      ...(env.VITE_PLP_RUNTIME_URL.includes(".supabase.co/functions/v1/plp-runtime")
        ? { key: env.VITE_SUPABASE_PUBLISHABLE_KEY }
        : {}),
      body: JSON.stringify({ kind: "query", path, args: {} }),
      runtimeEnvelope: true,
    };
  }
  const rpc = publicRpcConfig(env, "plp_public_landing_summary_v1");
  if (!rpc) return null;
  return {
    url: rpc.url.replace(/\/rest\/v1\/rpc\/.*$/, "/functions/v1/plp-runtime"),
    key: rpc.key,
    body: JSON.stringify({ kind: "query", path, args: {} }),
    runtimeEnvelope: true,
  };
}

/** Same anonymous plp-runtime query /map and /distribution-map use: one census contract for all maps. */
export function landingDistributionConfig(env: LandingPublicApiEnvironment) {
  return landingRuntimeQueryConfig(env, "memberDirectory:getLiveMemberDistribution");
}

/** Same cutoff as cloudflare/workers/plp-public-landing-assets: older records never replace live artwork. */
export const LANDING_PUBLISHED_AFTER = Date.parse("2026-11-30T00:00:00Z");

/** An explicit Show-on-landing after the cutoff, or a product created after it. */
function publishedAfterCutoff(item: { createdAt?: unknown; landingPublishedAt?: unknown }) {
  return [item.landingPublishedAt, item.createdAt].some(
    (at) => finite(at) && (at as number) > LANDING_PUBLISHED_AFTER,
  );
}

/**
 * Landing merch products (`merch:getLandingShowcase`) created after the cutoff. createdAt is set
 * once on insert; updatedAt is bumped by reorder/sort edits and would re-publish old products.
 */
export function parsePublishedMerchShowcase(body: unknown): LandingShowcaseProduct[] {
  if (!body || typeof body !== "object") return [];
  const { status, value } = body as { status?: unknown; value?: unknown };
  if (status !== "success" || !Array.isArray(value)) return [];
  return value.filter(
    (item): item is LandingShowcaseProduct =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof (item as { slug?: unknown }).slug === "string" &&
      typeof (item as { name?: unknown }).name === "string" &&
      typeof (item as { coverUrl?: unknown }).coverUrl === "string" &&
      publishedAfterCutoff(item as { createdAt?: unknown; landingPublishedAt?: unknown }),
  );
}

export type PublishedSlotImage = { imageUrl: string; altText: string; caption: string | null };

/** Admin Landing Assets slots (`landingAssets:listPublic`) published after the cutoff, by slotKey. */
export function parsePublishedLandingSlots(
  body: unknown,
): Partial<Record<string, PublishedSlotImage[]>> {
  if (!body || typeof body !== "object") return {};
  const { status, value } = body as { status?: unknown; value?: unknown };
  if (status !== "success" || !Array.isArray(value)) return {};
  const slots: Partial<Record<string, PublishedSlotImage[]>> = {};
  for (const raw of value) {
    const row = raw as Record<string, unknown> | null;
    if (!row || typeof row.slotKey !== "string" || row.active !== true) continue;
    // imageUploadedAt changes only on a real upload; toggles/text edits bump updatedAt instead.
    if (!finite(row.imageUploadedAt) || row.imageUploadedAt <= LANDING_PUBLISHED_AFTER) continue;
    const images = (Array.isArray(row.images) ? row.images : []).flatMap((image) => {
      const item = image as Record<string, unknown> | null;
      if (!item || typeof item.imageUrl !== "string" || !item.imageUrl) return [];
      return [
        {
          imageUrl: item.imageUrl,
          altText: typeof item.altText === "string" ? item.altText : "",
          caption: typeof item.caption === "string" && item.caption ? item.caption : null,
        },
      ];
    });
    if (images.length > 0) slots[row.slotKey] = images;
  }
  return slots;
}

/**
 * Champion showcases created in Admin after the cutoff; anything else keeps the verified archive.
 * Uses createdAt because reorder/toggle bump updatedAt on every slide, including old ones.
 */
export function parsePublishedChampionShowcases(body: unknown): ChampionShowcaseSlideResolved[] {
  if (!body || typeof body !== "object") return [];
  const { status, value } = body as { status?: unknown; value?: unknown };
  if (status !== "success" || !value || typeof value !== "object") return [];
  const slides = (value as { championShowcases?: unknown }).championShowcases;
  if (!Array.isArray(slides)) return [];
  return slides.filter(
    (slide): slide is ChampionShowcaseSlideResolved =>
      Boolean(slide) &&
      typeof slide === "object" &&
      finite((slide as { createdAt?: unknown }).createdAt) &&
      (slide as { createdAt: number }).createdAt > LANDING_PUBLISHED_AFTER,
  );
}

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** Trust boundary: keep only aggregate fields; never forward member-level data. */
export function parseLiveDistribution(body: unknown): Distribution | null {
  if (!body || typeof body !== "object") return null;
  const { status, value } = body as { status?: unknown; value?: unknown };
  if (status !== "success" || !value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!finite(v.totalMembers) || !finite(v.totalCities) || !finite(v.totalProvinces)) return null;
  const cities = (Array.isArray(v.cities) ? v.cities : []).flatMap((raw) => {
    const c = raw as Record<string, unknown>;
    if (typeof c?.city !== "string" || !finite(c.count) || !finite(c.lat) || !finite(c.lng))
      return [];
    const province = typeof c.province === "string" ? c.province : "";
    return [
      {
        city: c.city,
        province,
        count: c.count,
        lat: c.lat,
        lng: c.lng,
        members: [],
        resolved: true,
      },
    ];
  });
  return {
    totalMembers: v.totalMembers,
    totalClaimed: 0,
    totalCities: v.totalCities,
    totalProvinces: v.totalProvinces,
    ...(finite(v.verifiedMemberCount) ? { verifiedMemberCount: v.verifiedMemberCount } : {}),
    ...(finite(v.generatedAt) ? { generatedAt: v.generatedAt } : {}),
    cities,
  };
}

/** Same output as the retired Supabase summary RPC, built from public runtime queries. */
export async function loadRuntimeLandingSummary(runtimeUrl: string, signal: AbortSignal) {
  const value = async (path: string) => {
    const config = landingRuntimeQueryConfig(
      {
        VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        VITE_PLP_RUNTIME_URL: runtimeUrl,
      },
      path,
    )!;
    const response = await fetch(config.url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(config.key ? { apikey: config.key } : {}) },
      body: config.body,
      signal,
    });
    const body = response.ok ? await response.json() : null;
    if (body?.status !== "success") throw new Error(`${path} unavailable`);
    return body.value as unknown;
  };
  const [stats, reviews, tournaments] = await Promise.all([
    value("landingStats:getLandingStats"),
    value("publicReviews:listApproved"),
    value("publicContent:publicTournamentList"),
  ]);
  if (!stats || typeof stats !== "object" || !Array.isArray(reviews) || !Array.isArray(tournaments)) {
    throw new Error("Invalid public landing payload");
  }
  return {
    ...stats,
    tournaments,
    // The RPC returned the newest 20 and dropped avatars not hosted by Clerk.
    reviews: (reviews as PublicReview[]).slice(0, 20).map((review) => ({
      ...review,
      avatarUrl: /^https:\/\/img\.clerk\.com\/[^\s<>"']+$/.test(review.avatarUrl ?? "")
        ? review.avatarUrl
        : undefined,
    })),
  };
}

/** Anonymous read of a sanitized public RPC. `error` stays true until a read succeeds. */
export function usePublicRpc<T>(rpc: PublicRpc): { data: T | undefined; error: boolean } {
  const [state, setState] = useState<{ data: T | undefined; error: boolean }>({
    data: undefined,
    error: false,
  });
  useEffect(() => {
    const config = publicRpcConfig(
      {
        VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT,
      },
      rpc,
    );
    const runtimeConfig = import.meta.env.VITE_PLP_RUNTIME_URL
      ? {
          url: import.meta.env.VITE_PLP_RUNTIME_URL as string,
          key: String(import.meta.env.VITE_PLP_RUNTIME_URL).includes(".supabase.co/functions/v1/plp-runtime")
            ? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
            : undefined,
          body: JSON.stringify({
            kind: "query",
            path: rpc === "plp_public_landing_summary_v1"
              ? "landingStats:getLandingStats"
              : "publicContent:publicTournamentList",
            args: {},
          }),
        }
      : null;
    if (!runtimeConfig && !config) {
      setState({ data: undefined, error: true });
      return;
    }
    const controller = new AbortController();
    const runtime = runtimeConfig ?? config!;
    fetch(runtime.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...((runtimeConfig?.key ?? config?.key) ? { apikey: runtimeConfig?.key ?? config!.key } : {}),
      },
      body: runtimeConfig?.body ?? "{}",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`${rpc} unavailable`);
        const body = await response.json();
        if (runtimeConfig) {
          if (body?.status !== "success") throw new Error(`${rpc} unavailable`);
          setState({ data: body.value as T, error: false });
        } else {
          setState({ data: body as T, error: false });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ data: undefined, error: true });
      });
    return () => controller.abort();
  }, [rpc]);
  return state;
}
