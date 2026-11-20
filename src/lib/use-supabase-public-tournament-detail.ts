import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getSupabaseDevPublicTournamentDetail,
  subscribeToSupabaseDevPublicTournamentDetail,
  SUPABASE_DEV_PUBLIC_TOURNAMENT_DETAIL_QUERY_KEY,
  useSupabaseDevPublicTournamentDetail,
  type PublicTournamentDetail,
  type SupabasePublicTournamentDetailEnv,
} from "./plp-supabase-public-tournament-detail";

export function useSupabasePublicTournamentDetail(
  tournamentId: string,
  env: SupabasePublicTournamentDetailEnv,
) {
  const enabled = useSupabaseDevPublicTournamentDetail(env);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [...SUPABASE_DEV_PUBLIC_TOURNAMENT_DETAIL_QUERY_KEY, tournamentId],
    queryFn: () => getSupabaseDevPublicTournamentDetail(env, tournamentId),
    enabled,
    retry: false,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!enabled) return;
    return subscribeToSupabaseDevPublicTournamentDetail(env, tournamentId, () => {
      void queryClient.invalidateQueries({
        queryKey: [...SUPABASE_DEV_PUBLIC_TOURNAMENT_DETAIL_QUERY_KEY, tournamentId],
      });
    });
  }, [
    enabled,
    env.VITE_SUPABASE_PUBLISHABLE_KEY,
    env.VITE_SUPABASE_URL,
    queryClient,
    tournamentId,
  ]);

  return {
    enabled,
    data: query.data as PublicTournamentDetail | null | undefined,
    error: query.error,
    isPending: query.isPending,
  };
}
