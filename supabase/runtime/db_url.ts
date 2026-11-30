/**
 * Postgres URL for the runtime. With PLP_DB_POOLER_HOST set, connections go through the Supavisor
 * transaction pooler (port 6543), so edge isolates — including ones killed mid-request — never hold
 * database backends directly. Unset keeps the direct connection (rollback without a code deploy).
 */
export function runtimeDatabaseUrl(
  directUrl: string,
  supabaseUrl: string,
  poolerHost: string | undefined,
): string {
  if (!poolerHost) return directUrl;
  const url = new URL(directUrl);
  const ref = new URL(supabaseUrl).hostname.split(".")[0];
  if (!url.username.includes(".")) url.username = `${url.username}.${ref}`;
  url.hostname = poolerHost;
  url.port = "6543";
  return url.toString();
}
