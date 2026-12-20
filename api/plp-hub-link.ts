import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { runtimeDatabaseConfiguration } from "../server/runtime_config.ts";
import { verifyIdentity } from "../supabase/runtime/auth.ts";
import { handleHubLink, nodeHandler } from "../server/plp-hub-endpoints.ts";

let sql: ReturnType<typeof postgres> | undefined;

function db() {
  const configuration = runtimeDatabaseConfiguration(process.env);
  if ("error" in configuration) throw new Error("Runtime database is not configured.");
  sql ??= postgres(configuration.url, {
    prepare: false,
    max: 1,
    idle_timeout: 5,
    connect_timeout: 5,
    max_lifetime: 60,
    ssl: "require",
  });
  return sql;
}

export default nodeHandler((request) =>
  handleHubLink(request, {
    secret: process.env.PLP_SHARED_SECRET,
    now: Date.now,
    nonce: randomUUID,
    verify: async (authorization) => {
      const issuer = process.env.PLP_CLERK_JWT_ISSUER ?? process.env.CLERK_JWT_ISSUER_DOMAIN;
      if (!issuer) return null;
      return (await verifyIdentity(authorization, issuer))?.subject ?? null;
    },
    // Same eligibility filter as GET /api/hub/members. Two profiles on one login is ambiguous: no link.
    findEligibleProfileId: async (clerkUserId) => {
      const rows = await db()<{ id: string }[]>`
        SELECT convex_id AS id FROM plp_runtime.documents
        WHERE collection_name = 'profiles' AND payload @> ${db().json({ clerkUserId })}
          AND payload->>'memberStatus' = 'verified_member'
          AND COALESCE(payload->>'moderationStatus', '') <> 'blocked'
          AND payload->>'membershipDeactivatedAt' IS NULL
        LIMIT 2`;
      return rows.length === 1 ? rows[0].id : null;
    },
  }),
);
