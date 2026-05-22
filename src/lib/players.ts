import { supabase } from "@/integrations/supabase/client";

export const ROLES = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner", "Flex"] as const;
export const CORE_ROLES = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"] as const;
export const RANKS = ["Epic", "Legend", "Mythic", "Mythical Honor", "Mythical Glory", "Mythical Immortal"] as const;
export const STATUSES = ["Ready", "Tentative", "Cadangan"] as const;

export type Role = (typeof ROLES)[number];
export type CoreRole = (typeof CORE_ROLES)[number];
export type Rank = (typeof RANKS)[number];
export type Status = (typeof STATUSES)[number];

export type Player = {
  id: string;
  name: string;
  nickname: string;
  main_role: Role;
  secondary_role: Role | null;
  rank: Rank;
  status: Status;
  is_valid: boolean;
  created_at: string;
  updated_at: string;
};

export type NewPlayer = Omit<Player, "id" | "created_at" | "updated_at" | "is_valid">;

export async function fetchPlayers(): Promise<Player[]> {
  const { data, error } = await supabase
    .from("players")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Player[];
}

export async function insertPlayer(p: NewPlayer) {
  const { error } = await supabase.from("players").insert(p);
  if (error) throw error;
}

export async function updatePlayer(id: string, patch: Partial<Player>) {
  const { error } = await supabase.from("players").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deletePlayer(id: string) {
  const { error } = await supabase.from("players").delete().eq("id", id);
  if (error) throw error;
}

export async function nicknameExists(nickname: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("players")
    .select("id")
    .ilike("nickname", nickname)
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}
