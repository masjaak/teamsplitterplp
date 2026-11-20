import { describe, expect, it, vi } from "vitest";
import { getSupabaseDevPublicTournamentDetail } from "./plp-supabase-public-tournament-detail";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_PUBLIC_TOURNAMENT_DETAIL: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
};

const detail = {
  tournament: {
    _id: "tournament-1",
    name: "PLP Cup",
    participantMode: "individual",
    teamSize: 1,
    formatPreset: "round_robin",
    status: "completed",
    activeStageId: "stage-1",
    updatedAt: 10,
  },
  room: {
    _id: "room-1",
    roomCode: "cup-1",
    title: "PLP Cup Room",
    status: "Finished",
    maxPlayers: 8,
    matchTime: "Sabtu malam",
    registrationDeadline: "Jumat malam",
    registrationDeadlineAt: null,
    matchAt: null,
    timezoneLabel: "WIB",
  },
  stages: [{
    _id: "stage-1",
    order: 1,
    type: "round_robin",
    name: "Round Robin",
    status: "completed",
    participantIds: null,
    config: { groupCount: 1, balanced: false, pointsWin: 3, pointsLoss: 0 },
  }],
  participants: [
    { _id: "p1", sourceType: "player", sourceTeamName: null, displayName: "Pak 1", teamIdentity: null, seed: 1, group: null, qualifyingRank: null },
    { _id: "p2", sourceType: "player", sourceTeamName: null, displayName: "Pak 2", teamIdentity: null, seed: 2, group: null, qualifyingRank: null },
    { _id: "p3", sourceType: "player", sourceTeamName: null, displayName: "Pak 3", teamIdentity: null, seed: 3, group: null, qualifyingRank: null },
  ],
  matches: [{
    _id: "match-1",
    stageId: "stage-1",
    matchKey: "rr-1",
    group: null,
    bracketSection: "round_robin",
    round: 1,
    matchNumber: 1,
    participantAId: "p1",
    participantBId: "p2",
    scoreA: 2,
    scoreB: 0,
    winnerParticipantId: "p1",
    status: "finished",
    scheduledAt: null,
    scheduleSource: null,
    scheduleRevision: null,
    bestOf: 1,
    nextMatchKey: null,
    nextSlot: null,
    loserNextMatchKey: null,
    loserNextSlot: null,
  }],
};

describe("DEV public tournament-detail adapter", () => {
  it("fails closed outside the explicit DEV staging flag", async () => {
    const fetcher = vi.fn();
    await expect(getSupabaseDevPublicTournamentDetail(
      { ...env, VITE_PLP_SUPABASE_PUBLIC_TOURNAMENT_DETAIL: undefined },
      "tournament-1",
      fetcher as unknown as typeof fetch,
    )).rejects.toThrow(/staging-only/);
    await expect(getSupabaseDevPublicTournamentDetail(
      { ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" },
      "tournament-1",
      fetcher as unknown as typeof fetch,
    )).rejects.toThrow(/staging-only/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("reads only the safe detail contract and computes deterministic standings", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => [{ convex_id: "tournament-1", detail, updated_at_ms: 10 }],
    })) as unknown as typeof fetch;

    const result = await getSupabaseDevPublicTournamentDetail(env, "tournament-1", fetcher);

    expect(result?.tournament.name).toBe("PLP Cup");
    expect(result?.standings.map(({ participantId, rank }) => [participantId, rank])).toEqual([
      ["p1", 1], ["p3", 2], ["p2", 3],
    ]);
    expect(result?.standings[0]).toMatchObject({
      played: 1, wins: 1, losses: 0, points: 3,
      gameWins: 2, gameLosses: 0, scoreDiff: 2,
      stageId: "stage-1", displayName: "Pak 1",
    });
    const [url, init] = vi.mocked(fetcher).mock.calls[0];
    expect(String(url)).toContain("plp_public_tournament_detail_v1");
    expect(String(url)).toContain("convex_id=eq.tournament-1");
    expect(init?.method).toBe("GET");
    expect(init?.headers).toEqual({ apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY, accept: "application/json" });
  });

  it("rejects detail payloads containing private identity fields", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => [{
        convex_id: "tournament-1",
        detail: {
          ...detail,
          participants: [{ ...detail.participants[0], sourceProfileId: "profile-private" }],
        },
        updated_at_ms: 10,
      }],
    })) as unknown as typeof fetch;
    await expect(getSupabaseDevPublicTournamentDetail(env, "tournament-1", fetcher))
      .rejects.toThrow(/Unrecognized key/);
  });

  it("returns null for draft and missing public tournaments", async () => {
    const fetcher = vi.fn(async () => ({ ok: true, status: 200, json: async () => [] })) as unknown as typeof fetch;
    await expect(getSupabaseDevPublicTournamentDetail(env, "missing", fetcher)).resolves.toBeNull();
  });
});
