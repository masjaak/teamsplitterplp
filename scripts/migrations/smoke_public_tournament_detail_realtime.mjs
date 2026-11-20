import { createClient } from "@supabase/supabase-js";

const url = process.env.PLP_TEST_SUPABASE_URL;
const key = process.env.PLP_TEST_SUPABASE_PUBLISHABLE_KEY;
const tournamentId = process.env.PLP_TEST_TOURNAMENT_ID;
const updateAfter = Number(process.env.PLP_TEST_DETAIL_UPDATE_AFTER_MS);
if (!url || !key || !tournamentId || !Number.isFinite(updateAfter)) {
  throw new Error("Set the DEV URL, publishable key, tournament ID, and prior detail update time.");
}

const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
let resolveEvent;
let eventTimer;
const changed = new Promise((resolve) => { resolveEvent = resolve; });
const channel = client
  .channel("plp-public-tournament-detail-smoke")
  .on(
    "postgres_changes",
    {
      event: "UPDATE",
      schema: "public",
      table: "plp_public_tournament_detail_v1",
      filter: `convex_id=eq.${tournamentId}`,
    },
    (payload) => {
      console.log("TOURNAMENT_DETAIL_EVENT", JSON.stringify({
        id: payload.new?.convex_id,
        updatedAtMs: payload.new?.updated_at_ms,
      }));
      if (
        payload.new?.convex_id === tournamentId &&
        Number(payload.new?.updated_at_ms) > updateAfter
      ) resolveEvent();
    },
  );

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Tournament detail Realtime subscribe timeout")), 15_000);
    channel.subscribe((status, error) => {
      if (status === "SUBSCRIBED") {
        clearTimeout(timer);
        console.log("TOURNAMENT_DETAIL_SUBSCRIBED");
        resolve();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        clearTimeout(timer);
        reject(new Error(`Tournament detail subscription ${status}${error?.message ? `: ${error.message}` : ""}`));
      }
    });
  });
  await Promise.race([
    changed,
    new Promise((_, reject) => {
      eventTimer = setTimeout(() => reject(new Error("Tournament detail Realtime update timeout")), 20_000);
    }),
  ]);
  clearTimeout(eventTimer);
  console.log("TOURNAMENT_DETAIL_REALTIME_PASS");
} finally {
  clearTimeout(eventTimer);
  await client.removeChannel(channel);
  client.realtime.disconnect();
}
