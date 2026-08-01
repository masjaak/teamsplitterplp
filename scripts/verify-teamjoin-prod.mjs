#!/usr/bin/env node
// Read-only production verification for the per-room team-join toggle.
//
// Before/after the admin toggles "Izinkan Join Bareng Teman / Team" OFF
// for room tn6uxn in the live admin UI (/admin/tournaments/legacy), run:
//
//   node scripts/verify-teamjoin-prod.mjs
//
// It uses the PUBLIC `rooms:getRoomByCode` query (no admin token needed)
// so it cannot mutate anything. It reports the stored field presence and
// the effective team-join state for the affected room (tn6uxn) and a
// comparison room (turney17agus), then fetches the public member page and
// reports whether the Solo / Bareng Temen copy is present in the SSR shell.
//
// Exit codes:
//   0 = all rooms report team join OFF where expected (post-toggle state)
//   1 = verification ran but the expected OFF state is NOT yet present
//   2 = network / query error (script could not complete)

const CONVEX_URL = "https://mellow-ermine-742.convex.cloud";
const ROOM_URL = "https://pakloginpak.web.id";

const AFFECTED_ROOM = "tn6uxn"; // PLP Tourney Season 3 — owner intent: Solo Only
const COMPARISON_ROOM = "turney17agus"; // must stay unaffected

async function convexQuery(path, args) {
  const response = await fetch(`${CONVEX_URL}/api/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, args, format: "json" }),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${path}`);
  }
  const body = await response.json();
  if (body.status !== "success") {
    throw new Error(`${path}: ${body.errorMessage ?? "query failed"}`);
  }
  return body.value;
}

function describeRoom(room) {
  if (!room) return null;
  return {
    roomCode: room.roomCode,
    status: room.status,
    storedTeamJoinEnabled: Object.prototype.hasOwnProperty.call(room, "teamJoinEnabled")
      ? room.teamJoinEnabled
      : "<not stored>",
    teamJoinEnabledEffective: room.teamJoinEnabledEffective,
    updatedAtEqualsCreatedAt: room.updatedAt === room.createdAt,
  };
}

async function fetchMemberPage(roomCode) {
  const response = await fetch(`${ROOM_URL}/room/${roomCode}`, {
    headers: { "user-agent": "plp-verification-script" },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from /room/${roomCode}`);
  }
  return await response.text();
}

function reportCopy(html, roomCode) {
  const hasSolo = html.includes("Ikut Solo");
  const hasTeam = html.includes("Bareng Temen");
  const hasSoloOnly = html.includes("Room ini hanya membuka pendaftaran solo.");
  return {
    roomCode,
    memberPageShell: {
      hasIkutSoloCopy: hasSolo,
      hasBarengTemenCopy: hasTeam,
      hasSoloOnlyCopy: hasSoloOnly,
      note: hasTeam
        ? "Bareng Temen copy present in shell (team join appears ON)"
        : "Bareng Temen copy NOT in shell",
    },
  };
}

async function main() {
  const exitArg = process.argv.find((a) => a.startsWith("--expect="));
  const expectOff = exitArg === "--expect=off";

  const affected = await convexQuery("rooms:getRoomByCode", { roomCode: AFFECTED_ROOM });
  const comparison = await convexQuery("rooms:getRoomByCode", { roomCode: COMPARISON_ROOM });

  const affectedInfo = describeRoom(affected);
  const comparisonInfo = describeRoom(comparison);

  const affectedHtml = await fetchMemberPage(AFFECTED_ROOM);
  const comparisonHtml = await fetchMemberPage(COMPARISON_ROOM);

  console.log("=== Room state (server-derived, public query) ===");
  console.log(`AFFECTED  ${AFFECTED_ROOM}:`, JSON.stringify(affectedInfo, null, 2));
  console.log(`COMPARISON ${COMPARISON_ROOM}:`, JSON.stringify(comparisonInfo, null, 2));
  console.log("");
  console.log("=== Member page SSR shell ===");
  console.log(JSON.stringify(reportCopy(affectedHtml, AFFECTED_ROOM), null, 2));
  console.log(JSON.stringify(reportCopy(comparisonHtml, COMPARISON_ROOM), null, 2));

  const affectedOff = affectedInfo && affectedInfo.teamJoinEnabledEffective === false;

  if (expectOff) {
    if (affectedOff) {
      console.log("\nPASS: tn6uxn teamJoinEnabledEffective = false (Solo Only).");
      return 0;
    }
    console.log(
      "\nFAIL: tn6uxn teamJoinEnabledEffective is still true. The admin toggle has not persisted yet.",
    );
    return 1;
  }

  console.log(
    "\nBaseline captured (pre-toggle). Run again with --expect=off after toggling OFF in the admin UI.",
  );
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error("Verification failed:", error instanceof Error ? error.message : error);
    process.exit(2);
  });
