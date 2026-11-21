import { useEffect, useMemo } from "react";
import { useQuery } from "convex/react";
import { useQuery as useReactQuery, useQueryClient } from "@tanstack/react-query";
import { anyApi } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { buildLandingAssetMap, type LandingImageAsset } from "@/features/landing/landingAssetUtils";
import { buildPublicSocialLinks } from "@/features/landing/PublicChrome";
import {
  getSupabaseDevPublicLandingStats,
  subscribeToSupabaseDevPublicLandingStats,
  SUPABASE_DEV_PUBLIC_LANDING_STATS_QUERY_KEY,
  useSupabaseDevPublicLandingStats,
} from "@/lib/plp-supabase-public-landing-stats";

type CommunitySettings = {
  sosmedLinks: Array<{ platform: string; username: string; url: string }>;
};

type LandingStats = {
  signedInMembersCount: number;
  uniqueCitiesCount: number;
  activeRoomCount: number;
  seasonCount: number;
};

export function useAboutPublicData() {
  const queryClient = useQueryClient();
  const stagingEnv = useMemo(
    () => ({
      VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as
        string | undefined,
      VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
      VITE_PLP_SUPABASE_LANDING_STATS: import.meta.env.VITE_PLP_SUPABASE_LANDING_STATS as
        string | undefined,
      VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
      VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
        string | undefined,
    }),
    [],
  );
  const stagingSupabase = useSupabaseDevPublicLandingStats(stagingEnv);
  const convexSettings = useQuery(
    anyApi.community.getCommunitySettings,
    stagingSupabase ? "skip" : {},
  ) as CommunitySettings | null | undefined;
  const convexStats = useQuery(
    anyApi.landingStats.getLandingStats,
    stagingSupabase ? "skip" : {},
  ) as LandingStats | undefined;
  const { data: supabaseStats } = useReactQuery({
    queryKey: SUPABASE_DEV_PUBLIC_LANDING_STATS_QUERY_KEY,
    queryFn: () => getSupabaseDevPublicLandingStats(stagingEnv),
    enabled: stagingSupabase,
    staleTime: 60_000,
    retry: 1,
  });
  const assets = useQuery(api.landingAssets.listPublic, stagingSupabase ? "skip" : {}) as
    LandingImageAsset[] | undefined;

  useEffect(() => {
    if (!stagingSupabase) return;
    return subscribeToSupabaseDevPublicLandingStats(stagingEnv, () => {
      void queryClient.invalidateQueries({ queryKey: SUPABASE_DEV_PUBLIC_LANDING_STATS_QUERY_KEY });
    });
  }, [queryClient, stagingEnv, stagingSupabase]);

  return {
    assetMap: buildLandingAssetMap(assets),
    socialLinks: buildPublicSocialLinks(stagingSupabase ? [] : (convexSettings?.sosmedLinks ?? [])),
    stats: stagingSupabase ? supabaseStats : convexStats,
    loading: assets === undefined && !stagingSupabase,
  };
}
