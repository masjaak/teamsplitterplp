import { beforeEach, describe, expect, it, vi } from "vitest";

const realtime = vi.hoisted(() => {
  const channel = { on: vi.fn(), subscribe: vi.fn() };
  const client = { channel: vi.fn(), removeChannel: vi.fn() };
  return { channel, client, createClient: vi.fn() };
});

vi.mock("@supabase/supabase-js", () => ({ createClient: realtime.createClient }));

import { subscribeToSupabaseDevPortalStatus } from "./plp-supabase-public-portal";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_PORTAL_STATUS: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
};

describe("Supabase DEV public portal-status Realtime", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    realtime.channel.on.mockReturnValue(realtime.channel);
    realtime.channel.subscribe.mockReturnValue(realtime.channel);
    realtime.client.channel.mockReturnValue(realtime.channel);
    realtime.client.removeChannel.mockResolvedValue("ok");
    realtime.createClient.mockReturnValue(realtime.client);
  });

  it("watches the safe stream table and removes the channel", async () => {
    const onChange = vi.fn();
    const stop = subscribeToSupabaseDevPortalStatus(env, onChange);
    await vi.waitFor(() => expect(realtime.createClient).toHaveBeenCalledOnce());
    expect(realtime.client.channel).toHaveBeenCalledWith("plp-public-portal-status");
    expect(realtime.channel.on).toHaveBeenCalledWith(
      "postgres_changes",
      { event: "*", schema: "public", table: "plp_public_portal_status_stream_v1" },
      onChange,
    );
    realtime.channel.subscribe.mock.calls[0][0]("SUBSCRIBED");
    realtime.channel.on.mock.calls[0][2]({ eventType: "UPDATE" });
    expect(onChange).toHaveBeenCalledTimes(2);
    stop?.();
    expect(realtime.client.removeChannel).toHaveBeenCalledWith(realtime.channel);
  });

  it("does not open a channel without the explicit portal opt-in", () => {
    expect(subscribeToSupabaseDevPortalStatus(
      { ...env, VITE_PLP_SUPABASE_PORTAL_STATUS: undefined }, vi.fn(),
    )).toBeUndefined();
    expect(realtime.createClient).not.toHaveBeenCalled();
  });
});
