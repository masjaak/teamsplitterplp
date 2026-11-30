import type { Doc, Store, Value } from "./database.ts";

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
export const storeStats = { calls: 0, rows: 0, ms: 0 };

// Point reads and index lookups go to SQL; a table is loaded whole (once per store instance = one
// request or transaction attempt) only for unfiltered scans or after LOAD_AFTER_READS lookups.
// Loading whole tables on every request exhausted PROD CPU and connections on 2026-11-30.
const LOAD_AFTER_READS = 8;
// Large append-only collections are always queried in SQL.
const LARGE_TABLES = new Set([
  "hermesEventLog",
  "analyticsEvents",
  "notificationCampaignRecipients",
  "profileVerificationAuditLogs",
]);

export class PostgresStore implements Store {
  constructor(private sql: Sql) {}
  private loaded = new Map<string, Map<string, Doc>>();
  private loading = new Map<string, Promise<Map<string, Doc>>>();

  private cacheable(table: string | null): table is string {
    return !!table && !LARGE_TABLES.has(table) && !PAYLOAD_TABLES[table] && !ADMIN_AUTH.has(table);
  }

  private lookups = new Map<string, number>();
  /** Per-request counters for the slow-request log (storeStats is shared across requests). */
  stats = { calls: 0, rows: 0, ms: 0, loadedRows: 0 };
  /** Tables read, so clients refetch a query only when one of them changes ("*" = unknown). */
  tablesRead = new Set<string>();

  private useLoadedTable(table: string): boolean {
    if (this.loading.has(table)) return true;
    const count = (this.lookups.get(table) ?? 0) + 1;
    this.lookups.set(table, count);
    return count > LOAD_AFTER_READS;
  }

  private table(table: string): Promise<Map<string, Doc>> {
    // One load per table even when handlers read it concurrently (Promise.all).
    let pending = this.loading.get(table);
    if (!pending) {
      pending = this
        .sql`select payload from plp_runtime.documents where collection_name = ${table}`.then(
        (rows: Array<{ payload: Doc }>) => {
          this.stats.loadedRows += rows.length;
          const docs = new Map(rows.map((row) => [row.payload._id, row.payload]));
          this.loaded.set(table, docs);
          return docs;
        },
      );
      this.loading.set(table, pending);
    }
    return pending;
  }

  private async timed<T>(work: Promise<T>): Promise<T> {
    const start = performance.now();
    const result = await work;
    const ms = performance.now() - start;
    const rows = Array.isArray(result) ? result.length : result ? 1 : 0;
    storeStats.calls++;
    storeStats.ms += ms;
    storeStats.rows += rows;
    this.stats.calls++;
    this.stats.ms += ms;
    this.stats.rows += rows;
    return result;
  }

  private async adminAuth(
    table: string,
    where: "id" | "token" | "adminId",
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
    const rows = await this
      .sql`select id, username, label, created_at_ms, last_login_at_ms from plp_app.admins where id = ${value}`;
    return rows.map(
      (r: Record<string, unknown>) =>
        ({
          _id: r.id,
          _creationTime: Number(r.created_at_ms),
          username: r.username,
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
      // The N+1 guard counts round trips, so joining a pending batch is free.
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

  async scanRaw(table: string, eq: Array<[string, Value]>): Promise<Doc[]> {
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
      if (table === "adminSessions" && typeof token === "string")
        return this.adminAuth(table, "token", token);
      if (table === "adminAccess" && typeof adminId === "string")
        return this.adminAuth(table, "adminId", adminId);
      return this.adminAuthAll(table);
    }
    const contains: Record<string, Value> = {};
    const missing: string[] = [];
    for (const [field, value] of eq) {
      if (value === undefined) {
        if (!field.includes(".")) missing.push(field);
      } else Object.assign(contains, nested(field, value));
    }
    const rows = await this.sql`
      select payload from plp_runtime.documents
      where collection_name = ${table}
        and payload @> ${this.sql.json(contains)}
        ${missing.length ? this.sql`and not (payload ?| ${missing})` : this.sql``}`;
    return rows.map((row: { payload: Doc }) => row.payload);
  }

  async scanOrderedRaw(
    table: string,
    eq: Array<[string, Value]>,
    bounds: Array<[string, { op: "gt" | "gte" | "lt" | "lte"; value: Value }]>,
    orderFields: string[],
    direction: "asc" | "desc",
    limit: number,
  ): Promise<Doc[]> {
    // Top-n goes to SQL for every document table unless this request already holds it in memory.
    if (PAYLOAD_TABLES[table] || ADMIN_AUTH.has(table) || this.loading.has(table))
      return this.scanRaw(table, eq);
    // jsonb compares strings by DB collation (en_US), not Convex byte order: only numeric bounds go to SQL.
    if (bounds.some(([field, b]) => field !== "_creationTime" && typeof b.value !== "number"))
      return this.scanRaw(table, eq);
    const sql = this.sql;
    const path = (field: string) => {
      if (!/^[A-Za-z0-9_.]+$/.test(field)) throw new Error(`Invalid index field ${field}`);
      return field === "_creationTime"
        ? sql`creation_time_ms`
        : sql`(payload #> ${field.split(".")}::text[])`;
    };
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
      .filter(([field, b]) => field !== "_creationTime" && b.value !== undefined)
      .reduce(
        (acc, [field, b]) => sql`${acc} and ${path(field)} ${ops[b.op]} ${sql.json(b.value)}`,
        sql``,
      );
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
      order by ${order}, convex_id ${dir}
      limit ${limit}`;
    return rows.map((row: { payload: Doc }) => row.payload);
  }

  get(table: string | null, id: string) {
    this.tablesRead.add(table ?? "*");
    return this.timed(this.getRaw(table, id));
  }
  scan(table: string, eq: Array<[string, Value]>) {
    this.tablesRead.add(table);
    return this.timed(this.scanRaw(table, eq));
  }
  scanOrdered(...args: Parameters<PostgresStore["scanOrderedRaw"]>) {
    this.tablesRead.add(args[0]);
    return this.timed(this.scanOrderedRaw(...args));
  }

  private guard(table: string) {
    if (ADMIN_AUTH.has(table))
      throw new Error(`${table} is owned by plp-admin and is read-only here`);
  }

  async insert(table: string, doc: Doc) {
    this.guard(table);
    this.loaded.get(table)?.set(doc._id, structuredClone(doc));
    if (PAYLOAD_TABLES[table]) {
      await this
        .sql`insert into plp_app.${this.sql(PAYLOAD_TABLES[table])} (id, payload) values (${doc._id}, ${this.sql.json(doc)})`;
      return;
    }
    await this
      .sql`insert into plp_runtime.documents (collection_name, convex_id, creation_time_ms, payload)
      values (${table}, ${doc._id}, ${doc._creationTime}, ${this.sql.json(doc)})`;
  }

  async replace(table: string, doc: Doc) {
    this.guard(table);
    this.loaded.get(table)?.set(doc._id, structuredClone(doc));
    if (PAYLOAD_TABLES[table]) {
      const rows = await this
        .sql`update plp_app.${this.sql(PAYLOAD_TABLES[table])} set payload = ${this.sql.json(doc)}
        where id = ${doc._id} returning 1`;
      if (!rows.length) throw new Error(`Document ${doc._id} does not exist`);
      return;
    }
    const rows = await this
      .sql`update plp_runtime.documents set payload = ${this.sql.json(doc)}, updated_at = now()
      where collection_name = ${table} and convex_id = ${doc._id} returning 1`;
    if (!rows.length) throw new Error(`Document ${doc._id} does not exist`);
  }

  async delete(table: string, id: string) {
    this.guard(table);
    this.loaded.get(table)?.delete(id);
    if (PAYLOAD_TABLES[table]) {
      await this.sql`delete from plp_app.${this.sql(PAYLOAD_TABLES[table])} where id = ${id}`;
      return;
    }
    await this
      .sql`delete from plp_runtime.documents where collection_name = ${table} and convex_id = ${id}`;
  }
}
