import { createHash, timingSafeEqual } from "node:crypto";
import postgres from "postgres";
import { createRuntimeNodeAdapter } from "../server/runtime_adapter.ts";
import { runtimeDatabaseConfiguration } from "../server/runtime_config.ts";

let sql: ReturnType<typeof postgres> | undefined;
const headers = { "Cache-Control": "no-store" };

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
      prepare: false, max: 1, idle_timeout: 5, connect_timeout: 5,
      max_lifetime: 60, ssl: "require",
    });
    const rows = await sql<{ member_id: string; nickname: string }[]>`
      SELECT convex_id AS member_id,
        COALESCE(NULLIF(btrim(payload->>'ingameNickname'), ''),
                 NULLIF(btrim(payload->>'displayName'), ''), 'Member PLP') AS nickname
      FROM plp_runtime.documents
      WHERE collection_name = 'profiles'
        AND convex_id > ${cursor}
        AND payload->>'memberStatus' = 'verified_member'
        AND COALESCE(payload->>'moderationStatus', '') <> 'blocked'
        AND payload->>'membershipDeactivatedAt' IS NULL
      ORDER BY convex_id
      LIMIT ${limit + 1}
    `;
    const data = rows.slice(0, limit).map((row) => ({ ...row, eligible: true }));
    return Response.json({
      data,
      next_cursor: rows.length > limit ? data[data.length - 1].member_id : null,
    }, { headers });
  },
});
