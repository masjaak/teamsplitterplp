type NeonSql = { unsafe(query: string): Promise<unknown> };

const initialized = new WeakMap<object, Promise<void>>();

const ddl = [
  "CREATE SCHEMA IF NOT EXISTS plp_runtime",
  "CREATE TABLE IF NOT EXISTS plp_runtime.documents (collection_name text NOT NULL CHECK (collection_name ~ '^_?[A-Za-z][A-Za-z0-9_]*$'), convex_id text NOT NULL, creation_time_ms double precision NOT NULL, payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND payload->>'_id' = convex_id), updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (collection_name, convex_id))",
  "CREATE UNIQUE INDEX IF NOT EXISTS plp_runtime_documents_id_idx ON plp_runtime.documents (convex_id)",
  "CREATE INDEX IF NOT EXISTS plp_runtime_documents_payload_idx ON plp_runtime.documents USING gin (payload jsonb_path_ops)",
  "CREATE INDEX IF NOT EXISTS plp_runtime_documents_order_idx ON plp_runtime.documents (collection_name, creation_time_ms, convex_id)",
  "CREATE INDEX IF NOT EXISTS plp_runtime_profiles_whatsapp_phone_idx ON plp_runtime.documents ((payload->>'whatsappPhoneNormalized')) WHERE collection_name = 'profiles' AND jsonb_typeof(payload->'whatsappPhoneNormalized') = 'string'",
  "CREATE SCHEMA IF NOT EXISTS plp_app",
  "CREATE TABLE IF NOT EXISTS plp_app.admins (id text PRIMARY KEY DEFAULT gen_random_uuid()::text, username text NOT NULL UNIQUE, password_hash text NOT NULL, salt text NOT NULL, iterations integer NOT NULL, label text NOT NULL, created_at_ms bigint NOT NULL, last_login_at_ms bigint)",
  "CREATE INDEX IF NOT EXISTS plp_app_admins_username_lower_idx ON plp_app.admins (lower(username))",
  "CREATE TABLE IF NOT EXISTS plp_app.admin_access (id text PRIMARY KEY DEFAULT gen_random_uuid()::text, clerk_user_id text NOT NULL DEFAULT '', admin_id text NOT NULL UNIQUE REFERENCES plp_app.admins(id) ON DELETE CASCADE, role text NOT NULL, status text NOT NULL, permissions text[] NOT NULL DEFAULT '{}', created_at_ms bigint NOT NULL, updated_at_ms bigint NOT NULL)",
  "CREATE TABLE IF NOT EXISTS plp_app.admin_sessions (id text PRIMARY KEY DEFAULT gen_random_uuid()::text, token_hash text NOT NULL UNIQUE, admin_id text NOT NULL REFERENCES plp_app.admins(id) ON DELETE CASCADE, expires_at_ms bigint NOT NULL, created_at_ms bigint NOT NULL)",
  "CREATE INDEX IF NOT EXISTS plp_app_admin_sessions_admin_expiry_idx ON plp_app.admin_sessions (admin_id, expires_at_ms)",
  ...[
    "mabar_settings",
    "merch_settings",
    "community_settings",
    "community_invite_settings",
    "team_catalog_settings",
  ].map(
    (table) =>
      "CREATE TABLE IF NOT EXISTS plp_app." +
      table +
      " (id text PRIMARY KEY, payload jsonb NOT NULL)",
  ),
];

export function ensureNeonRuntimeSchema(sql: NeonSql): Promise<void> {
  const key = sql as object;
  const existing = initialized.get(key);
  if (existing) return existing;
  const run = (async () => {
    for (const statement of ddl) await sql.unsafe(statement);
  })().catch((error) => {
    initialized.delete(key);
    throw error;
  });
  initialized.set(key, run);
  return run;
}
