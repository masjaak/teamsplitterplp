import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "dotenv";
import { createServer } from "vite";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const envFile = resolve(root, ".vercel/.env.preview.local");
const source = parse(readFileSync(envFile, "utf8"));
const env = Object.fromEntries(Object.entries(source).filter(([key]) => key.startsWith("VITE_")));
const required = [
  "VITE_PLP_RUNTIME_ENVIRONMENT",
  "VITE_PLP_BACKEND_SOURCE",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
];
for (const key of required) assert.ok(env[key], `Missing ${key} in protected preview env`);
assert.equal(env.VITE_PLP_RUNTIME_ENVIRONMENT, "staging");
assert.equal(env.VITE_PLP_BACKEND_SOURCE, "supabase_dev_rooms");
assert.equal(env.VITE_SUPABASE_URL, "https://rlbyswuwtbhssbicgeao.supabase.co");

const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
assert.match(key, /^sb_publishable_[A-Za-z0-9_-]+$/);
const response = await fetch(
  `${env.VITE_SUPABASE_URL}/rest/v1/plp_public_tournament_detail_v1?select=convex_id&limit=100`,
  { headers: { apikey: key, accept: "application/json" }, cache: "no-store" },
);
assert.equal(response.ok, true, `Public detail lookup failed with HTTP ${response.status}`);
const rows = await response.json();
assert.ok(Array.isArray(rows) && rows.length > 0 && rows.every((row) => typeof row.convex_id === "string"), "No public tournament detail fixtures");

const vite = await createServer({
  root,
  configFile: false,
  logLevel: "error",
  server: { middlewareMode: true },
  appType: "custom",
});
try {
  const adapter = await vite.ssrLoadModule("/src/lib/plp-supabase-public-tournament-detail.ts");
  const details = [];
  for (const row of rows) {
    const detail = await adapter.getSupabaseDevPublicTournamentDetail({
      ...env,
      VITE_PLP_SUPABASE_PUBLIC_TOURNAMENT_DETAIL: "true",
    }, row.convex_id);
    assert.ok(detail, "Adapter returned no public tournament detail");
    assert.ok(Array.isArray(detail.stages));
    assert.ok(Array.isArray(detail.participants));
    assert.ok(Array.isArray(detail.matches));
    assert.ok(Array.isArray(detail.standings));
    details.push(detail);
  }
  console.log(JSON.stringify({
    status: "PASS",
    tournaments: details.length,
    stages: details.reduce((count, detail) => count + detail.stages.length, 0),
    participants: details.reduce((count, detail) => count + detail.participants.length, 0),
    matches: details.reduce((count, detail) => count + detail.matches.length, 0),
    standings: details.reduce((count, detail) => count + detail.standings.length, 0),
  }));
} finally {
  await vite.close();
}
