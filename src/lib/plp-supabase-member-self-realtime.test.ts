import { beforeEach, describe, expect, it, vi } from "vitest";

const realtime = vi.hoisted(() => {
  const channel = { on: vi.fn(), subscribe: vi.fn() };
  const client = { channel: vi.fn(), removeChannel: vi.fn() };
  return { channel, client, createClient: vi.fn() };
});

vi.mock("@supabase/supabase-js", () => ({ createClient: realtime.createClient }));

import { subscribeToSupabaseDevMemberSelf } from "./plp-supabase-member-self";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_SUPABASE_MEMBER_SELF: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
};

describe("Supabase DEV member-self Realtime", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    realtime.channel.on.mockReturnValue(realtime.channel);
    realtime.channel.subscribe.mockReturnValue(realtime.channel);
    realtime.client.channel.mockReturnValue(realtime.channel);
    realtime.client.removeChannel.mockResolvedValue("ok");
    realtime.createClient.mockReturnValue(realtime.client);
  });

  it("subscribes with the Clerk token, filters to the owner, and removes its channel", async () => {
    const getToken = vi.fn(async () => "clerk-session-jwt");
    const onChange = vi.fn();
    const stop = subscribeToSupabaseDevMemberSelf(env, "user_test", getToken, onChange);
    await vi.waitFor(() => expect(realtime.createClient).toHaveBeenCalledOnce());

    expect(realtime.createClient).toHaveBeenCalledWith(
      "https://rlbyswuwtbhssbicgeao.supabase.co",
      env.VITE_SUPABASE_PUBLISHABLE_KEY,
      expect.objectContaining({
        accessToken: getToken,
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      }),
    );
    await expect(realtime.createClient.mock.calls[0][2].accessToken()).resolves.toBe(
      "clerk-session-jwt",
    );
    expect(realtime.client.channel).toHaveBeenCalledWith("plp-member-self-user_test");
    expect(realtime.channel.on).toHaveBeenCalledWith(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "plp_member_self_v1",
        filter: "clerk_user_id=eq.user_test",
      },
      onChange,
    );
    realtime.channel.subscribe.mock.calls[0][0]("SUBSCRIBED");
    realtime.channel.on.mock.calls[0][2]({ eventType: "UPDATE" });
    expect(onChange).toHaveBeenCalledTimes(2);
    realtime.channel.subscribe.mock.calls[0][0]("CHANNEL_ERROR");
    expect(onChange).toHaveBeenCalledTimes(3);
    stop?.();
    expect(realtime.client.removeChannel).toHaveBeenCalledWith(realtime.channel);
  });

  it("does not open a channel without the explicit staging flag", () => {
    expect(
      subscribeToSupabaseDevMemberSelf(
        { ...env, VITE_PLP_SUPABASE_MEMBER_SELF: undefined },
        "user_test",
        vi.fn(async () => "jwt"),
        vi.fn(),
      ),
    ).toBeUndefined();
    expect(realtime.createClient).not.toHaveBeenCalled();
  });
});
