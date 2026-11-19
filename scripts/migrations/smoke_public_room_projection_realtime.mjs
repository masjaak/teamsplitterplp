import { createClient } from "@supabase/supabase-js";

const url = process.env.PLP_TEST_SUPABASE_URL;
const key = process.env.PLP_TEST_SUPABASE_PUBLISHABLE_KEY;
const roomId = process.env.PLP_TEST_REALTIME_ROOM_ID;
if (!url || !key || !roomId) {
  throw new Error("Set PLP_TEST_SUPABASE_URL, PLP_TEST_SUPABASE_PUBLISHABLE_KEY, and PLP_TEST_REALTIME_ROOM_ID.");
}

const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const channel = client
  .channel("plp-public-room-projection-smoke")
  .on(
    "postgres_changes",
    {
      event: "INSERT",
      schema: "public",
      table: "plp_public_rooms_v1",
    },
    (payload) => {
      if (payload.new?.convex_id === roomId) finish(0, "ROOM_INSERT_RECEIVED");
    },
  );

let finished = false;
let timer;
function finish(exitCode, result) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  console.log(result);
  void client.removeChannel(channel).finally(() => process.exit(exitCode));
}

timer = setTimeout(() => finish(1, "ROOM_INSERT_TIMEOUT"), 20_000);
channel.subscribe((status, error) => {
  if (status === "SUBSCRIBED") console.log("SUBSCRIBED");
  else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
    const detail = error instanceof Error ? error.message : "";
    finish(1, `SUBSCRIPTION_${status}${detail ? `: ${detail.slice(0, 240)}` : ""}`);
  }
});
