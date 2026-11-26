import type { Doc, Store, Value } from "./database.ts";

// deno-lint-ignore no-explicit-any
type Sql = any;

function nested(path: string, value: Value): Record<string, Value> {
  return path.split(".").reduceRight<Value>((acc, key) => ({ [key]: acc }), value) as Record<string, Value>;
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
export class PostgresStore implements Store {
  constructor(private sql: Sql) {}

  private async adminAuth(table: string, where: "id" | "token" | "adminId", value: string): Promise<Doc[]> {
    if (table === "adminSessions") {
      const rows = where === "token"
        ? await this.sql`select s.*, a.label from plp_app.admin_sessions s join plp_app.admins a on a.id = s.admin_id
            where s.token_hash = encode(sha256(convert_to(${value}, 'UTF8')), 'hex')`
        : await this.sql`select s.*, a.label from plp_app.admin_sessions s join plp_app.admins a on a.id = s.admin_id where s.id = ${value}`;
      return rows.map((r: Record<string, unknown>) => ({
        _id: r.id, _creationTime: Number(r.created_at_ms), token: where === "token" ? value : undefined,
        expiresAt: Number(r.expires_at_ms), adminId: r.admin_id, label: r.label,
      }) as Doc);
    }
    if (table === "adminAccess") {
      const rows = where === "adminId"
        ? await this.sql`select * from plp_app.admin_access where admin_id = ${value}`
        : await this.sql`select * from plp_app.admin_access where id = ${value}`;
      return rows.map((r: Record<string, unknown>) => ({
        _id: r.id, _creationTime: Number(r.created_at_ms), adminId: r.admin_id, role: r.role, status: r.status,
        permissions: r.permissions, createdAt: Number(r.created_at_ms), updatedAt: Number(r.updated_at_ms),
      }) as Doc);
    }
    const rows = await this.sql`select id, username, label, created_at_ms, last_login_at_ms from plp_app.admins where id = ${value}`;
    return rows.map((r: Record<string, unknown>) => ({
      _id: r.id, _creationTime: Number(r.created_at_ms), username: r.username, label: r.label,
      createdAt: Number(r.created_at_ms), lastLoginAt: r.last_login_at_ms === null ? undefined : Number(r.last_login_at_ms),
    }) as Doc);
  }

  async get(table: string | null, id: string): Promise<Doc | null> {
    if (table && PAYLOAD_TABLES[table]) {
      const rows = await this.sql`select payload from plp_app.${this.sql(PAYLOAD_TABLES[table])} where id = ${id}`;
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
      ? await this.sql`select payload from plp_runtime.documents where collection_name = ${table} and convex_id = ${id}`
      : await this.sql`select payload from plp_runtime.documents where convex_id = ${id}`;
    return (rows[0]?.payload as Doc) ?? null;
  }

  async scan(table: string, eq: Array<[string, Value]>): Promise<Doc[]> {
    if (PAYLOAD_TABLES[table]) {
      const rows = await this.sql`select payload from plp_app.${this.sql(PAYLOAD_TABLES[table])}`;
      return rows.map((row: { payload: Doc }) => row.payload);
    }
    if (ADMIN_AUTH.has(table)) {
      const token = eq.find(([f]) => f === "token")?.[1];
      const adminId = eq.find(([f]) => f === "adminId")?.[1];
      if (table === "adminSessions" && typeof token === "string") return this.adminAuth(table, "token", token);
      if (table === "adminAccess" && typeof adminId === "string") return this.adminAuth(table, "adminId", adminId);
      // shortcut: only token/adminId lookups are served (what requireAdmin* use); admin listing is plp-admin's job.
      throw new Error(`${table} is owned by plp-admin; unsupported runtime query`);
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

  private guard(table: string) {
    if (ADMIN_AUTH.has(table)) throw new Error(`${table} is owned by plp-admin and is read-only here`);
  }

  async insert(table: string, doc: Doc) {
    this.guard(table);
    if (PAYLOAD_TABLES[table]) {
      await this.sql`insert into plp_app.${this.sql(PAYLOAD_TABLES[table])} (id, payload) values (${doc._id}, ${this.sql.json(doc)})`;
      return;
    }
    await this.sql`insert into plp_runtime.documents (collection_name, convex_id, creation_time_ms, payload)
      values (${table}, ${doc._id}, ${doc._creationTime}, ${this.sql.json(doc)})`;
  }

  async replace(table: string, doc: Doc) {
    this.guard(table);
    if (PAYLOAD_TABLES[table]) {
      const rows = await this.sql`update plp_app.${this.sql(PAYLOAD_TABLES[table])} set payload = ${this.sql.json(doc)}
        where id = ${doc._id} returning 1`;
      if (!rows.length) throw new Error(`Document ${doc._id} does not exist`);
      return;
    }
    const rows = await this.sql`update plp_runtime.documents set payload = ${this.sql.json(doc)}, updated_at = now()
      where collection_name = ${table} and convex_id = ${doc._id} returning 1`;
    if (!rows.length) throw new Error(`Document ${doc._id} does not exist`);
  }

  async delete(table: string, id: string) {
    this.guard(table);
    if (PAYLOAD_TABLES[table]) {
      await this.sql`delete from plp_app.${this.sql(PAYLOAD_TABLES[table])} where id = ${id}`;
      return;
    }
    await this.sql`delete from plp_runtime.documents where collection_name = ${table} and convex_id = ${id}`;
  }
}
