import type { Doc, FilterPredicate, Store, Value } from "./database.ts";

// deno-lint-ignore no-explicit-any
type Sql = any;

function nested(path: string, value: Value): Record<string, Value> {
  return path.split(".").reduceRight<Value>((acc, key) => ({ [key]: acc }), value) as Record<
    string,
    Value
  >;
}

// Collections owned by Supabase relational tables (plp-admin): settings are stored as exact
// Convex documents in payload; admin auth is read-only here (login/RBAC stay in plp-admin).
const PAYLOAD_TABLES: Record<string, string> = {
  mabarSettings: "mabar_settings",
  merchSettings: "merch_settings",
  communitySettings: "community_settings",
  communityInviteSettings: "community_invite_settings",
  teamCatalogSettings: "team_catalog_settings",
};
const ADMIN_AUTH = new Set(["adminSessions", "adminAccess", "admins"]);

/** plp_runtime.documents. Index-prefix equalities use the GIN containment index; exact matching stays in database.ts. */
export const storeStats = { calls: 0, rows: 0, ms: 0, bytes: 0 };

const cacheKeyJson = (v: unknown) =>
  JSON.stringify(v, (_k, val) => (val === undefined ? "__plp_undef__" : val));

function estimatePayloadBytes(result: unknown): number {
  if (result === null || result === undefined) return 0;
  if (typeof result === "number") return 8;
  try {
    return JSON.stringify(result).length;
  } catch {
    return 0;
  }
}

// Point reads and index lookups go to SQL; a table is loaded whole (once per store instance = one
// request or transaction attempt) only for explicit unfiltered scans.
// Loading whole tables on every request exhausted PROD CPU and connections on 2026-11-30.
// Large append-only collections are always queried in SQL.
const LARGE_TABLES = new Set([
  "hermesEventLog",
  "analyticsEvents",
  "notificationCampaignRecipients",
  "profileVerificationAuditLogs",
]);

/** One-row fingerprint of the listed collections: changes on any insert, update or delete. */
export async function documentsVersion(sql: Sql, tables: string[]): Promise<string> {
  const [row] = await sql`select count(*)::text || ':' ||
      coalesce(sum(hashtext(convex_id || ':' || updated_at::text)::bigint), 0)::text as version
    from plp_runtime.documents where collection_name = any(${tables})`;
  return String(row.version);
}

/** Cross-instance cache (Vercel Runtime Cache in production). Entries are only trusted after a
 * version check against Neon, so the cache can be stale or empty without affecting correctness. */
export type RegionalCache = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, options?: { ttl?: number }): Promise<void>;
};
let regionalCache: RegionalCache | undefined;
export function useRegionalCache(cache: RegionalCache | undefined) {
  regionalCache = cache;
}
export async function regionalGet(key: string): Promise<unknown> {
  try {
    return (await regionalCache?.get(key)) ?? undefined;
  } catch {
    return undefined; // a cache outage is a miss, never a failed request
  }
}
export async function regionalSet(key: string, value: unknown): Promise<void> {
  try {
    await regionalCache?.set(key, value, { ttl: 86_400 });
  } catch {
    // Oversized (> 2 MB) or unavailable: the next cold instance loads from Neon.
  }
}

// Whole-collection loads shared by requests on this instance while the collection is unchanged.
// shortcut: unbounded per-instance memory (all non-large collections ≈ a few MB); add LRU if that grows.
const sharedTables = new Map<string, { version: string; docs: Map<string, Doc> }>();

export class PostgresStore implements Store {
  private sql: Sql;
  constructor(sql: Sql, private writableAdminAuth = false) {
    this.sql = sql;
  }
  /** Version of these collections, read on this store's own connection or transaction. */
  documentsVersion(tables: string[]): Promise<string> {
    return documentsVersion(this.sql, tables);
  }

  private loaded = new Map<string, Map<string, Doc>>();
  private loading = new Map<string, Promise<Map<string, Doc>>>();
  private queryCache = new Map<string, Promise<unknown>>();

  private invalidateTable(table: string) {
    const prefix = `${table}:`;
    for (const key of this.queryCache.keys()) {
      if (key.startsWith(prefix)) this.queryCache.delete(key);
    }
  }

  private cachedQuery<T>(table: string, key: string, load: () => Promise<T>): Promise<T> {
    const cacheKey = `${table}:${key}`;
    const existing = this.queryCache.get(cacheKey);
    if (existing) return (existing as Promise<T>).then((v) => structuredClone(v));
    const pending = load().catch((err) => {
      this.queryCache.delete(cacheKey);
      throw err;
    });
    this.queryCache.set(cacheKey, pending);
    return pending.then((v) => structuredClone(v));
  }

  private cacheable(table: string | null): table is string {
    return !!table && !LARGE_TABLES.has(table) && !PAYLOAD_TABLES[table] && !ADMIN_AUTH.has(table);
  }

  /** Per-request counters for the slow-request log (storeStats is shared across requests). */
  stats = { calls: 0, rows: 0, ms: 0, loadedRows: 0, bytes: 0 };
  /** Tables read, so clients refetch a query only when one of them changes ("*" = unknown). */
  tablesRead = new Set<string>();
  tablesWritten = new Set<string>();

  private useLoadedTable(table: string): boolean {
    return this.loading.has(table);
  }

  private table(table: string): Promise<Map<string, Doc>> {
    // One load per table even when handlers read it concurrently (Promise.all).
    let pending = this.loading.get(table);
    if (!pending) {
      pending = this.loadTable(table).then((docs) => {
        this.loaded.set(table, docs);
        return docs;
      });
      this.loading.set(table, pending!);
    }
    return pending!;
  }

  // The version is read before the rows, so a write racing the load forces a reload next time.
  // Inside a transaction both reads share its snapshot, so a hit equals what SQL would return.
  private async loadTable(table: string): Promise<Map<string, Doc>> {
    const version = await this.timed(documentsVersion(this.sql, [table]));
    const shared = sharedTables.get(table);
    if (shared?.version === version) return structuredClone(shared.docs);
    const regional = (await regionalGet(`table:${table}`)) as { version?: string; docs?: Doc[] } | undefined;
    if (regional?.version === version && Array.isArray(regional.docs)) {
      const docs = new Map(regional.docs.map((doc) => [doc._id, doc]));
      sharedTables.set(table, { version, docs: structuredClone(docs) });
      return docs;
    }
    const rows: Array<{ payload: Doc }> = await this.timed(
      this.sql`select payload from plp_runtime.documents where collection_name = ${table}`,
    );
    this.stats.loadedRows += rows.length;
    const docs = new Map(rows.map((row) => [row.payload._id, row.payload]));
    // Never publish rows this store wrote itself: its transaction may still roll back.
    if (!this.tablesWritten.has(table)) {
      sharedTables.set(table, { version, docs: structuredClone(docs) });
      await regionalSet(`table:${table}`, { version, docs: [...docs.values()] });
    }
    return docs;
  }

  private async timed<T>(work: Promise<T>): Promise<T> {
    const start = performance.now();
    const result = await work;
    const ms = performance.now() - start;
    const rows = Array.isArray(result) ? result.length : result ? 1 : 0;
    const bytes = estimatePayloadBytes(result);
    storeStats.calls++;
    storeStats.ms += ms;
    storeStats.rows += rows;
    storeStats.bytes += bytes;
    this.stats.calls++;
    this.stats.ms += ms;
    this.stats.rows += rows;
    this.stats.bytes += bytes;
    return result;
  }

  private async adminAuth(
    table: string,
    where: "id" | "token" | "adminId" | "username",
    value: string,
  ): Promise<Doc[]> {
    if (table === "adminSessions") {
      const rows =
        where === "token"
          ? await this
              .sql`select s.*, a.label from plp_app.admin_sessions s join plp_app.admins a on a.id = s.admin_id
            where s.token_hash = encode(sha256(convert_to(${value}, 'UTF8')), 'hex')`
          : await this
              .sql`select s.*, a.label from plp_app.admin_sessions s join plp_app.admins a on a.id = s.admin_id where s.id = ${value}`;
      return rows.map(
        (r: Record<string, unknown>) =>
          ({
            _id: r.id,
            _creationTime: Number(r.created_at_ms),
            token: where === "token" ? value : undefined,
            expiresAt: Number(r.expires_at_ms),
            adminId: r.admin_id,
            label: r.label,
          }) as Doc,
      );
    }
    if (table === "adminAccess") {
      const rows =
        where === "adminId"
          ? await this.sql`select * from plp_app.admin_access where admin_id = ${value}`
          : await this.sql`select * from plp_app.admin_access where id = ${value}`;
      return rows.map(
        (r: Record<string, unknown>) =>
          ({
            _id: r.id,
            _creationTime: Number(r.created_at_ms),
            adminId: r.admin_id,
            role: r.role,
            status: r.status,
            permissions: r.permissions,
            createdAt: Number(r.created_at_ms),
            updatedAt: Number(r.updated_at_ms),
          }) as Doc,
      );
    }
    const rows = where === "username"
      ? await this.sql`select id, username, password_hash, salt, iterations, label, created_at_ms, last_login_at_ms from plp_app.admins where lower(username) = lower(${value})`
      : await this.sql`select id, username, label, created_at_ms, last_login_at_ms from plp_app.admins where id = ${value}`;
    return rows.map(
      (r: Record<string, unknown>) =>
        ({
          _id: r.id,
          _creationTime: Number(r.created_at_ms),
          username: r.username,
            ...(where === "username" ? {
              passwordHash: r.password_hash,
              salt: r.salt,
              iterations: Number(r.iterations),
            } : {}),
          label: r.label,
          createdAt: Number(r.created_at_ms),
          lastLoginAt: r.last_login_at_ms === null ? undefined : Number(r.last_login_at_ms),
        }) as Doc,
    );
  }

  private async adminAuthAll(table: string): Promise<Doc[]> {
    // Read-only listings without credentials (password hashes and token hashes never leave plp_app).
    const ids =
      table === "adminSessions"
        ? []
        : table === "adminAccess"
          ? await this.sql`select id from plp_app.admin_access`
          : await this.sql`select id from plp_app.admins`;
    const docs = await Promise.all(
      ids.map((r: { id: string }) => this.adminAuth(table, "id", r.id)),
    );
    return docs.flat();
  }

  private batches = new Map<string, { ids: Set<string>; docs: Promise<Map<string, Doc>> }>();

  // Gets issued together (Promise.all) share one query. A macrotask boundary lets gets that are a
  // few awaits apart join the same batch.
  private async batchedGet(table: string, id: string): Promise<Doc | null> {
    let batch = this.batches.get(table);
    if (!batch) {
      const ids = new Set<string>();
      const docs = new Promise((resolve) => setTimeout(resolve, 0)).then(async () => {
        this.batches.delete(table);
        const rows: Array<{ payload: Doc }> = await this.sql`
          select payload from plp_runtime.documents
          where collection_name = ${table} and convex_id = any(${[...ids]})`;
        return new Map(rows.map((row) => [row.payload._id, row.payload]));
      });
      batch = { ids, docs };
      this.batches.set(table, batch);
    }
    batch.ids.add(id);
    return structuredClone((await batch.docs).get(id) ?? null);
  }

  async getRaw(table: string | null, id: string): Promise<Doc | null> {
    if (this.cacheable(table)) {
      // Reuse an explicitly loaded table; otherwise keep point reads batched.
      if (!this.batches.has(table) && this.useLoadedTable(table))
        return structuredClone((await this.table(table)).get(id) ?? null);
      return this.batchedGet(table, id);
    }
    if (table && PAYLOAD_TABLES[table]) {
      const rows = await this
        .sql`select payload from plp_app.${this.sql(PAYLOAD_TABLES[table])} where id = ${id}`;
      return (rows[0]?.payload as Doc) ?? null;
    }
    if (table && ADMIN_AUTH.has(table)) return (await this.adminAuth(table, "id", id))[0] ?? null;
    if (!table) {
      // New plp-admin rows use uuid ids that do not encode a Convex table.
      for (const t of ADMIN_AUTH) {
        const [doc] = await this.adminAuth(t, "id", id);
        if (doc) return doc;
      }
    }
    const rows = table
      ? await this
          .sql`select payload from plp_runtime.documents where collection_name = ${table} and convex_id = ${id}`
      : await this.sql`select payload from plp_runtime.documents where convex_id = ${id}`;
    return (rows[0]?.payload as Doc) ?? null;
  }

  private fieldPathSql(field: string) {
    if (!/^[A-Za-z0-9_.]+$/.test(field)) throw new Error(`Invalid index field ${field}`);
    return field === "_creationTime"
      ? this.sql`creation_time_ms`
      : this.sql`(payload #> ${field.split(".")}::text[])`;
  }

  private compileFilter(pred: FilterPredicate): { frag: Sql; pushed: boolean } {
    const sql = this.sql;
    if (pred.op === "and" || pred.op === "or") {
      if (pred.args.length === 0) return { frag: sql`${pred.op === "and"}`, pushed: true };
      const compiled = pred.args.map((a) => this.compileFilter(a));
      if (compiled.some((c) => !c.pushed)) return { frag: sql``, pushed: false };
      const joiner = pred.op === "and" ? sql`and` : sql`or`;
      const combined = compiled.reduce(
        (acc, c, i) => (i === 0 ? c.frag : sql`${acc} ${joiner} ${c.frag}`),
        sql``,
      );
      return { frag: sql`(${combined})`, pushed: true };
    }
    if (pred.op === "not") {
      const inner = this.compileFilter(pred.arg);
      if (!inner.pushed) return { frag: sql``, pushed: false };
      return { frag: sql`not coalesce((${inner.frag}), false)`, pushed: true };
    }

    if (!("field" in pred)) return { frag: sql``, pushed: false };
    const { op, field, value } = pred;
    if (!/^[A-Za-z0-9_.]+$/.test(field)) return { frag: sql``, pushed: false };
    const p = this.fieldPathSql(field);
    const ops = { gt: sql`>`, gte: sql`>=`, lt: sql`<`, lte: sql`<=` };

    if (field === "_creationTime") {
      if (typeof value !== "number") return { frag: sql``, pushed: false };
      if (op === "eq") return { frag: sql`${p} = ${value}`, pushed: true };
      if (op === "neq") return { frag: sql`${p} <> ${value}`, pushed: true };
      return { frag: sql`${p} ${ops[op]} ${value}`, pushed: true };
    }

    if (op === "eq") {
      if (value === undefined) {
        return !field.includes(".")
          ? { frag: sql`not (payload ? ${field})`, pushed: true }
          : { frag: sql`${p} is null`, pushed: true };
      }
      if (value === null) return { frag: sql`jsonb_typeof(${p}) = 'null'`, pushed: true };
      if (typeof value === "number" || typeof value === "boolean" || typeof value === "string") {
        return { frag: sql`${p} = ${sql.json(value)}`, pushed: true };
      }
      return { frag: sql``, pushed: false };
    }

    if (op === "neq") {
      if (value === undefined) return { frag: sql`${p} is not null`, pushed: true };
      if (value === null || typeof value === "number" || typeof value === "boolean" || typeof value === "string") {
        return { frag: sql`${p} is distinct from ${sql.json(value)}`, pushed: true };
      }
      return { frag: sql``, pushed: false };
    }

    if (typeof value === "number") {
      return {
        frag: sql`(jsonb_typeof(${p}) = 'number' and (${p} #>> '{}')::numeric ${ops[op]} ${value})`,
        pushed: true,
      };
    }
    return { frag: sql``, pushed: false };
  }

  private compileFilters(filters?: FilterPredicate[]): { frag: Sql; allPushed: boolean } {
    const sql = this.sql;
    if (!filters || filters.length === 0) return { frag: sql``, allPushed: true };
    let frag = sql``;
    let allPushed = true;
    for (const f of filters) {
      const c = this.compileFilter(f);
      if (c.pushed) frag = sql`${frag} and ${c.frag}`;
      else allPushed = false;
    }
    return { frag, allPushed };
  }

  private fieldValue(doc: Doc, path: string): Value {
    let cur: Value = doc;
    for (const part of path.split(".")) {
      if (!cur || typeof cur !== "object" || Array.isArray(cur)) return undefined;
      cur = cur[part];
    }
    return cur;
  }

  private keysetTupleSql(orderFields: string[], direction: "asc" | "desc", after: Doc): Sql {
    const sql = this.sql;
    const isDesc = direction === "desc";
    const cmpOp = isDesc ? sql`<` : sql`>`;

    const rankExpr = (p: Sql) =>
      sql`(case jsonb_typeof(${p}) when 'null' then 1 when 'number' then 3 when 'boolean' then 4 when 'string' then 5 when 'array' then 7 when 'object' then 8 else 0 end)`;

    const valueRank = (v: Value): number => {
      if (v === undefined) return 0;
      if (v === null) return 1;
      if (typeof v === "number") return 3;
      if (typeof v === "boolean") return 4;
      if (typeof v === "string") return 5;
      return Array.isArray(v) ? 7 : 8;
    };

    const colTerm = (field: string): { gt: Sql; eq: Sql } | null => {
      const p = this.fieldPathSql(field);
      if (field === "_creationTime") {
        const v = after._creationTime;
        return { gt: sql`${p} ${cmpOp} ${v}`, eq: sql`${p} = ${v}` };
      }
      const v = this.fieldValue(after, field);
      const r = valueRank(v);
      const re = rankExpr(p);
      if (v === undefined) {
        return { gt: sql`${re} ${cmpOp} 0`, eq: sql`${p} is null` };
      }
      if (v === null) {
        return { gt: sql`${re} ${cmpOp} 1`, eq: sql`jsonb_typeof(${p}) = 'null'` };
      }
      if (typeof v === "number") {
        return {
          gt: sql`(${re} ${cmpOp} 3 or (jsonb_typeof(${p}) = 'number' and (${p} #>> '{}')::numeric ${cmpOp} ${v}))`,
          eq: sql`(jsonb_typeof(${p}) = 'number' and (${p} #>> '{}')::numeric = ${v})`,
        };
      }
      if (typeof v === "boolean") {
        return {
          gt: sql`(${re} ${cmpOp} 4 or (jsonb_typeof(${p}) = 'boolean' and (${p} #>> '{}')::boolean ${cmpOp} ${v}))`,
          eq: sql`(jsonb_typeof(${p}) = 'boolean' and (${p} #>> '{}')::boolean = ${v})`,
        };
      }
      if (typeof v === "string") {
        return {
          gt: sql`(${re} ${cmpOp} 5 or (jsonb_typeof(${p}) = 'string' and (${p} #>> '{}') collate "C" ${cmpOp} ${v}))`,
          eq: sql`(jsonb_typeof(${p}) = 'string' and (${p} #>> '{}') collate "C" = ${v})`,
        };
      }
      return null;
    };

    let expr = sql`convex_id ${cmpOp} ${after._id}`;
    for (let i = orderFields.length - 1; i >= 0; i--) {
      const term = colTerm(orderFields[i]);
      if (!term) return sql``;
      expr = sql`(${term.gt} or (${term.eq} and ${expr}))`;
    }
    return sql`and ${expr}`;
  }

  async scanRaw(
    table: string,
    eq: Array<[string, Value]>,
    filters?: FilterPredicate[],
  ): Promise<Doc[]> {
    // Exact index-prefix matching happens in database.ts, so a loaded table returns every document
    // and the containment query below may return a superset.
    if (this.cacheable(table) && (eq.length === 0 || this.useLoadedTable(table)))
      return structuredClone([...(await this.table(table)).values()]);
    if (PAYLOAD_TABLES[table]) {
      const rows = await this.sql`select payload from plp_app.${this.sql(PAYLOAD_TABLES[table])}`;
      return rows.map((row: { payload: Doc }) => row.payload);
    }
    if (ADMIN_AUTH.has(table)) {
      const token = eq.find(([f]) => f === "token")?.[1];
      const adminId = eq.find(([f]) => f === "adminId")?.[1];
      const username = eq.find(([f]) => f === "username")?.[1];
      if (table === "adminSessions" && typeof token === "string")
        return this.adminAuth(table, "token", token);
      if (table === "adminAccess" && typeof adminId === "string")
        return this.adminAuth(table, "adminId", adminId);
      if (table === "admins" && typeof username === "string")
        return this.adminAuth(table, "username", username);
      return this.adminAuthAll(table);
    }
    const normalizedPhone = table === "profiles" && eq.length === 1 &&
      eq[0][0] === "whatsappPhoneNormalized" && typeof eq[0][1] === "string"
      ? eq[0][1] as string
      : undefined;
    if (normalizedPhone !== undefined && (!filters || filters.length === 0)) {
      const rows = await this.sql`
        select payload from plp_runtime.documents
        where collection_name = 'profiles'
          and payload->>'whatsappPhoneNormalized' = ${normalizedPhone}`;
      return rows.map((row: { payload: Doc }) => row.payload);
    }
    const contains: Record<string, Value> = {};
    const missing: string[] = [];
    for (const [field, value] of eq) {
      if (value === undefined) {
        if (!field.includes(".")) missing.push(field);
      } else Object.assign(contains, nested(field, value));
    }
    const { frag: filterSql } = this.compileFilters(filters);
    const rows = await this.sql`
      select payload from plp_runtime.documents
      where collection_name = ${table}
        and payload @> ${this.sql.json(contains)}
        ${missing.length ? this.sql`and not (payload ?| ${missing})` : this.sql``}
        ${filterSql}`;
    return rows.map((row: { payload: Doc }) => row.payload);
  }

  // take(MAX_SCAN)-style reads return the whole collection anyway; share that load across requests.
  // shortcut: assumes such tables hold < ~limit rows; large append-only tables are excluded by cacheable().
  private isWholeTableTake(
    eq: Array<[string, Value]>,
    bounds: Array<unknown>,
    limit: number,
    options?: { filters?: FilterPredicate[]; after?: Doc },
  ): boolean {
    return eq.length === 0 && bounds.length === 0 && !options?.filters?.length && !options?.after && limit >= 1_000;
  }

  async scanOrderedRaw(
    table: string,
    eq: Array<[string, Value]>,
    bounds: Array<[string, { op: "gt" | "gte" | "lt" | "lte"; value: Value }]>,
    orderFields: string[],
    direction: "asc" | "desc",
    limit: number,
    options?: { filters?: FilterPredicate[]; after?: Doc },
  ): Promise<Doc[]> {
    // Top-n goes to SQL for every document table unless this request already holds it in memory.
    if (PAYLOAD_TABLES[table] || ADMIN_AUTH.has(table) || this.loading.has(table))
      return this.scanRaw(table, eq, options?.filters);
    if (this.cacheable(table) && this.isWholeTableTake(eq, bounds, limit, options))
      return this.scanRaw(table, [], undefined);
    // jsonb compares strings by DB collation (en_US), not Convex byte order: only numeric bounds go to SQL.
    if (bounds.some(([field, b]) => field !== "_creationTime" && typeof b.value !== "number"))
      return this.scanRaw(table, eq, options?.filters);
    const { frag: filterSql, allPushed } = this.compileFilters(options?.filters);
    if (!allPushed) return this.scanRaw(table, eq, options?.filters);
    const sql = this.sql;
    const path = (field: string) => this.fieldPathSql(field);
    const contains: Record<string, Value> = {};
    const missing: string[] = [];
    for (const [field, value] of eq) {
      if (value === undefined) {
        if (!field.includes(".")) missing.push(field);
      } else Object.assign(contains, nested(field, value));
    }
    const ops = { gt: sql`>`, gte: sql`>=`, lt: sql`<`, lte: sql`<=` };
    // postgres.js treats arrays as parameter lists, so fragments are folded explicitly.
    const rangeFilters = bounds
      .filter(([, b]) => b.value !== undefined)
      .reduce(
        (acc, [field, b]) =>
          field === "_creationTime"
            ? sql`${acc} and creation_time_ms ${ops[b.op]} ${b.value}`
            : sql`${acc} and ${path(field)} ${ops[b.op]} ${sql.json(b.value)}`,
        sql``,
      );
    const keysetSql = options?.after ? this.keysetTupleSql(orderFields, direction, options.after) : sql``;
    const nulls = direction === "asc" ? sql`nulls first` : sql`nulls last`;
    const dir = direction === "asc" ? sql`asc` : sql`desc`;
    // Per field: JSON type, then numeric value, then text in byte order (Convex string ordering).
    const orderBy = (field: string) =>
      field === "_creationTime"
        ? sql`creation_time_ms ${dir} ${nulls}`
        : sql`jsonb_typeof(${path(field)}) ${dir} ${nulls},
            (case when jsonb_typeof(${path(field)}) = 'number' then (${path(field)} #>> '{}')::numeric end) ${dir},
            (${path(field)} #>> '{}') collate "C" ${dir}`;
    const order = orderFields.reduce(
      (acc, field, i) => sql`${acc}${i ? sql`,` : sql``} ${orderBy(field)}`,
      sql``,
    );
    const rows = await sql`
      select payload from plp_runtime.documents
      where collection_name = ${table}
        and payload @> ${sql.json(contains)}
        ${missing.length ? sql`and not (payload ?| ${missing})` : sql``}
        ${rangeFilters}
        ${filterSql}
        ${keysetSql}
      order by ${order}, convex_id ${dir}
      limit ${limit}`;
    return rows.map((row: { payload: Doc }) => row.payload);
  }

  async countRaw(
    table: string,
    eq: Array<[string, Value]>,
    bounds: Array<[string, { op: "gt" | "gte" | "lt" | "lte"; value: Value }]>,
    filters?: FilterPredicate[],
  ): Promise<number> {
    if (
      PAYLOAD_TABLES[table] ||
      ADMIN_AUTH.has(table) ||
      this.loading.has(table) ||
      bounds.some(([field, b]) => field !== "_creationTime" && typeof b.value !== "number")
    ) {
      return (await this.scanRaw(table, eq, filters)).length;
    }
    const { frag: filterSql, allPushed } = this.compileFilters(filters);
    if (!allPushed) return (await this.scanRaw(table, eq, filters)).length;
    const sql = this.sql;
    const path = (field: string) => this.fieldPathSql(field);
    const contains: Record<string, Value> = {};
    const missing: string[] = [];
    for (const [field, value] of eq) {
      if (value === undefined) {
        if (!field.includes(".")) missing.push(field);
      } else Object.assign(contains, nested(field, value));
    }
    const ops = { gt: sql`>`, gte: sql`>=`, lt: sql`<`, lte: sql`<=` };
    const rangeFilters = bounds
      .filter(([, b]) => b.value !== undefined)
      .reduce(
        (acc, [field, b]) =>
          field === "_creationTime"
            ? sql`${acc} and creation_time_ms ${ops[b.op]} ${b.value}`
            : sql`${acc} and ${path(field)} ${ops[b.op]} ${sql.json(b.value)}`,
        sql``,
      );
    const rows = await sql`
      select count(*)::int as count from plp_runtime.documents
      where collection_name = ${table}
        and payload @> ${sql.json(contains)}
        ${missing.length ? sql`and not (payload ?| ${missing})` : sql``}
        ${rangeFilters}
        ${filterSql}`;
    return Number(rows[0]?.count ?? 0);
  }

  get(table: string | null, id: string) {
    this.tablesRead.add(table ?? "*");
    if (this.cacheable(table) && this.useLoadedTable(table)) return this.getRaw(table, id);
    return this.timed(this.getRaw(table, id));
  }
  scan(table: string, eq: Array<[string, Value]>, filters?: FilterPredicate[]) {
    this.tablesRead.add(table);
    const key = `scan:${cacheKeyJson([eq, filters ?? null])}`;
    // Whole-table loads count their own SQL in loadTable; memory hits must not count as egress.
    if (this.cacheable(table) && (eq.length === 0 || this.useLoadedTable(table)))
      return this.scanRaw(table, eq, filters);
    return this.cachedQuery(table, key, () => this.timed(this.scanRaw(table, eq, filters)));
  }
  scanOrdered(...args: Parameters<PostgresStore["scanOrderedRaw"]>) {
    this.tablesRead.add(args[0]);
    const key = `scanOrdered:${cacheKeyJson(args.slice(1))}`;
    if (this.cacheable(args[0]) && (this.useLoadedTable(args[0]) || this.isWholeTableTake(args[1], args[2], args[5], args[6])))
      return this.scanOrderedRaw(...args);
    return this.cachedQuery(args[0], key, () => this.timed(this.scanOrderedRaw(...args)));
  }
  count(...args: Parameters<PostgresStore["countRaw"]>) {
    this.tablesRead.add(args[0]);
    const key = `count:${cacheKeyJson(args.slice(1))}`;
    if (this.cacheable(args[0]) && this.useLoadedTable(args[0])) return this.countRaw(...args);
    return this.cachedQuery(args[0], key, () => this.timed(this.countRaw(...args)));
  }

  private guard(table: string) {
    if (ADMIN_AUTH.has(table) && !this.writableAdminAuth)
      throw new Error(`${table} is owned by plp-admin and is read-only here`);
  }

  async insert(table: string, doc: Doc) {
    this.guard(table);
    this.tablesWritten.add(table);
    this.invalidateTable(table);
    this.loaded.get(table)?.set(doc._id, structuredClone(doc));
    if (PAYLOAD_TABLES[table]) {
      await this
        .sql`insert into plp_app.${this.sql(PAYLOAD_TABLES[table])} (id, payload) values (${doc._id}, ${this.sql.json(doc)})`;
      return;
    }
    if (ADMIN_AUTH.has(table)) {
      if (table === "admins") {
        await this.sql`insert into plp_app.admins (id,username,password_hash,salt,iterations,label,created_at_ms,last_login_at_ms)
          values (${doc._id},${doc.username},${doc.passwordHash},${doc.salt},${doc.iterations},${doc.label},${doc.createdAt},${doc.lastLoginAt ?? null})`;
      } else if (table === "adminAccess") {
        await this.sql`insert into plp_app.admin_access (id,clerk_user_id,admin_id,role,status,permissions,created_at_ms,updated_at_ms)
          values (${doc._id},${doc.clerkUserId ?? ""},${doc.adminId},${doc.role},${doc.status},${doc.permissions},${doc.createdAt},${doc.updatedAt})`;
      } else {
        await this.sql`insert into plp_app.admin_sessions (id,token_hash,admin_id,expires_at_ms,created_at_ms)
          values (${doc._id},encode(sha256(convert_to(${doc.token},'UTF8')),'hex'),${doc.adminId},${doc.expiresAt},${doc.createdAt})`;
      }
      return;
    }
    await this
      .sql`insert into plp_runtime.documents (collection_name, convex_id, creation_time_ms, payload)
      values (${table}, ${doc._id}, ${doc._creationTime}, ${this.sql.json(doc)})`;
  }

  async replace(table: string, doc: Doc) {
    this.guard(table);
    this.tablesWritten.add(table);
    this.invalidateTable(table);
    this.loaded.get(table)?.set(doc._id, structuredClone(doc));
    if (PAYLOAD_TABLES[table]) {
      const rows = await this
        .sql`update plp_app.${this.sql(PAYLOAD_TABLES[table])} set payload = ${this.sql.json(doc)}
        where id = ${doc._id} returning 1`;
      if (!rows.length) throw new Error(`Document ${doc._id} does not exist`);
      return;
    }
    if (ADMIN_AUTH.has(table)) {
      if (table === "admins") {
        // Admins read by id omit credentials, so a patch (e.g. the login stamp) must keep the stored ones.
        const rows = await this.sql`update plp_app.admins set username=${doc.username}, password_hash=coalesce(${doc.passwordHash ?? null}, password_hash),
          salt=coalesce(${doc.salt ?? null}, salt), iterations=coalesce(${doc.iterations ?? null}, iterations), label=${doc.label},
          last_login_at_ms=${doc.lastLoginAt ?? null} where id=${doc._id} returning 1`;
        if (!rows.length) throw new Error(`Document ${doc._id} does not exist`);
      } else if (table === "adminAccess") {
        const rows = await this.sql`update plp_app.admin_access set clerk_user_id=${doc.clerkUserId ?? ""}, role=${doc.role}, status=${doc.status},
          permissions=${doc.permissions}, updated_at_ms=${doc.updatedAt} where id=${doc._id} returning 1`;
        if (!rows.length) throw new Error(`Document ${doc._id} does not exist`);
      } else {
        const rows = await this.sql`update plp_app.admin_sessions set token_hash=encode(sha256(convert_to(${doc.token},'UTF8')),'hex'),
          expires_at_ms=${doc.expiresAt} where id=${doc._id} returning 1`;
        if (!rows.length) throw new Error(`Document ${doc._id} does not exist`);
      }
      return;
    }
    const rows = await this
      .sql`update plp_runtime.documents set payload = ${this.sql.json(doc)}, updated_at = now()
      where collection_name = ${table} and convex_id = ${doc._id} returning 1`;
    if (!rows.length) throw new Error(`Document ${doc._id} does not exist`);
  }

  async delete(table: string, id: string) {
    this.guard(table);
    this.tablesWritten.add(table);
    this.invalidateTable(table);
    this.loaded.get(table)?.delete(id);
    if (PAYLOAD_TABLES[table]) {
      await this.sql`delete from plp_app.${this.sql(PAYLOAD_TABLES[table])} where id = ${id}`;
      return;
    }
    if (ADMIN_AUTH.has(table)) {
      const name = table === "admins" ? "admins" : table === "adminAccess" ? "admin_access" : "admin_sessions";
      await this.sql`delete from plp_app.${this.sql(name)} where id=${id}`;
      return;
    }
    await this
      .sql`delete from plp_runtime.documents where collection_name = ${table} and convex_id = ${id}`;
  }
}
