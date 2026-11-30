import { describe, expect, it } from "vitest";
import { runtimeDatabaseUrl } from "../../supabase/runtime/db_url";

const direct = "postgresql://postgres:s3cr%40t@db.suvtgnqkjbafvaqcnpes.supabase.co:5432/postgres";
const project = "https://suvtgnqkjbafvaqcnpes.supabase.co";

describe("runtimeDatabaseUrl", () => {
  it("keeps the direct URL when no pooler host is configured", () => {
    expect(runtimeDatabaseUrl(direct, project, undefined)).toBe(direct);
    expect(runtimeDatabaseUrl(direct, project, "")).toBe(direct);
  });

  it("routes through the Supavisor transaction pooler with the tenant user", () => {
    const url = new URL(
      runtimeDatabaseUrl(direct, project, "aws-1-ap-southeast-1.pooler.supabase.com"),
    );
    expect(url.hostname).toBe("aws-1-ap-southeast-1.pooler.supabase.com");
    expect(url.port).toBe("6543");
    expect(url.username).toBe("postgres.suvtgnqkjbafvaqcnpes");
    expect(url.password).toBe("s3cr%40t");
    expect(url.pathname).toBe("/postgres");
  });

  it("does not double-prefix a user that already names the tenant", () => {
    const pooled = "postgresql://postgres.suvtgnqkjbafvaqcnpes:pw@x:5432/postgres";
    const url = new URL(runtimeDatabaseUrl(pooled, project, "pooler.example"));
    expect(url.username).toBe("postgres.suvtgnqkjbafvaqcnpes");
  });
});
