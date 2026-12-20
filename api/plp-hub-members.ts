import { createHash, timingSafeEqual } from "node:crypto";
import postgres from "postgres";
import { createRuntimeNodeAdapter } from "../server/runtime_adapter.ts";
import { emailHash } from "../server/plp-hub-integration.ts";
import { runtimeDatabaseConfiguration } from "../server/runtime_config.ts";

let sql: ReturnType<typeof postgres> | undefined;
const headers = { "Cache-Control": "no-store" };

type ClerkUser = {
  id: string;
  primary_email_address_id?: string | null;
  email_addresses?: {
    id: string;
    email_address: string;
    verification?: { status?: string } | null;
  }[];
};

/** Verified primary email per Clerk user. Optional: without Clerk the feed still serves rows. */
async function verifiedEmails(clerkUserIds: string[]): Promise<Map<string, string>> {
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
      const primary = user.email_addresses?.find((e) => e.id === user.primary_email_address_id);
      if (primary?.verification?.status === "verified") emails.set(user.id, primary.email_address);
    }
  } catch (error) {
    console.error(
      "hub feed: email lookup skipped",
      error instanceof Error ? error.message : "unknown",
    );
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
    const rows = await sql<{ member_id: string; nickname: string; clerk_user_id?: string }[]>`
      SELECT convex_id AS member_id, COALESCE(payload->>'clerkUserId', '') AS clerk_user_id,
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
    const page = rows.slice(0, limit);
    const shared = process.env.PLP_SHARED_SECRET;
    const emails =
      shared && shared.length >= 32
        ? await verifiedEmails(page.map((row) => row.clerk_user_id ?? "").filter(Boolean))
        : new Map<string, string>();
    const data = page.map(({ clerk_user_id, ...row }) => {
      const email = clerk_user_id ? emails.get(clerk_user_id) : undefined;
      return {
        ...row,
        eligible: true,
        ...(email && shared ? { email_hash: emailHash(shared, email) } : {}),
      };
    });
    return Response.json(
      {
        data,
        next_cursor: rows.length > limit ? data[data.length - 1].member_id : null,
      },
      { headers },
    );
  },
});
