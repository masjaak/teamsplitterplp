import postgres from "postgres";
import { getCache } from "@vercel/functions";
import { createRuntimeHttpHandler } from "../supabase/runtime/request_handler.ts";
import { ensureNeonRuntimeSchema } from "../supabase/runtime/neon_schema.ts";
import { runtimeDatabaseConfiguration } from "./runtime_config.ts";
import { useRegionalCache } from "../supabase/runtime/postgres_store.ts";

let sql: ReturnType<typeof postgres> | undefined;
let handlerPromise: Promise<(request: Request) => Promise<Response>> | undefined;

export async function getNeonRuntime() {
  const configuration = runtimeDatabaseConfiguration(process.env);
  if ("error" in configuration) throw new Error(configuration.error);
  const issuer = process.env.PLP_CLERK_JWT_ISSUER ?? process.env.CLERK_JWT_ISSUER_DOMAIN;
  if (!issuer) throw new Error("Runtime JWT issuer is not configured.");
  sql ??= postgres(configuration.url, {
    prepare: false,
    max: 1,
    idle_timeout: 5,
    connect_timeout: 5,
    max_lifetime: 60,
    ssl: "require",
  });
  // Shared by all instances in the region; outside Vercel it falls back to process memory.
  useRegionalCache(getCache({ namespace: "plp-runtime" }));
  handlerPromise ??= ensureNeonRuntimeSchema(sql)
    .then(() => createRuntimeHttpHandler({
      sql,
      issuer,
      production: process.env.VERCEL_ENV === "production",
      schedulerSecret: process.env.PLP_SCHEDULER_SECRET,
      writableAdminAuth: true,
      media: {
        mediaUrl: process.env.PLP_MEDIA_URL ?? "",
        signingKey: process.env.PLP_MEDIA_SIGNING_KEY ?? "",
      },
    }))
    .catch((error) => {
      handlerPromise = undefined;
      throw error;
    });
  return { sql, handler: await handlerPromise };
}
