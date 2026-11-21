import { createClient } from "@supabase/supabase-js";
import { useEffect, useMemo } from "react";
import { useQuery as useConvexQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useQuery as useReactQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import type { CityData } from "@/services/locationAggregator";
import { rowToSnapshot, type SnapshotData, type SnapshotRow } from "@/lib/distribution-snapshots";

const DEV_URL = "https://rlbyswuwtbhssbicgeao.supabase.co";
const PUBLIC_FUNCTION = `${DEV_URL}/functions/v1/plp-public-distribution`;

export type PublicDistributionMapEnv = {
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
  VITE_PLP_SUPABASE_PUBLIC_DISTRIBUTION_MAP?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
};

export type PublicDistributionCityRequest = {
  cityKey: string;
  provinceKey?: string;
  locationId?: string;
};

const citySchema = z
  .object({
    city: z.string().min(1),
    province: z.string().min(1),
    cityId: z.string().optional(),
    provinceId: z.string().optional(),
    locationId: z.string().optional(),
    entityType: z.enum(["kota", "kabupaten"]).optional(),
    count: z.number().finite().nonnegative(),
    lat: z.number().finite().min(-90).max(90),
    lng: z.number().finite().min(-180).max(180),
    resolved: z.boolean(),
    approx: z.boolean().optional(),
    members: z.array(z.string()).max(0),
  })
  .strict();

const provinceSchema = z
  .object({
    province: z.string().min(1),
    provinceId: z.string().optional(),
    count: z.number().finite().nonnegative(),
  })
  .strict();

const previousCitySchema = z
  .object({
    city: z.string().min(1),
    province: z.string().min(1),
    cityId: z.string().optional(),
    provinceId: z.string().optional(),
    locationId: z.string().optional(),
    entityType: z.enum(["kota", "kabupaten"]).optional(),
    count: z.number().finite().nonnegative(),
    lat: z.number().finite().min(-90).max(90).default(0),
    lng: z.number().finite().min(-180).max(180).default(0),
    resolved: z.boolean().default(false),
    approx: z.boolean().optional(),
    members: z.array(z.string()).max(0).default([]),
  })
  .strict();

const mapSummarySchema = z
  .object({
    sourceVersion: z.string().min(1),
    sourceFingerprint: z.string().min(1),
    generatedAt: z.number().finite().nonnegative(),
    latestSourceUpdatedAt: z.number().finite().nonnegative(),
    totalMembers: z.number().int().nonnegative(),
    totalCities: z.number().int().nonnegative(),
    totalProvinces: z.number().int().nonnegative(),
    verifiedMemberCount: z.number().int().nonnegative(),
    missingLocationCount: z.number().int().nonnegative(),
    rawOnlyLocationCount: z.number().int().nonnegative(),
    unresolvedLocationCount: z.number().int().nonnegative(),
    cities: z.array(citySchema).max(5_000),
    provinces: z.array(provinceSchema).max(500),
  })
  .strict();

const previousDataSchema = z
  .object({
    cities: z.array(previousCitySchema).max(5_000),
    provinces: z.array(provinceSchema).max(500),
  })
  .strict();

const mapResponseSchema = z
  .object({ live: mapSummarySchema, previousData: previousDataSchema.nullable() })
  .strict();

const cityResponseSchema = z
  .object({
    status: z.enum(["complete", "zero_members"]),
    city: z.string(),
    province: z.string(),
    aggregateCount: z.number().int().nonnegative().max(5_000),
    members: z.array(z.string()).max(5_000),
    visibleMemberCount: z.number().int().nonnegative().max(5_000),
    unresolvedMemberCount: z.number().int().nonnegative().max(5_000),
    consistencyStatus: z.enum(["complete", "zero_members"]),
    snapshotVersion: z.string().min(1),
    sourceFingerprint: z.string().min(1),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.aggregateCount !== value.visibleMemberCount + value.unresolvedMemberCount ||
      value.members.length !== value.visibleMemberCount
    ) {
      context.addIssue({ code: "custom", message: "city projection count mismatch" });
    }
  });

export type PublicDistributionMap = z.output<typeof mapSummarySchema>;
export type PublicDistributionCity = z.output<typeof cityResponseSchema>;
export type PublicDistributionMapResponse = z.output<typeof mapResponseSchema>;

export function getSupabaseDevPublicDistributionMapEnv(): PublicDistributionMapEnv {
  return {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as
      string | undefined,
    VITE_PLP_SUPABASE_PUBLIC_DISTRIBUTION_MAP: import.meta.env
      .VITE_PLP_SUPABASE_PUBLIC_DISTRIBUTION_MAP as string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
      string | undefined,
  };
}

export const SUPABASE_DEV_PUBLIC_DISTRIBUTION_MAP_QUERY_KEY = [
  "plp",
  "staging",
  "supabase-dev",
  "public-distribution-map",
] as const;

export const SUPABASE_DEV_PUBLIC_DISTRIBUTION_CITY_QUERY_KEY = [
  ...SUPABASE_DEV_PUBLIC_DISTRIBUTION_MAP_QUERY_KEY,
  "city",
] as const;

export function isSupabaseDevPublicDistributionMapEnabled(env: PublicDistributionMapEnv): boolean {
  return (
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging" &&
    env.VITE_PLP_SUPABASE_PUBLIC_DISTRIBUTION_MAP === "true"
  );
}

function validateConfig(env: PublicDistributionMapEnv) {
  if (!isSupabaseDevPublicDistributionMapEnabled(env)) {
    throw new Error("PLP Supabase public distribution map is not enabled for this runtime");
  }
  if (env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== DEV_URL) {
    throw new Error("PLP public distribution map requires the pinned Supabase DEV project");
  }
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(key)) {
    throw new Error("Missing Supabase DEV publishable key");
  }
  return { key };
}

async function request<Schema extends z.ZodTypeAny>(
  env: PublicDistributionMapEnv,
  params: URLSearchParams,
  schema: Schema,
  fetcher: typeof fetch,
): Promise<z.output<Schema>> {
  const { key } = validateConfig(env);
  const response = await fetcher(`${PUBLIC_FUNCTION}?${params.toString()}`, {
    method: "GET",
    headers: { apikey: key, accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`PLP DEV public distribution request failed (HTTP ${response.status})`);
  }
  try {
    return schema.parse(await response.json());
  } catch {
    throw new Error("PLP DEV public distribution response is invalid");
  }
}

export function fetchSupabaseDevPublicDistributionMap(
  env: PublicDistributionMapEnv,
  fetcher: typeof fetch = fetch,
): Promise<PublicDistributionMapResponse> {
  return request(env, new URLSearchParams({ view: "summary" }), mapResponseSchema, fetcher);
}

export function fetchSupabaseDevPublicDistributionCity(
  env: PublicDistributionMapEnv,
  city: PublicDistributionCityRequest,
  fetcher: typeof fetch = fetch,
): Promise<PublicDistributionCity> {
  if (!city.cityKey.trim() || city.cityKey.length > 160) {
    return Promise.reject(new Error("PLP DEV public distribution city key is invalid"));
  }
  const params = new URLSearchParams({ view: "city", cityKey: city.cityKey });
  if (city.provinceKey) params.set("provinceKey", city.provinceKey);
  if (city.locationId) params.set("locationId", city.locationId);
  return request(env, params, cityResponseSchema, fetcher);
}

export function subscribeToSupabaseDevPublicDistributionMap(
  env: PublicDistributionMapEnv,
  onChange: () => void,
): (() => void) | undefined {
  if (!isSupabaseDevPublicDistributionMapEnabled(env)) return;
  let key: string;
  try {
    ({ key } = validateConfig(env));
  } catch {
    return;
  }
  const client = createClient(DEV_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  let disposed = false;
  const channel = client
    .channel("plp-public-distribution-map")
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "plp_public_distribution_invalidation_v1",
        filter: "id=eq.current",
      },
      () => {
        if (!disposed) onChange();
      },
    )
    .subscribe((status) => {
      if (disposed) return;
      if (
        status === "SUBSCRIBED" ||
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT" ||
        status === "CLOSED"
      ) {
        onChange();
      }
    });
  return () => {
    disposed = true;
    void client.removeChannel(channel);
  };
}

type LiveMapData = PublicDistributionMap & { cities: CityData[] };

export function useSupabaseDevPublicDistributionMapData() {
  const queryClient = useQueryClient();
  const env = useMemo(getSupabaseDevPublicDistributionMapEnv, []);
  const enabled = isSupabaseDevPublicDistributionMapEnabled(env);
  const supabaseQuery = useReactQuery({
    queryKey: SUPABASE_DEV_PUBLIC_DISTRIBUTION_MAP_QUERY_KEY,
    queryFn: () => fetchSupabaseDevPublicDistributionMap(env),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
  const convexLive = useConvexQuery(
    anyApi.memberDirectory.getLiveMemberDistribution,
    enabled ? "skip" : {},
  ) as LiveMapData | undefined;
  const snapshotRows = useConvexQuery(
    anyApi.distributionSnapshots.listAll,
    enabled ? "skip" : {},
  ) as SnapshotRow[] | null | undefined;
  const live = enabled ? supabaseQuery.data?.live : convexLive;
  const previousData = useMemo<SnapshotData | null>(() => {
    if (enabled) return supabaseQuery.data?.previousData ?? null;
    if (!snapshotRows) return null;
    const archived = snapshotRows.filter((row) => row.status !== "active");
    return archived.length ? rowToSnapshot(archived[0]).data : null;
  }, [enabled, snapshotRows, supabaseQuery.data]);

  useEffect(() => {
    if (!enabled) return;
    return subscribeToSupabaseDevPublicDistributionMap(env, () => {
      void queryClient.invalidateQueries({
        queryKey: SUPABASE_DEV_PUBLIC_DISTRIBUTION_MAP_QUERY_KEY,
      });
    });
  }, [enabled, env, queryClient]);

  return {
    enabled,
    live,
    previousData,
    isPending: enabled ? supabaseQuery.isPending : convexLive === undefined,
    isError: enabled && supabaseQuery.isError,
    refetch: supabaseQuery.refetch,
  };
}
