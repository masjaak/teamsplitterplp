#!/usr/bin/env node
// DEV concurrency audit for plp-runtime: concurrent read-modify-write mutations on one document
// must not lose updates (serializable transactions + retry), and must restore the original state.
// Usage: SUPABASE_BIN=<cli> PLP_PUBLISHABLE_KEY=<DEV key> node scripts/runtime-concurrency.mjs
import { execFileSync } from "node:child_process";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import assert from "node:assert/strict";

const REF = "rlbyswuwtbhssbicgeao";
const BASE = `https://${REF}.supabase.co/functions/v1`;
const SB = process.env.SUPABASE_BIN ?? "supabase";
const headers = { apikey: process.env.PLP_PUBLISHABLE_KEY, "Content-Type": "application/json" };
const run = `cc${Date.now()}`;
const sql = (q) => {
  const out = execFileSync(
    SB,
    ["db", "query", `--remote=${REF}`, "--yes", "--agent", "no", "-o", "json", q],
    { cwd: "/tmp", encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const j = out.slice(out.indexOf("["));
  return JSON.parse(j.slice(0, j.lastIndexOf("]") + 1));
};
const runtime = async (kind, path, args) => {
  const r = await fetch(`${BASE}/plp-runtime`, {
    method: "POST",
    headers,
    body: JSON.stringify({ kind, path, args }),
  });
  const b = await r.json();
  if (b.status !== "success") throw new Error(`${path}: ${b.errorMessage}`);
  return b.value;
};

const password = randomBytes(18).toString("base64url");
const salt = randomBytes(16).toString("hex");
const hash = pbkdf2Sync(password, Buffer.from(salt, "hex"), 210000, 32, "sha256").toString("hex");
sql(`with a as (insert into plp_app.admins(username,password_hash,salt,iterations,label) values ('${run}','${hash}','${salt}',210000,'concurrency') returning id)
     insert into plp_app.admin_access(admin_id,role,status,permissions) select id,'admin','active',ARRAY['team_management']::text[] from a`);
const login = await fetch(`${BASE}/plp-admin`, {
  method: "POST",
  headers,
  body: JSON.stringify({ operation: "loginAdmin", args: { username: run, password } }),
});
const adminToken = (await login.json()).result.token;

const [before] = sql(`select payload->'disabledCodes' codes from plp_app.team_catalog_settings`);
const original = before.codes ?? [];
const codes = ["RM", "CS", "BT", "WJ", "SL", "PRT", "KI", "LL", "PR", "LSS", "AR", "GBB"].filter(
  (c) => !original.includes(c),
);
let ok = false;
try {
  const started = Date.now();
  const outcomes = await Promise.allSettled(
    codes.map((code) =>
      runtime("mutation", "teams:setTeamDisabled", { adminToken, code, disabled: true }),
    ),
  );
  const failures = outcomes.filter((o) => o.status === "rejected").map((o) => o.reason.message);
  const [after] = sql(`select payload->'disabledCodes' codes from plp_app.team_catalog_settings`);
  const missing = codes.filter((c) => !after.codes.includes(c));
  console.log(
    `concurrent=${codes.length} failed=${failures.length} missing=${missing.length} ms=${Date.now() - started}`,
  );
  if (failures.length) console.log("failures:", [...new Set(failures)].join(" | ").slice(0, 300));
  assert.equal(failures.length, 0, "every concurrent mutation must commit (serialization retries)");
  assert.deepEqual(missing, [], "no lost updates");
  ok = true;
} finally {
  sql(
    `update plp_app.team_catalog_settings set payload = jsonb_set(payload, '{disabledCodes}', '${JSON.stringify(original)}'::jsonb)`,
  );
  sql(`delete from plp_app.admin_sessions where admin_id in (select id from plp_app.admins where username='${run}');
       delete from plp_app.admin_login_attempts where username='${run}';
       delete from plp_app.admin_access where admin_id in (select id from plp_app.admins where username='${run}');
       delete from plp_app.admins where username='${run}';`);
  const [restored] = sql(
    `select payload->'disabledCodes' codes from plp_app.team_catalog_settings`,
  );
  console.log(`restored=${JSON.stringify(restored.codes) === JSON.stringify(original)}`);
}
console.log(ok ? "PASS | no lost updates under concurrent mutations" : "FAIL");
process.exit(ok ? 0 : 1);
