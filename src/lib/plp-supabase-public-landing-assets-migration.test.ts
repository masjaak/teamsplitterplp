import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261121155856_plp_public_landing_assets_dev.sql",
  "utf8",
);
const contract = readFileSync("scripts/migrations/test_plp_public_landing_assets_dev.sql", "utf8");
const rollback = readFileSync(
  "scripts/migrations/rollback_plp_public_landing_assets_dev.sql",
  "utf8",
);

describe("public landing R2 asset migration contract", () => {
  it("exposes only public media aliases through an invoker RPC", () => {
    expect(migration).toMatch(
      /CREATE OR REPLACE FUNCTION public\.plp_public_landing_assets_v1\(\)[\s\S]*?SECURITY INVOKER SET search_path = ''/,
    );
    expect(migration).toContain("'publicMediaId',image.public_media_id");
    expect(migration).toContain("'upcomingEventSlides',coalesce((");
    expect(migration).toContain("'upcomingEventSlides',coalesce((");
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.plp_public_landing_assets_v1() TO anon,authenticated",
    );
    expect(migration).toContain(
      "REVOKE ALL ON FUNCTION plp_runtime.public_landing_assets_internal_v1()",
    );
    expect(migration).toContain("media.r2_bucket='plp-media-dev'");
    expect(contract).toContain("Private media identifiers leaked into the public asset projection");
  });

  it("protects the invalidation stream and has a reversible publication rollback", () => {
    expect(migration).toContain(
      "ALTER TABLE public.plp_public_landing_assets_invalidation_v1 FORCE ROW LEVEL SECURITY",
    );
    expect(migration).toContain(
      "ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_public_landing_assets_invalidation_v1",
    );
    expect(migration).toContain(
      "FOR EACH STATEMENT EXECUTE FUNCTION plp_runtime.invalidate_public_landing_assets_v1()",
    );
    expect(rollback).toContain(
      "ALTER PUBLICATION supabase_realtime DROP TABLE public.plp_public_landing_assets_invalidation_v1",
    );
    expect(rollback).toContain("DROP FUNCTION IF EXISTS public.plp_public_landing_assets_v1()");
    expect(rollback).toContain(
      "DROP TABLE IF EXISTS public.plp_public_landing_assets_invalidation_v1",
    );
  });
});
