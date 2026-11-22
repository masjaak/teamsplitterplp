import { afterEach, describe, expect, it, vi } from "vitest";

const realtime = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: realtime.createClient }));

import {
  subscribeToSupabaseDevPublicReviews,
  isSupabaseDevPublicReviewsReadEnabled,
} from "./plp-supabase-public-reviews";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_review_test",
};

describe("Supabase DEV public review realtime invalidation", () => {
  afterEach(() => realtime.createClient.mockReset());

  it("subscribes to the safe review signal and invalidates on changes or reconnect", async () => {
    const channel = { on: vi.fn(), subscribe: vi.fn() };
    channel.on.mockReturnValue(channel);
    channel.subscribe.mockReturnValue(channel);
    const removeChannel = vi.fn(async () => "ok");
    realtime.createClient.mockReturnValue({ channel: vi.fn(() => channel), removeChannel });
    const onChange = vi.fn();
    const dispose = subscribeToSupabaseDevPublicReviews(env, onChange);
    await vi.waitFor(() => expect(realtime.createClient).toHaveBeenCalledOnce());
    const onStatus = channel.subscribe.mock.calls[0][0];
    const onRowChange = channel.on.mock.calls[0][2];
    onStatus("SUBSCRIBED");
    onRowChange({ eventType: "UPDATE" });
    onStatus("CHANNEL_ERROR");
    expect(onChange).toHaveBeenCalledTimes(3);
    dispose?.();
    expect(removeChannel).toHaveBeenCalledWith(channel);
  });

  it("does not create a channel outside the explicit staging backend", () => {
    const dispose = subscribeToSupabaseDevPublicReviews(
      { ...env, VITE_PLP_BACKEND_SOURCE: "convex" },
      vi.fn(),
    );
    expect(dispose).toBeUndefined();
    expect(realtime.createClient).not.toHaveBeenCalled();
    expect(isSupabaseDevPublicReviewsReadEnabled(env)).toBe(true);
  });
});
