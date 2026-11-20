import { createClient } from "@supabase/supabase-js";

const url = process.env.PLP_TEST_SUPABASE_URL;
const key = process.env.PLP_TEST_SUPABASE_PUBLISHABLE_KEY;
const updateAfter = Number(process.env.PLP_TEST_LANDING_STATS_UPDATE_AFTER_MS);
if (!url || !key || !Number.isFinite(updateAfter)) {
  throw new Error(
    "Set PLP_TEST_SUPABASE_URL, PLP_TEST_SUPABASE_PUBLISHABLE_KEY, and PLP_TEST_LANDING_STATS_UPDATE_AFTER_MS.",
  );
}

const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
let resolveEvent;
let eventTimer;
const changed = new Promise((resolve) => {
  resolveEvent = resolve;
});
const channel = client
  .channel("plp-public-landing-stats-stream-smoke")
  .on(
    "postgres_changes",
    { event: "UPDATE", schema: "public", table: "plp_public_landing_stats_stream_v1" },
    (payload) => {
      const row = payload.new;
      if (row?.id === "current" && Number(row.updated_at_ms) > updateAfter) {
        console.log("LANDING_STATS_EVENT", JSON.stringify({ updatedAtMs: row.updated_at_ms }));
        resolveEvent(true);
      }
    },
  );

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Landing stats Realtime subscribe timeout")),
      15_000,
    );
    channel.subscribe((status, error) => {
      if (status === "SUBSCRIBED") {
        clearTimeout(timer);
        console.log("LANDING_STATS_SUBSCRIBED");
        resolve();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        clearTimeout(timer);
        reject(
          new Error(
            `Landing stats subscription ${status}${error?.message ? `: ${error.message}` : ""}`,
          ),
        );
      }
    });
  });

  await Promise.race([
    changed,
    new Promise((_, reject) => {
      eventTimer = setTimeout(
        () => reject(new Error("Landing stats Realtime update timeout")),
        20_000,
      );
    }),
  ]);
  clearTimeout(eventTimer);
  console.log("LANDING_STATS_REALTIME_PASS");
} finally {
  clearTimeout(eventTimer);
  await client.removeChannel(channel);
  client.realtime.disconnect();
}
