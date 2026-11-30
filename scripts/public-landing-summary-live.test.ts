import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Regression: the landing/About summary read plp_domain.*, the frozen 2026-11 migration
// snapshot, so new members, rooms and reviews never reached the public pages, and it
// counted lowercase 'open' rooms that do not exist (always 0).
const sql = readFileSync(
  "supabase/migrations/20261130120000_plp_public_landing_summary_live.sql",
  "utf8",
);

it("reads only the live runtime store", () => {
  expect(sql.replace(/--.*$/gm, "")).not.toMatch(/plp_domain\.|compat_documents/);
  expect(sql).toContain("FROM plp_runtime.documents");
  expect(sql).not.toContain("sourceSnapshotDate");
});

it("counts active rooms like convex/landingStats.ts (Open/Closed, no test or trashed rooms)", () => {
  expect(sql).toContain("payload->>'status' IN ('Open','Closed')");
  expect(sql).toContain("coalesce(payload->>'isTestEvent','false')<>'true'");
  expect(sql).toContain("r.payload->>'isTestEvent'='true'"); // seasons of test rooms excluded
  expect(sql).toContain("payload->>'deletedAt' IS NULL");
});

it("keeps the review publication rules and aggregate-only output", () => {
  expect(sql).toContain(
    "r.payload->>'status'='approved' AND (r.payload->>'active')::boolean AND (r.payload->>'isVisible')::boolean AND (r.payload->>'consentPublic')::boolean AND NOT coalesce((r.payload->>'securityFlagged')::boolean,false)",
  );
  expect(sql).toContain("^https://img[.]clerk[.]com/");
  expect(sql).not.toMatch(/'(?:clerkUserId|email|phone|payload)'\s*,/);
  expect(sql).not.toMatch(/(?:CREATE|ALTER|DROP)\s+(?:TABLE|POLICY)/i);
  expect(sql.match(/CREATE OR REPLACE FUNCTION/g)).toHaveLength(1);
  expect(sql).toContain("REVOKE ALL ON FUNCTION public.plp_public_landing_summary_v1() FROM PUBLIC");
});
