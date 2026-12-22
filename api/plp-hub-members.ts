import { createHash, timingSafeEqual } from "node:crypto";
import postgres from "postgres";
import { hubRank } from "../server/plp-hub-rank.ts";
import { resolveMlbbIdentity } from "../src/lib/mlbb-identity.ts";
import { createRuntimeNodeAdapter } from "../server/runtime_adapter.ts";
import { emailHash } from "../server/plp-hub-integration.ts";
import { runtimeDatabaseConfiguration } from "../server/runtime_config.ts";

let sql: ReturnType<typeof postgres> | undefined;
const headers = { "Cache-Control": "no-store" };

type ClerkUser = {
  id: string;
  banned?: boolean;
  locked?: boolean;
  external_accounts?: {
    provider: string;
    id: string;
    email_address: string;
    verification?: { status?: string } | null;
  }[];
};

/** Verified Google email per Clerk user. Optional: without Clerk the feed still serves rows. */
async function verifiedEmails(clerkUserIds: string[]): Promise<Map<string, string> | null> {
  const key = process.env.CLERK_SECRET_KEY;
  const emails = new Map<string, string>();
  if (!key || clerkUserIds.length === 0) return emails;
  const query = new URLSearchParams({ limit: "500" });
  for (const id of clerkUserIds) query.append("user_id", id);
  try {
    const response = await fetch(`https://api.clerk.com/v1/users?${query}`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`Clerk ${response.status}`);
    for (const user of (await response.json()) as ClerkUser[]) {
      if (user.banned || user.locked) continue;
      const google = user.external_accounts?.filter(
        (a) => a.provider === "oauth_google" || a.provider === "google",
      );
      if (
        google?.length === 1 &&
        google[0].verification?.status === "verified" &&
        google[0].email_address?.trim()
      ) {
        emails.set(user.id, google[0].email_address);
      }
    }
  } catch {
    return null;
  }
  return emails;
}

function authorized(request: Request, secret: string) {
  const hash = (value: string) => createHash("sha256").update(value).digest();
  const header = request.headers.get("Authorization");
  return header !== null && timingSafeEqual(hash(header), hash(`Bearer ${secret}`));
}

export default createRuntimeNodeAdapter({
  databaseUrl: () => {
    const configuration = runtimeDatabaseConfiguration(process.env);
    return "url" in configuration ? configuration.url : undefined;
  },
  runtime: async (request) => {
    if (request.method !== "GET") {
      return Response.json({ error: "Method not allowed" }, { status: 405, headers });
    }
    const secret = process.env.PLP_HUB_PLAYERS_TOKEN;
    if (!secret || secret.length < 32) {
      return Response.json({ error: "Integration unavailable" }, { status: 503, headers });
    }
    if (!authorized(request, secret)) {
      return Response.json({ error: "Unauthorized" }, { status: 401, headers });
    }
    const params = new URL(request.url).searchParams;
    const cursor = params.get("cursor") ?? "";
    const limit = Number(params.get("limit") ?? "200");
    if (!Number.isInteger(limit) || limit < 1 || limit > 200 || cursor.length > 128) {
      return Response.json({ error: "Invalid pagination" }, { status: 400, headers });
    }
    const configuration = runtimeDatabaseConfiguration(process.env);
    if ("error" in configuration) {
      return Response.json({ error: "Integration unavailable" }, { status: 503, headers });
    }
    sql ??= postgres(configuration.url, {
      prepare: false,
      max: 1,
      idle_timeout: 5,
      connect_timeout: 5,
      max_lifetime: 60,
      ssl: "require",
    });
    const identity = params.get("identity") === "google";
    const shared = process.env.PLP_SHARED_SECRET;
    const configured =
      shared && shared.length >= 32 && shared !== secret && process.env.CLERK_SECRET_KEY;
    if (identity && !configured) {
      return Response.json({ error: "Identity unavailable" }, { status: 503, headers });
    }
    const rows = await sql<
      {
        member_id: string;
        nickname: string;
        clerk_user_id?: string;
        game_id?: string;
        server_id?: string;
        mobileLegendId?: string;
        mlbbServer?: string;
        rank?: string | null;
        rank_stars?: string | null;
        eligible: boolean;
      }[]
    >`
      SELECT convex_id AS member_id, COALESCE(payload->>'clerkUserId', '') AS clerk_user_id,
        payload->>'memberStatus' = 'verified_member' AS eligible,
        payload->>'mlbbId' AS game_id, payload->>'mlbbServerId' AS server_id,
        payload->>'mobileLegendId' AS "mobileLegendId", payload->>'mlbbServer' AS "mlbbServer",
        payload->>'currentRank' AS rank, payload->>'currentRankStars' AS rank_stars,
        COALESCE(NULLIF(btrim(payload->>'ingameNickname'), ''),
                 NULLIF(btrim(payload->>'displayName'), ''), 'Member PLP') AS nickname
      FROM plp_runtime.documents
      WHERE collection_name = 'profiles'
        AND convex_id > ${cursor}
        AND (payload->>'memberStatus' = 'verified_member'
          OR (${identity} AND payload->>'memberStatus' IN ('pending_review','needs_review')))
        AND COALESCE(payload->>'moderationStatus', '') <> 'blocked'
        AND payload->>'membershipDeactivatedAt' IS NULL
      ORDER BY convex_id
      LIMIT ${limit + 1}
    `;
    const page = rows.slice(0, limit);
    const emails = configured
      ? await verifiedEmails(page.map((row) => row.clerk_user_id ?? "").filter(Boolean))
      : new Map<string, string>();
    if (identity && !emails) {
      return Response.json({ error: "Identity unavailable" }, { status: 503, headers });
    }
    const data = page.map(
      ({
        member_id,
        nickname,
        eligible,
        clerk_user_id,
        game_id: mlbbId,
        server_id: mlbbServerId,
        mobileLegendId,
        mlbbServer,
        rank,
        rank_stars,
      }) => {
        const { mlbbId: game_id, mlbbServerId: server_id } = resolveMlbbIdentity({
          mlbbId,
          mlbbServerId,
          mobileLegendId,
          mlbbServer,
        });
        const email = clerk_user_id && emails?.get(clerk_user_id);
        return {
          member_id,
          nickname,
          eligible: identity ? eligible === true : true,
          ...(identity && game_id && /^\d{1,15}$/.test(game_id) ? { game_id } : {}),
          ...(identity && server_id && /^\d{1,15}$/.test(server_id) ? { server_id } : {}),
          ...(identity ? hubRank(rank, rank_stars) : {}),
          ...(email && shared ? { email_hash: emailHash(shared, email) } : {}),
        };
      },
    );
    return Response.json(
      {
        ...(identity ? { identity: "verified_google" } : {}),
        data,
        next_cursor: rows.length > limit ? data[data.length - 1].member_id : null,
      },
      { headers },
    );
  },
});
