#!/usr/bin/env node
/**
 * PLP migration-preview REAL Supabase REST read probe.
 *
 * Runs only on the precise preview branch + verified Supabase DEV runtime.
 * Never uses service_role, member JWTs or write operations. Prints only
 * table names/counts/status, never row content or credentials.
 */
const MIGRATION_BRANCH = "migration/plp-supabase-r2";
const DEV_ORIGIN = "https://rlbyswuwtbhssbicgeao.supabase.co";
const EXPECTED = [
  { table: "plp_public_rooms_v1", id: "convex_id", count: 8 },
  { table: "plp_public_reviews_v1", id: "review_id", count: 72 },
  { table: "plp_public_tournament_cards_v1", id: "room_id", count: 8 },
];
const FORBIDDEN_DETAIL_KEYS = new Set([
  "sourceProfileId", "source_profile_id", "profileId", "profile_id",
  "clerkUserId", "clerk_user_id", "sourcePlayerId", "source_player_id",
  "email", "phone", "whatsappName", "whatsapp_name", "identityStatus",
  "identity_status", "createdBy", "created_by", "updatedBy", "updated_by",
  "previewToken", "preview_token", "teamRosterFingerprint", "team_roster_fingerprint",
]);

export function isMigrationPreview(env) {
  return env.VERCEL_ENV === "preview" &&
    env.VERCEL_GIT_COMMIT_REF === MIGRATION_BRANCH;
}

async function getRows(url, publishableKey, fetcher) {
  const response = await fetcher(url, {
    method: "GET",
    headers: { apikey: publishableKey, accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    throw new Error("Supabase DEV Data API request failed, HTTP " + response.status);
  }
  const rows = await response.json();
  if (!Array.isArray(rows)) {
    throw new Error("Supabase DEV Data API response was not an array");
  }
  return rows;
}

function hasForbiddenDetailKey(value) {
  if (Array.isArray(value)) return value.some(hasForbiddenDetailKey);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, nested]) =>
    FORBIDDEN_DETAIL_KEYS.has(key) || hasForbiddenDetailKey(nested),
  );
}

function validatePublicTournamentDetailRows(rows) {
  if (rows.length === 0) throw new Error("Public tournament detail projection missing");
  for (const row of rows) {
    const detail = row?.detail;
    if (
      !row || typeof row.convex_id !== "string" || typeof row.updated_at_ms !== "number" ||
      !detail || typeof detail !== "object" || Array.isArray(detail) ||
      Object.keys(row).some(key => !["convex_id", "detail", "updated_at_ms"].includes(key)) ||
      detail.tournament?._id !== row.convex_id ||
      ["draft", "archived"].includes(detail.tournament?.status) ||
      !Array.isArray(detail.stages) || !Array.isArray(detail.participants) ||
      !Array.isArray(detail.matches) || hasForbiddenDetailKey(detail)
    ) {
      throw new Error("Public tournament detail contains malformed or private fields");
    }
  }
  return rows.length;
}

export async function validateSupabasePreview(env, fetcher = fetch) {
  if (!isMigrationPreview(env)) return { mode: "SKIPPED_OTHER_BUILD" };
  if (env.VITE_PLP_RUNTIME_ENVIRONMENT !== "staging" ||
      env.VITE_PLP_BACKEND_SOURCE !== "supabase_dev_rooms" ||
      env.VITE_SUPABASE_URL !== DEV_ORIGIN) {
    throw new Error("PLP migration preview requires isolated Supabase DEV staging");
  }
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    throw new Error("PLP migration preview missing Supabase DEV public key");
  }

  const counts = {};
  for (const {table,id,count} of EXPECTED) {
    const url = DEV_ORIGIN + "/rest/v1/" + table +
      "?" + new URLSearchParams({ select: id, limit: "1000" }).toString();
    const rows = await getRows(url,key,fetcher);
    if (rows.length !== count || rows.some(row =>
      row === null || typeof row !== "object" || typeof row[id] !== "string")) {
      throw new Error("PLP DEV snapshot Data API count/schema mismatch for " + table);
    }
    counts[table] = rows.length;
  }
  const tournamentDetailRows = validatePublicTournamentDetailRows(
    await getRows(
      DEV_ORIGIN + "/rest/v1/plp_public_tournament_detail_v1?select=convex_id,detail,updated_at_ms&limit=100",
      key,
      fetcher,
    ),
  );

  // Anon must not see any member records. Treat HTTP 401/403 or empty 200
  // as successful denial; fail closed if even one private row is returned.
  const member = await fetcher(
    DEV_ORIGIN + "/rest/v1/plp_member_self_v1?select=convex_id&limit=1",
    {
      method: "GET",
      headers: { apikey: key, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    },
  );
  if (member.status === 200) {
    const rows = await member.json();
    if (!Array.isArray(rows) || rows.length !== 0) {
      throw new Error("SECURITY FAIL: anonymous member profile data exposed");
    }
  } else if (member.status !== 401 && member.status !== 403) {
    throw new Error("Unrecognized anonymous member-profile response HTTP " + member.status);
  }

  const portal = await fetcher(DEV_ORIGIN + "/rest/v1/rpc/plp_public_portal_status_v1", {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json", accept: "application/json" },
    body: "{}",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!portal.ok) {
    throw new Error("Public portal-status RPC failed, HTTP " + portal.status);
  }
  const portalValue = await portal.json();
  if (portalValue !== null && (
    typeof portalValue !== "object" || Array.isArray(portalValue) ||
    Object.keys(portalValue).some(k => !["portalStatus", "portalMessage", "portalSubtext"].includes(k)) ||
    (portalValue.portalStatus !== undefined && typeof portalValue.portalStatus !== "string") ||
    (portalValue.portalMessage !== undefined && typeof portalValue.portalMessage !== "string") ||
    (portalValue.portalSubtext !== undefined && typeof portalValue.portalSubtext !== "string")
  )) {
    throw new Error("Public portal-status RPC returned fields outside its contract");
  }

  const landingStats = await fetcher(DEV_ORIGIN + "/rest/v1/rpc/plp_public_landing_stats_v1", {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json", accept: "application/json" },
    body: "{}",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!landingStats.ok) throw new Error("Public landing-stats RPC failed, HTTP " + landingStats.status);
  const landingStatsValue = await landingStats.json();
  const landingStatsKeys = ["signedInMembersCount","uniqueCitiesCount","activeRoomCount","activeRoomLabel","seasonCount","updatedAt"];
  if (!landingStatsValue || typeof landingStatsValue !== "object" || Array.isArray(landingStatsValue) ||
    Object.keys(landingStatsValue).length !== landingStatsKeys.length ||
    Object.keys(landingStatsValue).some(key => !landingStatsKeys.includes(key)) ||
    !Number.isSafeInteger(landingStatsValue.signedInMembersCount) || landingStatsValue.signedInMembersCount < 0 ||
    !Number.isFinite(landingStatsValue.uniqueCitiesCount) || landingStatsValue.uniqueCitiesCount < 0 ||
    !Number.isSafeInteger(landingStatsValue.activeRoomCount) || landingStatsValue.activeRoomCount < 0 ||
    !(landingStatsValue.activeRoomLabel === null || typeof landingStatsValue.activeRoomLabel === "string") ||
    !Number.isSafeInteger(landingStatsValue.seasonCount) || landingStatsValue.seasonCount < 0 ||
    !Number.isFinite(landingStatsValue.updatedAt) || landingStatsValue.updatedAt < 0) {
    throw new Error("Public landing-stats RPC returned fields outside its contract");
  }

  return {
    mode: "PLP_SUPABASE_DEV_DATA_API_PASS",
    counts,
    tournamentDetailRows,
    memberPrivacy: "ANON_DENIED",
    portalStatus: portalValue === null ? "MISSING" : "PUBLIC_FIELDS_ONLY",
    landingStats: "PUBLIC_AGGREGATES_ONLY",
  };
}

if (process.argv[1] && import.meta.url === new URL("file://" + process.argv[1]).href) {
  try {
    const result = await validateSupabasePreview(process.env);
    console.log(JSON.stringify(result));
  } catch (err) {
    console.error("PLP DEV REST SMOKE BLOCKED: " +
      (err instanceof Error ? err.message : "UNEXPECTED_FAILURE"));
    process.exitCode = 1;
  }
}
