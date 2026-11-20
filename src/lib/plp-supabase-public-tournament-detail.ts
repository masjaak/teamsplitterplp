import { z } from "zod";
import {
  DEV_SUPABASE_HOST,
  useSupabaseDevRooms,
  validatedDevConfig,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-dev-config";
import { findBrandedTeamByName, type TeamIdentity } from "./branded-teams";
import { rankRoundRobin } from "./tournament-round-robin";

export type SupabasePublicTournamentDetailEnv = SupabaseDevRoomsEnv & {
  VITE_PLP_SUPABASE_PUBLIC_TOURNAMENT_DETAIL?: string;
};

const teamIdentity = z.object({
  key: z.string(),
  name: z.string(),
  code: z.string(),
  accent: z.string(),
  logoSrc: z.string(),
}).strict();

const detailSchema = z.object({
  tournament: z.object({
    _id: z.string().min(1),
    name: z.string(),
    participantMode: z.string(),
    teamSize: z.number(),
    formatPreset: z.string(),
    status: z.string(),
    activeStageId: z.string().nullable(),
    updatedAt: z.number(),
  }).strict(),
  room: z.object({
    _id: z.string(),
    roomCode: z.string(),
    title: z.string(),
    status: z.string(),
    maxPlayers: z.number(),
    matchTime: z.string(),
    registrationDeadline: z.string(),
    registrationDeadlineAt: z.string().nullable(),
    matchAt: z.string().nullable(),
    timezoneLabel: z.string().nullable(),
  }).strict().nullable(),
  stages: z.array(z.object({
    _id: z.string().min(1),
    order: z.number(),
    type: z.string(),
    name: z.string(),
    status: z.string(),
    participantIds: z.array(z.string()).nullable(),
    config: z.object({
      groupCount: z.number().int().min(1),
      balanced: z.boolean(),
      pointsWin: z.number(),
      pointsLoss: z.number(),
    }).strict(),
  }).strict()),
  participants: z.array(z.object({
    _id: z.string().min(1),
    sourceType: z.string(),
    sourceTeamName: z.string().nullable(),
    displayName: z.string(),
    teamIdentity: teamIdentity.nullable(),
    seed: z.number().nullable(),
    group: z.string().nullable(),
    qualifyingRank: z.number().nullable(),
  }).strict()),
  matches: z.array(z.object({
    _id: z.string().min(1),
    stageId: z.string().min(1),
    matchKey: z.string(),
    group: z.string().nullable(),
    bracketSection: z.string().nullable(),
    round: z.number(),
    matchNumber: z.number(),
    participantAId: z.string().nullable(),
    participantBId: z.string().nullable(),
    scoreA: z.number().nullable(),
    scoreB: z.number().nullable(),
    winnerParticipantId: z.string().nullable(),
    status: z.string(),
    scheduledAt: z.number().nullable(),
    scheduleSource: z.enum(["manual", "auto"]).nullable(),
    scheduleRevision: z.number().nullable(),
    bestOf: z.number(),
    nextMatchKey: z.string().nullable(),
    nextSlot: z.string().nullable(),
    loserNextMatchKey: z.string().nullable(),
    loserNextSlot: z.string().nullable(),
  }).strict()),
}).strict();

const rowSchema = z.object({
  convex_id: z.string().min(1),
  detail: detailSchema,
  updated_at_ms: z.number(),
}).strict();

export type PublicTournamentDetail = z.infer<typeof detailSchema> & {
  standings: Array<{
    participantId: string;
    played: number;
    wins: number;
    losses: number;
    points: number;
    gameWins: number;
    gameLosses: number;
    scoreDiff: number;
    rank: number;
    stageId: string;
    group?: string;
    displayName: string;
  }>;
};

export const SUPABASE_DEV_PUBLIC_TOURNAMENT_DETAIL_QUERY_KEY = [
  "plp", "staging", "supabase-dev", "publicTournamentDetail",
] as const;

export function getSupabasePublicTournamentDetailEnv(): SupabasePublicTournamentDetailEnv {
  return {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as string | undefined,
    VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
    VITE_PLP_SUPABASE_PUBLIC_TOURNAMENT_DETAIL: import.meta.env.VITE_PLP_SUPABASE_PUBLIC_TOURNAMENT_DETAIL as string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined,
  };
}

export function useSupabaseDevPublicTournamentDetail(env: SupabasePublicTournamentDetailEnv): boolean {
  return useSupabaseDevRooms(env) && env.VITE_PLP_SUPABASE_PUBLIC_TOURNAMENT_DETAIL === "true";
}

function resolveTeamIdentity(sourceType: string, displayName: string, value: TeamIdentity | null) {
  if (value?.key && value.name) return value;
  if (sourceType !== "team") return undefined;
  const legacy = findBrandedTeamByName(displayName);
  return legacy.index > 0
    ? { key: legacy.key, name: legacy.name, code: legacy.code, accent: legacy.accent, logoSrc: legacy.logoSrc }
    : undefined;
}

function computeStandings(detail: z.infer<typeof detailSchema>) {
  const displayNameById = new Map(detail.participants.map((participant) => [participant._id, participant.displayName]));
  return detail.stages.flatMap((stage) => {
    if (stage.type !== "round_robin") return [];
    const stageParticipants = stage.participantIds?.length
      ? stage.participantIds.map((id) => detail.participants.find((participant) => participant._id === id))
        .filter((participant): participant is (typeof detail.participants)[number] => Boolean(participant))
      : stage.order === 1 ? detail.participants : [];
    const groups = stage.config.balanced || stage.config.groupCount > 1
      ? [...new Set(stageParticipants.map((participant) => participant.group ?? "A"))]
      : ["overall"];
    return groups.flatMap((group) => {
      const groupParticipants = group === "overall"
        ? stageParticipants
        : stageParticipants.filter((participant) => (participant.group ?? "A") === group);
      const ids = new Set(groupParticipants.map((participant) => participant._id));
      const ranked = rankRoundRobin({
        participants: groupParticipants.map((participant) => ({
          id: participant._id,
          displayName: participant.displayName,
          seed: participant.seed ?? undefined,
          group: participant.group ?? undefined,
        })),
        matches: detail.matches.filter((match) =>
          match.stageId === stage._id && match.status === "finished" &&
          match.participantAId !== null && ids.has(match.participantAId) &&
          match.participantBId !== null && ids.has(match.participantBId) &&
          match.scoreA !== null && match.scoreB !== null,
        ).map((match) => ({
          participantAId: match.participantAId!,
          participantBId: match.participantBId!,
          scoreA: match.scoreA!,
          scoreB: match.scoreB!,
        })),
        pointsWin: stage.config.pointsWin,
        pointsLoss: stage.config.pointsLoss,
        topN: Math.max(1, groupParticipants.length),
      });
      return ranked.standings.map((row) => ({
        ...row,
        stageId: stage._id,
        group: group === "overall" ? undefined : group,
        displayName: displayNameById.get(row.participantId) ?? "Participant",
      }));
    });
  });
}

export async function getSupabaseDevPublicTournamentDetail(
  env: SupabasePublicTournamentDetailEnv,
  tournamentId: string,
  fetcher: typeof fetch = fetch,
): Promise<PublicTournamentDetail | null> {
  if (!useSupabaseDevPublicTournamentDetail(env)) {
    throw new Error("Supabase public tournament detail is staging-only");
  }
  const { publishableKey } = validatedDevConfig(env);
  const query = new URLSearchParams({
    select: "convex_id,detail,updated_at_ms",
    convex_id: `eq.${tournamentId}`,
    limit: "1",
  });
  const response = await fetcher(`${DEV_SUPABASE_HOST}/rest/v1/plp_public_tournament_detail_v1?${query}`, {
    method: "GET",
    headers: { apikey: publishableKey, accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("Supabase DEV tournament detail failed (HTTP " + response.status + ")");
  }
  const rows = z.array(rowSchema).max(1).parse(await response.json());
  if (!rows.length) return null;
  if (rows[0].convex_id !== tournamentId) throw new Error("Supabase DEV tournament id mismatch");
  const detail = rows[0].detail;
  return {
    ...detail,
    participants: detail.participants.map((participant) => ({
      ...participant,
      teamIdentity: resolveTeamIdentity(
        participant.sourceType,
        participant.displayName,
        participant.teamIdentity,
      ) ?? null,
    })),
    standings: computeStandings(detail),
  };
}

export function subscribeToSupabaseDevPublicTournamentDetail(
  env: SupabasePublicTournamentDetailEnv,
  tournamentId: string,
  onChange: () => void,
): (() => void) | undefined {
  if (!useSupabaseDevPublicTournamentDetail(env)) return;
  const { publishableKey } = validatedDevConfig(env);
  let disposed = false;
  let removeChannel: (() => void) | undefined;
  void import("@supabase/supabase-js").then(({ createClient }) => {
    if (disposed) return;
    const client = createClient(DEV_SUPABASE_HOST, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const channel = client
      .channel(`plp-public-tournament-detail-${tournamentId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "plp_public_tournament_detail_v1",
          filter: `convex_id=eq.${tournamentId}`,
        },
        onChange,
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") onChange();
      });
    removeChannel = () => { void client.removeChannel(channel); };
  }).catch(() => {
    if (!disposed) onChange();
  });
  return () => {
    disposed = true;
    removeChannel?.();
  };
}
