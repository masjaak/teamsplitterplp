import { ConvexError } from "convex/values";
import schema from "../../convex/schema.ts";
import crons from "../../convex/crons.ts";
import { MODULES } from "./modules.ts";
import { buildRegistry, invoke, type Kind } from "./invoke.ts";
import { PostgresStore, storeStats } from "./postgres_store.ts";
import { verifyIdentity } from "./auth.ts";
import { runSerializable } from "./transaction.ts";
import { createStorage, registerUpload } from "./storage.ts";
import { runTick, type CronSpec } from "./scheduler.ts";
import { parseRuntimeRequest, publicErrorMessage, slowRequestLog, createPublicMapCache, createVersionedQueryCache, isDatabaseFreeQuery } from "./http_api.ts";
import type { Indexes, Value } from "./database.ts";

const registry = buildRegistry(MODULES);
const indexes: Indexes = Object.fromEntries(
  Object.entries((schema as unknown as { tables: Record<string, { indexes: Indexes[string] }> }).tables)
    .map(([name, table]) => [name, table.indexes]),
);
const cronSpecs: CronSpec[] = Object.entries((crons as unknown as { crons: Record<string, { name: string; args?: unknown[]; schedule: CronSpec["schedule"] }> }).crons)
  .map(([name, cron]) => ({ name, path: cron.name, args: (cron.args?.[0] ?? {}) as Record<string, Value>, schedule: cron.schedule }));
if (!cronSpecs.some((cron) => cron.name === "auto-close-room-registration")) {
  cronSpecs.push({ name: "auto-close-room-registration", path: "rooms:autoCloseRegistrations", args: {}, schedule: { type: "interval", minutes: 1 } });
}

export type RuntimeHandlerConfig = {
  sql: any;
  issuer: string;
  production: boolean;
  schedulerSecret?: string;
  writableAdminAuth?: boolean;
  media: { mediaUrl: string; signingKey: string };
};

export function createRuntimeHttpHandler(config: RuntimeHandlerConfig) {
  const { sql, issuer, production, media } = config;
  const serializable = <T>(fn: (store: PostgresStore) => Promise<T>) =>
    runSerializable(sql, (tx: any) => fn(new PostgresStore(tx, config.writableAdminAuth)));
  const cachedPublicMap = createPublicMapCache<{ value: unknown; tables: string[] }>();
  // Hermes polls these; their source rows change far less often than they are read.
  const queryCache = createVersionedQueryCache(
    new Set(["hermesTournamentOps:_getState", "hermesOnboarding:_exportMemberCache"]), async (tables) => {
    const [row] = await sql`select count(*)::text || ':' ||
        coalesce(sum(hashtext(convex_id || ':' || updated_at::text)::bigint), 0)::text as version
      from plp_runtime.documents where collection_name = any(${tables})`;
    return String(row.version);
  });
  const allowedOrigin = (origin: string | null) =>
    origin === null || origin === "https://pakloginpak.web.id" || origin === "https://www.pakloginpak.web.id" ||
    (!production && (/^https:\/\/teamsplitterplp-[a-z0-9]+-masjaaks-projects\.vercel\.app$/.test(origin) || /^http:\/\/localhost:\d+$/.test(origin)));

  return async (request: Request): Promise<Response> => {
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
    const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });

    let kind: Kind, path: string, args: Record<string, Value>;
    try {
      const body = await request.json();
      if (body.kind === "runScheduled") {
        if (!config.schedulerSecret || request.headers.get("x-plp-scheduler-secret") !== config.schedulerSecret)
          return reply({ status: "error" }, 403);
        const report = await runTick(registry, {
          store: new PostgresStore(sql, config.writableAdminAuth), indexes, identity: null,
          transaction: serializable, storage: (store: PostgresStore) => createStorage(store, media),
        }, cronSpecs);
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
      if (!parsed) throw new Error("invalid request");
      ({ kind, path, args } = parsed);
    } catch {
      return reply({ status: "error", errorMessage: "Invalid request." }, 400);
    }

    const correlationId = crypto.randomUUID();
    const started = performance.now();
    const store = new PostgresStore(sql, config.writableAdminAuth);
    const metricReply = (body: unknown, status: number) => {
      const serialized = JSON.stringify(body);
      const responseBytes = new TextEncoder().encode(serialized).byteLength;
      console.log(JSON.stringify({
        operation: path,
        kind,
        correlationId,
        durationMs: Math.round(performance.now() - started),
        sqlQueryCount: store.stats.calls,
        sqlRows: store.stats.rows,
        databasePayloadBytes: store.stats.bytes,
        responseBytes,
      }));
      return new Response(serialized, { status, headers });
    };
    try {
      const identity = await verifyIdentity(request.headers.get("Authorization"), issuer).catch(() => {
        throw new ConvexError("Sesi login tidak valid. Silakan login ulang.");
      });
      const deps = {
        store, indexes, identity,
        transaction: async <T>(fn: (txStore: PostgresStore) => Promise<T>) => {
          const committed = await serializable(async (txStore) => ({ value: await fn(txStore), tables: [...txStore.tablesWritten] }));
          for (const table of committed.tables) store.tablesWritten.add(table);
          return committed.value;
        },
        storage: (source: PostgresStore) => createStorage(source, media),
        queryCache,
      };
      const result = await cachedPublicMap(kind, path, args, async () => {
        const value = kind === "query" && !isDatabaseFreeQuery(kind, path)
          ? await sql.begin("isolation level repeatable read read only", (tx: any) => {
              const txStore = new PostgresStore(tx, config.writableAdminAuth);
              txStore.stats = store.stats;
              txStore.tablesRead = store.tablesRead;
              return invoke(registry, { ...deps, store: txStore }, kind, path, args);
            })
          : await invoke(registry, deps, kind, path, args);
        return { value, tables: [...store.tablesRead] };
      });
      const stats = production ? undefined : { ...storeStats };
      Object.assign(storeStats, { calls: 0, rows: 0, ms: 0, bytes: 0 });
      return metricReply({
        status: "success", value: result.value ?? null,
        ...(kind === "query" ? { tables: result.tables } : {}),
        ...(kind === "mutation" ? { writtenTables: [...store.tablesWritten] } : {}),
        ...(stats ? { stats } : {}),
      }, 200);
    } catch (error) {
      if (error instanceof ConvexError)
        return metricReply({ status: "error", errorMessage: String(error.message), errorData: error.data }, 200);
      const message = error instanceof Error ? error.message : String(error);
      console.error(JSON.stringify({ correlationId, path, kind, message: message.slice(0, 500) }));
      return metricReply({ status: "error", errorMessage: publicErrorMessage(message, correlationId, production) },
        /not found|ArgumentValidationError/.test(message) ? 400 : 500);
    }
  };
}
