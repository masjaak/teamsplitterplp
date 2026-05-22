import { supabase } from "@/integrations/supabase/client";

export const FORM_STATUSES = ["Open", "Closed"] as const;
export type FormStatus = (typeof FORM_STATUSES)[number];

export type MabarSettings = {
  id: string;
  session_title: string;
  mabar_time: string;
  registration_deadline: string;
  max_players: number;
  form_status: FormStatus;
  admin_note: string;
  created_at: string;
  updated_at: string;
};

export const DEFAULT_SETTINGS: Omit<MabarSettings, "id" | "created_at" | "updated_at"> = {
  session_title: "Mabar Pak Login Pak",
  mabar_time: "21.00 WIB",
  registration_deadline: "20.50 WIB",
  max_players: 50,
  form_status: "Open",
  admin_note: "Isi data sesuai role utama biar split team lebih rapi.",
};

export async function fetchMabarSettings(): Promise<MabarSettings> {
  const { data, error } = await supabase
    .from("mabar_settings")
    .select("*")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (data) return data as MabarSettings;
  // Auto-create default row if missing.
  const { data: inserted, error: insertErr } = await supabase
    .from("mabar_settings")
    .insert(DEFAULT_SETTINGS)
    .select("*")
    .single();
  if (insertErr) throw insertErr;
  return inserted as MabarSettings;
}

export async function updateMabarSettings(
  id: string,
  patch: Partial<Omit<MabarSettings, "id" | "created_at" | "updated_at">>,
) {
  const { error } = await supabase.from("mabar_settings").update(patch).eq("id", id);
  if (error) throw error;
}

export async function countValidPlayers(): Promise<number> {
  const { count, error } = await supabase
    .from("players")
    .select("id", { count: "exact", head: true })
    .eq("is_valid", true);
  if (error) throw error;
  return count ?? 0;
}
