import postgres from "postgres";
import { runtimeDatabaseConfiguration } from "../server/runtime_config.ts";
import type { UpdateRequest } from "../server/plp-hub-integration.ts";
import { newId } from "../supabase/runtime/database.ts";
import { handleHubProfile, nodeHandler, type ProfileStore } from "../server/plp-hub-endpoints.ts";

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

// Writes go straight to plp_runtime.documents and bump updated_at; the runtime cache keys on
// (convex_id, updated_at), so cached reads of profiles refresh on the next request.
const store: ProfileStore = {
  transaction: (fn) =>
    db().begin((tx) =>
      fn({
        // Same eligibility filter as GET /api/hub/members.
        load: async (memberId) => {
          const [row] = await tx<{ payload: Record<string, unknown> }[]>`
        SELECT payload FROM plp_runtime.documents
        WHERE collection_name = 'profiles' AND convex_id = ${memberId}
          AND payload->>'memberStatus' = 'verified_member'
          AND COALESCE(payload->>'moderationStatus', '') <> 'blocked'
          AND payload->>'membershipDeactivatedAt' IS NULL
        FOR UPDATE`;
          return row?.payload ?? null;
        },
        mlbbIdTakenByOther: async (memberId, gameId) =>
          (
            await tx`
        SELECT 1 FROM plp_runtime.documents
        WHERE collection_name = 'profiles' AND convex_id <> ${memberId}
          AND (payload @> ${tx.json({ mlbbId: gameId })} OR payload @> ${tx.json({ mobileLegendId: gameId })})
        LIMIT 1`
          ).length > 0,
        // Same rule as checkNicknameAvailable: ingameNickname is stored lowercase and is unique.
        nicknameTakenByOther: async (memberId, nickname) =>
          (
            await tx`
        SELECT 1 FROM plp_runtime.documents
        WHERE collection_name = 'profiles' AND convex_id <> ${memberId}
          AND payload @> ${tx.json({ ingameNickname: nickname.toLowerCase() })}
        LIMIT 1`
          ).length > 0,
        openUpdateRequest: async (memberId) => {
          const [row] = await tx<{ payload: UpdateRequest }[]>`
        SELECT payload FROM plp_runtime.documents
        WHERE collection_name = 'profileUpdateRequests'
          AND payload @> ${tx.json({ profileId: memberId, status: "pending" })}
        ORDER BY creation_time_ms LIMIT 1
        FOR UPDATE`;
          return row?.payload ?? null;
        },
        saveUpdateRequest: async (request) => {
          if (typeof request._id === "string") {
            await tx`UPDATE plp_runtime.documents SET payload = ${tx.json(request as postgres.JSONValue)}, updated_at = now()
        WHERE collection_name = 'profileUpdateRequests' AND convex_id = ${request._id}`;
            return;
          }
          const id = newId("profileUpdateRequests");
          const createdAt = Date.now();
          await tx`INSERT INTO plp_runtime.documents (collection_name, convex_id, creation_time_ms, payload)
        VALUES ('profileUpdateRequests', ${id}, ${createdAt}, ${tx.json({ ...request, _id: id, _creationTime: createdAt } as postgres.JSONValue)})`;
        },
        save: async (memberId, payload) => {
          await tx`UPDATE plp_runtime.documents SET payload = ${tx.json(payload as postgres.JSONValue)}, updated_at = now()
        WHERE collection_name = 'profiles' AND convex_id = ${memberId}`;
        },
      }),
    ) as never,
};

export default nodeHandler((request) =>
  handleHubProfile(request, { secret: process.env.PLP_SHARED_SECRET, store, now: Date.now }),
);
