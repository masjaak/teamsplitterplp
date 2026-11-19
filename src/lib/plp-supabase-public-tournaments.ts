/**
 * PLP public tournament listing, Supabase DEV shadow-read contract.
 *
 * Explicitly staging-only. This is a minimal public tournament summary
 * projection, NOT the full Convex public tournament/bracket contract.
 * No live production fallback and no write endpoints.
 */
import { z } from "zod";

const DEV_ORIGIN = "https://rlbyswuwtbhssbicgeao.supabase.co";
const table = "plp_public_tournaments_v1";

export type PublicTournamentStagingEnv = {
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
  VITE_PLP_BACKEND_SOURCE?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
};

const record = z.object({
  convex_id: z.string().min(1),
  room_id: z.string().min(1),
  name: z.string().min(1),
  participant_mode: z.string().min(1),
  team_size: z.number().nonnegative(),
  format_preset: z.string(),
  status: z.string().refine(v => v !== "draft" && v !== "archived"),
  active_stage_id: z.string().nullable(),
  created_at_ms: z.number(),
  updated_at_ms: z.number(),
  started_at_ms: z.number().nullable(),
  completed_at_ms: z.number().nullable(),
}).strict();

export type PublicTournamentSummary = {
  id: string;
  roomId: string;
  name: string;
  participantMode: string;
  teamSize: number;
  formatPreset: string;
  status: string;
  activeStageId: string | null;
  createdAt: number;
  updatedAt: number;
  startedAt: number | null;
  completedAt: number | null;
};

function validateEnv(env: PublicTournamentStagingEnv) {
  if (env.VITE_PLP_RUNTIME_ENVIRONMENT !== "staging" ||
      env.VITE_PLP_BACKEND_SOURCE !== "supabase_dev_tournaments") {
    throw new Error("Supabase tournament preview is staging-only");
  }
  if (env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== DEV_ORIGIN) {
    throw new Error("Supabase tournament preview must use isolated DEV project");
  }
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !/^(sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(key)) {
    throw new Error("Supabase publishable key is missing");
  }
  return {key, endpoint: DEV_ORIGIN + "/rest/v1/" + table};
}

export async function listPublicTournamentSummariesDev(
  env: PublicTournamentStagingEnv,
  fetcher: typeof fetch = fetch,
): Promise<PublicTournamentSummary[]> {
  const {key, endpoint} = validateEnv(env);
  const query = new URLSearchParams({
    select: [
      "convex_id","room_id","name","participant_mode","team_size",
      "format_preset","status","active_stage_id","created_at_ms",
      "updated_at_ms","started_at_ms","completed_at_ms",
    ].join(","),
    order:"updated_at_ms.desc",
    limit:"100",
  });
  const res = await fetcher(endpoint + "?" + query.toString(), {
    method: "GET",
    cache: "no-store",
    headers: {apikey:key,accept:"application/json"},
  });
  if (!res.ok) throw new Error("Supabase public tournament read failed (HTTP " + res.status + ")");
  const rows = z.array(record).max(100).parse(await res.json());
  return rows.map(t => ({
    id:t.convex_id,roomId:t.room_id,name:t.name,
    participantMode:t.participant_mode,teamSize:t.team_size,
    formatPreset:t.format_preset,status:t.status,
    activeStageId:t.active_stage_id,createdAt:t.created_at_ms,
    updatedAt:t.updated_at_ms,startedAt:t.started_at_ms,
    completedAt:t.completed_at_ms,
  }));
}
