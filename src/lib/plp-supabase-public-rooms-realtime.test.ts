import { beforeEach, describe, expect, it, vi } from "vitest";

const realtime = vi.hoisted(() => {
  const channel = { on: vi.fn(), subscribe: vi.fn() };
  const client = { channel: vi.fn(), removeChannel: vi.fn() };
  return { channel, client, createClient: vi.fn() };
});

vi.mock("@supabase/supabase-js", () => ({ createClient: realtime.createClient }));

import { subscribeToSupabaseDevRooms } from "./plp-supabase-public-rooms";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
};

describe("Supabase DEV public-room Realtime subscription", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    realtime.channel.on.mockReturnValue(realtime.channel);
    realtime.channel.subscribe.mockReturnValue(realtime.channel);
    realtime.client.channel.mockReturnValue(realtime.channel);
    realtime.client.removeChannel.mockResolvedValue("ok");
    realtime.createClient.mockReturnValue(realtime.client);
  });

  it("does not create a Supabase client for production or unscoped builds", () => {
    expect(
      subscribeToSupabaseDevRooms({ ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" }, vi.fn()),
    ).toBeUndefined();
    expect(
      subscribeToSupabaseDevRooms({ ...env, VITE_PLP_BACKEND_SOURCE: "convex" }, vi.fn()),
    ).toBeUndefined();
    expect(realtime.createClient).not.toHaveBeenCalled();
  });

  it("watches only public room row changes and invalidates after changes or reconnect", () => {
    const onChange = vi.fn();
    const stop = subscribeToSupabaseDevRooms(env, onChange);

    expect(realtime.createClient).toHaveBeenCalledWith(
      env.VITE_SUPABASE_URL,
      env.VITE_SUPABASE_PUBLISHABLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
    );
    expect(realtime.client.channel).toHaveBeenCalledWith("plp-public-room-list");
    expect(realtime.channel.on).toHaveBeenCalledWith(
      "postgres_changes",
      { event: "*", schema: "public", table: "plp_public_rooms_v1" },
      expect.any(Function),
    );
    expect(realtime.channel.subscribe).toHaveBeenCalledWith(expect.any(Function));

    const onRowChange = realtime.channel.on.mock.calls[0][2];
    onRowChange({ eventType: "UPDATE" });
    expect(onChange).toHaveBeenCalledTimes(1);

    const onStatus = realtime.channel.subscribe.mock.calls[0][0];
    onStatus("CHANNEL_ERROR");
    expect(onChange).toHaveBeenCalledTimes(1);
    onStatus("SUBSCRIBED");
    expect(onChange).toHaveBeenCalledTimes(2);

    stop?.();
    expect(realtime.client.removeChannel).toHaveBeenCalledWith(realtime.channel);
  });

  it("rejects a non-DEV endpoint before opening a socket", () => {
    expect(() =>
      subscribeToSupabaseDevRooms(
        { ...env, VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co" },
        vi.fn(),
      ),
    ).toThrow(/wrong project/);
    expect(realtime.createClient).not.toHaveBeenCalled();
  });
});
