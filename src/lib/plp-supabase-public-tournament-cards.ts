/**
 * Read-only, public-safe PLP tournament cards on the pinned Supabase DEV
 * snapshot. Mirrors Convex publicContent.publicTournamentList (rooms +
 * first bracket by roomCode), not tournaments.getPublic/bracket editing.
 * This adapter does not authorize production cutover to stale data.
 */
import { z } from "zod";

export type PublicTournamentCard = {
  id: string;
  title: string;
  status: string;
  matchLabel: string | null;
  timezoneLabel: string | null;
  champion: string | null;
  bracketStatus: string | null;
};

export type PublicTournamentCardEnv = {
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
  VITE_PLP_BACKEND_SOURCE?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
};

const DEV_URL = "https://rlbyswuwtbhssbicgeao.supabase.co";
const PUBLIC_TABLE = "plp_public_tournament_cards_v1";

const record = z.object({
  room_id: z.string().min(1),
  title: z.string(),
  status: z.string(),
  match_label: z.string().nullable(),
  timezone_label: z.string().nullable(),
  champion: z.string().nullable(),
  bracket_status: z.string().nullable(),
  created_at_ms: z.number(),
}).strict();

export function useSupabaseDevPublicTournamentCards(env: PublicTournamentCardEnv): boolean {
  return env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging" &&
    (env.VITE_PLP_BACKEND_SOURCE === "supabase_dev_rooms" ||
     env.VITE_PLP_BACKEND_SOURCE === "supabase_dev_public_reads");
}

export function validateTournamentCardStaging(env: PublicTournamentCardEnv) {
  if (!useSupabaseDevPublicTournamentCards(env)) {
    throw new Error("PLP tournament cards only support explicit Supabase DEV staging");
  }
  if (env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== DEV_URL) {
    throw new Error("PLP tournament cards must use pinned Supabase DEV");
  }
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(key)) {
    throw new Error("Missing Supabase DEV publishable key");
  }
  return { url: DEV_URL + "/rest/v1/" + PUBLIC_TABLE, key };
}

export async function listSupabaseDevPublicTournamentCards(
  env: PublicTournamentCardEnv,
  fetcher: typeof fetch = fetch,
): Promise<PublicTournamentCard[]> {
  const { url, key } = validateTournamentCardStaging(env);
  const query = new URLSearchParams({
    select: "room_id,title,status,match_label,timezone_label,champion,bracket_status,created_at_ms",
    order: "created_at_ms.desc",
    limit: "12",
  });
  const response = await fetcher(url + "?" + query.toString(), {
    method: "GET",
    headers: { apikey: key, accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("PLP DEV public tournament cards read failed (HTTP " + response.status + ")");
  }
  const rows = z.array(record).max(12).parse(await response.json());
  return rows.map(row => ({
    id: row.room_id,
    title: row.title,
    status: row.status,
    matchLabel: row.match_label,
    timezoneLabel: row.timezone_label,
    champion: row.champion,
    bracketStatus: row.bracket_status,
  }));
}
