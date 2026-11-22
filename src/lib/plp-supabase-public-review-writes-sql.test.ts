import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261122113000_plp_public_reviews_runtime_dev.sql",
  "utf8",
);
const contract = readFileSync("scripts/migrations/test_plp_public_reviews_runtime_dev.sql", "utf8");
const rollback = readFileSync(
  "scripts/migrations/rollback_plp_public_reviews_runtime_dev.sql",
  "utf8",
);

describe("Supabase DEV public review write and moderation contract", () => {
  it("preserves the imported review records and derives owner from the Clerk JWT", () => {
    expect(migration).toContain("ALTER TABLE plp_domain.public_reviews");
    expect(migration).toContain("source_payload");
    expect(migration).toContain("source_run_id");
    expect(migration).toContain("auth.jwt()->>'sub'");
    expect(migration).toContain("public.plp_submit_public_review_v1(p_review jsonb)");
    expect(migration).toContain("plp_public_reviews_admin_v1");
    expect(migration).toContain("ADMIN_RBAC_FORBIDDEN");
  });

  it("keeps review rows private, exposes only eligible public fields, and signals changes", () => {
    expect(migration).toContain("REVOKE ALL ON plp_domain.public_reviews");
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.plp_submit_public_review_v1(jsonb) TO authenticated",
    );
    expect(migration).toContain(
      "GRANT SELECT (display_name,username,avatar_url,role_label,review_text",
    );
    expect(migration).toContain("public_review_security_reason_v1");
    expect(migration).toContain("plp_public_reviews_signal_v1");
    expect(migration).toContain(
      "ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_public_reviews_v1",
    );
    expect(contract).toContain("Client-supplied Clerk ID was persisted");
    expect(contract).toContain("blocked reviewer review remained public");
    expect(contract).toContain("pending -> approved/visible ->");
    expect(rollback).toContain("DROP FUNCTION IF EXISTS public.plp_submit_public_review_v1(jsonb)");
  });
});
