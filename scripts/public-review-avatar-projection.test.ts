import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
const sql = readFileSync(
  "supabase/migrations/20261127064200_plp_public_review_avatar_projection.sql",
  "utf8",
);
it("projects a verified author avatar without exposing member identity or widening publication", () => {
  expect(sql).toContain("p.clerk_user_id=r.clerk_user_id");
  expect(sql).toContain(
    "r.status='approved' AND r.active AND r.is_visible AND r.consent_public AND NOT r.security_flagged",
  );
  expect(sql).toContain("^https://img[.]clerk[.]com/");
  expect(sql).toContain("ORDER BY r.created_at_ms DESC LIMIT 20");
  expect(sql).toContain("'avatarUrl', CASE WHEN");
  expect(sql).not.toMatch(/'(?:clerk_user_id|phone|profile|payload)'\s*,/);
  expect(sql).not.toMatch(/(?:CREATE|ALTER|DROP)\s+(?:TABLE|POLICY)/i);
  expect(sql.match(/CREATE OR REPLACE FUNCTION/g)).toHaveLength(1);
  expect(sql).toContain(
    "REVOKE ALL ON FUNCTION public.plp_public_landing_summary_v1() FROM PUBLIC",
  );
});
