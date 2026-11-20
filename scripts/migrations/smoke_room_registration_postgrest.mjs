import { createClient } from "@supabase/supabase-js";

const url = process.env.PLP_TEST_SUPABASE_URL;
const key = process.env.PLP_TEST_SUPABASE_PUBLISHABLE_KEY;
const roomId = process.env.PLP_TEST_ROOM_ID;
const roomCode = process.env.PLP_TEST_ROOM_CODE;
if (!url || !key || !roomId || !roomCode) {
  throw new Error("Set PLP_TEST_SUPABASE_URL, PLP_TEST_SUPABASE_PUBLISHABLE_KEY, PLP_TEST_ROOM_ID, and PLP_TEST_ROOM_CODE.");
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
let playerId;
const observed = [];
let resolveEvent;
let eventTimer;
const event = new Promise((resolve) => { resolveEvent = resolve; });
const channel = supabase
  .channel("plp-room-registration-postgrest-smoke")
  .on(
    "postgres_changes",
    { event: "UPDATE", schema: "public", table: "plp_public_rooms_v1" },
    (payload) => {
      observed.push(payload.new);
      if (payload.new?.convex_id === roomId && payload.new?.valid_player_count === 1) {
        resolveEvent(payload.new);
      }
    },
  );

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Realtime subscribe timeout")), 15_000);
    channel.subscribe((status, error) => {
      if (status === "SUBSCRIBED") {
        clearTimeout(timer);
        resolve();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        clearTimeout(timer);
        reject(new Error(`Realtime subscription ${status}${error?.message ? `: ${error.message}` : ""}`));
      }
    });
  });

  const { data, error } = await supabase.rpc("plp_submit_player_to_room_v1", {
    p_room_code: roomCode,
    p_name: "smoke.private@example.com",
    p_nickname: "smoke-room-registration",
    p_main_role: "Midlaner",
    p_secondary_role: "",
    p_rank: "Epic",
    p_rank_stars: null,
    p_status: "Ready",
    p_mood: "Santai aja",
  });
  if (error) throw new Error(`RPC failed: ${error.message}`);
  if (!data?.id || data.roomCode !== roomCode) throw new Error("RPC returned an invalid player result");
  playerId = data.id;

  const { data: player, error: playerError } = await supabase
    .from("plp_public_room_players_v1")
    .select("convex_id,room_id,room_code,name,nickname,is_valid")
    .eq("convex_id", playerId)
    .single();
  if (playerError) throw new Error(`Public roster read failed: ${playerError.message}`);
  if (player.name !== "smoke-room-registration" || player.nickname !== player.name || player.is_valid !== true) {
    throw new Error("Public roster row did not match the sanitized registration contract");
  }

  const { data: room, error: roomError } = await supabase
    .from("plp_public_rooms_v1")
    .select("valid_player_count")
    .eq("convex_id", roomId)
    .single();
  if (roomError || room.valid_player_count !== 1) {
    throw new Error(`Public room count did not refresh${roomError ? `: ${roomError.message}` : ""}`);
  }

  let eventRow = observed.find((row) => row?.convex_id === roomId && row?.valid_player_count === 1);
  if (!eventRow) {
    eventRow = await Promise.race([
      event,
      new Promise((_, reject) => {
        eventTimer = setTimeout(() => reject(new Error("Room projection Realtime update timeout")), 15_000);
      }),
    ]);
  }
  clearTimeout(eventTimer);
  if (eventRow?.convex_id !== roomId || eventRow?.valid_player_count !== 1) {
    throw new Error("Realtime room projection event mismatch");
  }
  console.log("RPC_INSERT_PASS PUBLIC_ROSTER_READ_PASS ROOM_COUNT_PASS REALTIME_INSERT_PASS");
} finally {
  clearTimeout(eventTimer);
  await supabase.removeChannel(channel);
  supabase.realtime.disconnect();
}
