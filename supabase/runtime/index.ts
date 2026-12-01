// plp-runtime: runs the original convex/*.ts functions on Supabase Postgres.
import postgres from "postgres";
import { ConvexError } from "convex/values";
import schema from "../../convex/schema.ts";
import { MODULES } from "./modules.ts";
import { buildRegistry, invoke, type Kind } from "./invoke.ts";
import { PostgresStore, storeStats } from "./postgres_store.ts";
import { verifyIdentity } from "./auth.ts";
import { runtimeDatabaseUrl } from "./db_url.ts";
import { runSerializable } from "./transaction.ts";
import { createStorage, registerUpload } from "./storage.ts";
import { runTick, type CronSpec } from "./scheduler.ts";
import { parseRuntimeRequest, publicErrorMessage, slowRequestLog, createPublicMapCache, isDatabaseFreeQuery } from "./http_api.ts";
import crons from "../../convex/crons.ts";
import type { Indexes, Value } from "./database.ts";

const registry = buildRegistry(MODULES);
// deno-lint-ignore no-explicit-any
const cronSpecs: CronSpec[] = Object.entries((crons as any).crons).map(
  ([name, c]: [string, any]) => ({
    name,
    path: c.name,
    args: c.args?.[0] ?? {},
    schedule: c.schedule,
  }),
);
// crons.ts registers nothing while external side effects are off; room auto-close is internal-only
// and must keep running, so mirror its crons.ts entry here.
if (!cronSpecs.some((c) => c.name === "auto-close-room-registration")) {
  cronSpecs.push({
    name: "auto-close-room-registration",
    path: "rooms:autoCloseRegistrations",
    args: {},
    schedule: { type: "interval", minutes: 1 },
  });
}
const indexes: Indexes = Object.fromEntries(
  // deno-lint-ignore no-explicit-any
  Object.entries((schema as any).tables).map(([name, table]: [string, any]) => [
    name,
    table.indexes,
  ]),
);
// 2026-11-30 PROD hit 53300 (slots exhausted): go through the transaction pooler when configured,
// release idle connections, and fail fast instead of queueing behind a saturated database.
const sql = postgres(
  runtimeDatabaseUrl(
    Deno.env.get("SUPABASE_DB_URL")!,
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("PLP_DB_POOLER_HOST"),
  ),
  { prepare: false, max: 4, idle_timeout: 20, connect_timeout: 10 },
);
const issuer = Deno.env.get("PLP_CLERK_JWT_ISSUER")!;
const production = Deno.env.get("SUPABASE_URL") === "https://suvtgnqkjbafvaqcnpes.supabase.co";
const media = {
  mediaUrl: Deno.env.get("PLP_MEDIA_URL")!,
  signingKey: Deno.env.get("PLP_MEDIA_SIGNING_KEY")!,
};

const allowedOrigin = (origin: string | null) =>
  origin === null ||
  origin === "https://pakloginpak.web.id" ||
  origin === "https://www.pakloginpak.web.id" ||
  (!production &&
    (/^https:\/\/teamsplitterplp-[a-z0-9]+-masjaaks-projects\.vercel\.app$/.test(origin) ||
      /^http:\/\/localhost:\d+$/.test(origin)));

const serializable = <T>(fn: (store: PostgresStore) => Promise<T>) =>
  runSerializable(sql, (tx) => fn(new PostgresStore(tx)));

const cachedPublicMap = createPublicMapCache<{ value: unknown; tables: string[] }>();

Deno.serve(async (request) => {
  const origin = request.headers.get("Origin");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "300",
    Vary: "Origin",
  };
  if (!allowedOrigin(origin)) return new Response(null, { status: 403 });
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  if (request.method === "OPTIONS") return new Response(null, { headers });
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers });

  let kind: Kind, path: string, args: Record<string, Value>;
  try {
    const body = await request.json();
    if (body.kind === "runScheduled") {
      // Invoked every minute by pg_cron with the scheduler secret.
      const secret = Deno.env.get("PLP_SCHEDULER_SECRET");
      if (!secret || request.headers.get("x-plp-scheduler-secret") !== secret)
        return reply({ status: "error" }, 403);
      const report = await runTick(
        registry,
        {
          store: new PostgresStore(sql),
          indexes,
          identity: null,
          transaction: serializable,
          storage: (s: PostgresStore) => createStorage(s, media),
        },
        cronSpecs,
      );
      console.log(JSON.stringify({ scheduler: report, crons: cronSpecs.map((c) => c.name) }));
      return reply({ status: "success", value: report });
    }
    if (body.kind === "registerUpload") {
      try {
        await registerUpload(new PostgresStore(sql), media, body);
        return reply({ status: "success" });
      } catch {
        return reply({ status: "error", errorMessage: "Upload rejected." }, 403);
      }
    }
    const parsed = parseRuntimeRequest(new URL(request.url).pathname, body);
    if (!parsed) throw new Error();
    ({ kind, path, args } = parsed);
  } catch {
    return reply({ status: "error", errorMessage: "Invalid request." }, 400);
  }

  const correlationId = crypto.randomUUID();
  const started = performance.now();
  // A request killed by the CPU limit leaves this line without a matching "slow"/error line.
  console.log(JSON.stringify({ start: path, kind, correlationId }));
  const store = new PostgresStore(sql);
  try {
    const identity = await verifyIdentity(request.headers.get("Authorization"), issuer).catch(
      () => {
        throw new ConvexError("Sesi login tidak valid. Silakan login ulang.");
      },
    );
    const deps = {
      store,
      indexes,
      identity,
      transaction: async <T>(fn: (txStore: PostgresStore) => Promise<T>): Promise<T> => {
        // Only expose dependencies from a successfully committed transaction attempt.
        const committed = await serializable(async (txStore) => ({ value: await fn(txStore), tables: [...txStore.tablesWritten] }));
        for (const table of committed.tables) store.tablesWritten.add(table);
        return committed.value;
      },
      storage: (store: PostgresStore) => createStorage(store, media),
    };
    const { value, tables } = await cachedPublicMap(kind, path, args, async () => {
      const value =
        kind === "query" && !isDatabaseFreeQuery(kind, path)
          ? // Consistent snapshot for multi-read queries.
            // deno-lint-ignore no-explicit-any
            await sql.begin("isolation level repeatable read read only", (tx: any) => {
              const txStore = new PostgresStore(tx);
              txStore.stats = store.stats; // one counter set per request
              txStore.tablesRead = store.tablesRead;
              return invoke(registry, { ...deps, store: txStore }, kind, path, args);
            })
          : await invoke(registry, deps, kind, path, args);
      return { value, tables: [...store.tablesRead] };
    });
    const slow = slowRequestLog(path, kind, correlationId, performance.now() - started, store.stats);
    if (slow) console.log(JSON.stringify(slow));
    const stats = production ? undefined : { ...storeStats };
    Object.assign(storeStats, { calls: 0, rows: 0, ms: 0 });
    return reply({
      status: "success",
      value: value ?? null,
      ...(kind === "query" ? { tables } : {}),
      ...(kind === "mutation" ? { writtenTables: [...store.tablesWritten] } : {}),
      ...(stats ? { stats } : {}),
    });
  } catch (error) {
    if (error instanceof ConvexError) {
      return reply({ status: "error", errorMessage: String(error.message), errorData: error.data });
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({ correlationId, path, kind, message: message.slice(0, 500) }));
    return reply(
      {
        status: "error",
        errorMessage: publicErrorMessage(message, correlationId, production),
      },
      /not found|ArgumentValidationError/.test(message) ? 400 : 500,
    );
  }
});
