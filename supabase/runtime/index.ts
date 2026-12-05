// Supabase Edge Function adapter for the shared Convex-compatible runtime.
import postgres from "postgres";
import { runtimeDatabaseUrl } from "./db_url.ts";
import { createRuntimeHttpHandler } from "./request_handler.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const sql = postgres(
  runtimeDatabaseUrl(Deno.env.get("SUPABASE_DB_URL")!, url, Deno.env.get("PLP_DB_POOLER_HOST")),
  { prepare: false, max: 4, idle_timeout: 20, connect_timeout: 10 },
);

Deno.serve(createRuntimeHttpHandler({
  sql,
  issuer: Deno.env.get("PLP_CLERK_JWT_ISSUER")!,
  production: url === "https://suvtgnqkjbafvaqcnpes.supabase.co",
  schedulerSecret: Deno.env.get("PLP_SCHEDULER_SECRET"),
  media: {
    mediaUrl: Deno.env.get("PLP_MEDIA_URL")!,
    signingKey: Deno.env.get("PLP_MEDIA_SIGNING_KEY")!,
  },
}));
