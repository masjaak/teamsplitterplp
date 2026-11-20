import { beforeEach, describe, expect, it, vi } from "vitest";

const realtime = vi.hoisted(() => {
  const channel = { on: vi.fn(), subscribe: vi.fn() };
  const client = { channel: vi.fn(), removeChannel: vi.fn() };
  return { channel, client, createClient: vi.fn() };
});

vi.mock("@supabase/supabase-js", () => ({ createClient: realtime.createClient }));

import { subscribeToSupabaseDevPublicTournamentDetail } from "./plp-supabase-public-tournament-detail";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_PUBLIC_TOURNAMENT_DETAIL: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
};

describe("DEV public tournament detail Realtime", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    realtime.channel.on.mockReturnValue(realtime.channel);
    realtime.channel.subscribe.mockReturnValue(realtime.channel);
    realtime.client.channel.mockReturnValue(realtime.channel);
    realtime.client.removeChannel.mockResolvedValue("ok");
    realtime.createClient.mockReturnValue(realtime.client);
  });

  it("watches one tournament detail row and removes the channel", async () => {
    const onChange = vi.fn();
    const stop = subscribeToSupabaseDevPublicTournamentDetail(env, "tournament-1", onChange);
    await vi.waitFor(() => expect(realtime.createClient).toHaveBeenCalledOnce());
    expect(realtime.client.channel).toHaveBeenCalledWith("plp-public-tournament-detail-tournament-1");
    expect(realtime.channel.on).toHaveBeenCalledWith(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "plp_public_tournament_detail_v1",
        filter: "convex_id=eq.tournament-1",
      },
      onChange,
    );
    realtime.channel.subscribe.mock.calls[0][0]("SUBSCRIBED");
    realtime.channel.on.mock.calls[0][2]({ eventType: "UPDATE" });
    expect(onChange).toHaveBeenCalledTimes(2);
    stop?.();
    expect(realtime.client.removeChannel).toHaveBeenCalledWith(realtime.channel);
  });

  it("does not subscribe outside the explicit DEV flag", () => {
    expect(subscribeToSupabaseDevPublicTournamentDetail(
      { ...env, VITE_PLP_SUPABASE_PUBLIC_TOURNAMENT_DETAIL: undefined },
      "tournament-1",
      vi.fn(),
    )).toBeUndefined();
    expect(realtime.createClient).not.toHaveBeenCalled();
  });
});
