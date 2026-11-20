import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getRoomByCode } from "@/lib/rooms";
import { rowToPlayer } from "@/lib/players";
import {
  listSupabaseDevRoomPlayers,
  subscribeToSupabaseDevRooms,
  useSupabaseDevRoomRegistration,
  type SupabaseDevRoomsEnv,
} from "@/lib/plp-supabase-public-rooms";

export function useSupabaseRoomRegistrationData(roomCode: string) {
  const env: SupabaseDevRoomsEnv = {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as string | undefined,
    VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
    VITE_PLP_SUPABASE_ROOM_REGISTRATION: import.meta.env.VITE_PLP_SUPABASE_ROOM_REGISTRATION as string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined,
  };
  const enabled = useSupabaseDevRoomRegistration(env);
  const queryClient = useQueryClient();
  const room = useQuery({
    queryKey: ["plp", "staging", "supabase-dev", "room", roomCode],
    queryFn: () => getRoomByCode(roomCode),
    enabled: enabled && Boolean(roomCode),
    retry: false,
  });
  const roster = useQuery({
    queryKey: ["plp", "staging", "supabase-dev", "roomPlayers", roomCode],
    queryFn: async () => (await listSupabaseDevRoomPlayers(env, roomCode)).map(rowToPlayer),
    enabled: enabled && Boolean(roomCode),
    retry: false,
  });

  useEffect(() => {
    if (!enabled) return;
    const queryKey = ["plp", "staging", "supabase-dev", "roomPlayers", roomCode] as const;
    return subscribeToSupabaseDevRooms(env, () => {
      void queryClient.invalidateQueries({ queryKey });
    });
  }, [enabled, queryClient, roomCode, env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY]);

  if (enabled && room.isError) throw room.error;
  if (enabled && roster.isError) throw roster.error;
  return {
    enabled,
    room: room.data,
    roomLoading: room.isPending,
    players: roster.data,
    validPlayerCount: roster.data?.filter((player) => player.is_valid).length,
  };
}
