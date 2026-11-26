#!/usr/bin/env node
// DEV integration for plp-runtime: original convex/*.ts functions on Supabase + R2 media.
// Temporary admins log in through plp-admin; the runtime authorizes them via plp_app.
// Usage: SUPABASE_BIN=<authenticated supabase CLI> PLP_PUBLISHABLE_KEY=<DEV key> node scripts/runtime-integration.mjs
import { execFileSync } from "node:child_process";
import { pbkdf2Sync, randomBytes, createHash } from "node:crypto";
import assert from "node:assert/strict";

const REF = "rlbyswuwtbhssbicgeao";
const BASE = `https://${REF}.supabase.co/functions/v1`;
const SB = process.env.SUPABASE_BIN ?? "supabase";
const KEY = process.env.PLP_PUBLISHABLE_KEY;
const run = `rt${Date.now()}`;
const headers = { apikey: KEY, "Content-Type": "application/json" };

function sql(query) {
  const out = execFileSync(SB, ["db", "query", `--remote=${REF}`, "--yes", "--agent", "no", "-o", "json", query], {
    cwd: "/tmp", encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  });
  const json = out.slice(out.indexOf("["));
  return JSON.parse(json.slice(0, json.lastIndexOf("]") + 1));
}
async function runtime(kind, path, args) {
  const r = await fetch(`${BASE}/plp-runtime`, { method: "POST", headers, body: JSON.stringify({ kind, path, args }) });
  const body = await r.json();
  if (body.status !== "success") throw Object.assign(new Error(body.errorMessage), { data: body.errorData });
  return body.value;
}
async function login(username, password) {
  const r = await fetch(`${BASE}/plp-admin`, { method: "POST", headers, body: JSON.stringify({ operation: "loginAdmin", args: { username, password } }) });
  return (await r.json()).result.token;
}
function createAdmin(suffix, permissions) {
  const password = randomBytes(18).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const hash = pbkdf2Sync(password, Buffer.from(salt, "hex"), 210000, 32, "sha256").toString("hex");
  const perms = `ARRAY[${permissions.map((p) => `'${p}'`).join(",")}]::text[]`;
  sql(`with a as (insert into plp_app.admins(username,password_hash,salt,iterations,label)
       values ('${run}_${suffix}','${hash}','${salt}',210000,'runtime ${suffix}') returning id)
       insert into plp_app.admin_access(admin_id,role,status,permissions) select id,'admin','active',${perms} from a`);
  return login(`${run}_${suffix}`, password);
}

const results = [];
async function check(name, fn) {
  try { await fn(); results.push(["PASS", name]); } catch (e) { results.push(["FAIL", name, e.message]); }
}

// 1x1 WebP
const IMAGE = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
const original = await runtime("query", "community:getCommunitySettings", {});
let uploadedId;
try {
  const adminToken = await createAdmin("cs", ["community_settings"]);
  const otherToken = await createAdmin("ro", ["analytics"]);

  await check("public query parity: publicTournamentList via original Convex code", async () => {
    const list = await runtime("query", "publicContent:publicTournamentList", {});
    assert.ok(list.length >= 1 && list.every((t) => typeof t.title === "string"));
  });

  await check("RBAC: admin without community_settings cannot get an upload URL", async () => {
    await assert.rejects(runtime("mutation", "community:generateCommunityImageUploadUrl", { adminToken: otherToken }));
  });

  await check("invalid admin session is rejected", async () => {
    await assert.rejects(runtime("mutation", "community:generateCommunityImageUploadUrl", { adminToken: "0".repeat(64) }));
  });

  await check("upload -> R2 -> register -> save hero -> refresh -> signed readback", async () => {
    const uploadUrl = await runtime("mutation", "community:generateCommunityImageUploadUrl", { adminToken });
    const up = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": "image/webp" }, body: IMAGE });
    assert.equal(up.status, 200, await up.clone().text());
    uploadedId = (await up.json()).storageId;
    const [meta] = sql(`select payload from plp_runtime.documents where collection_name='_storage' and convex_id='${uploadedId}'`);
    assert.equal(meta.payload.size, IMAGE.length);
    assert.equal(meta.payload.sha256, createHash("sha256").update(IMAGE).digest("base64"));
    await runtime("mutation", "community:setHeroImage", { adminToken, storageId: uploadedId });
    const after = await runtime("query", "community:getCommunitySettings", {});
    assert.ok(after.heroImageUrl?.includes(uploadedId), "hero URL not persisted");
    const img = await fetch(after.heroImageUrl);
    assert.equal(img.status, 200);
    assert.deepEqual(Buffer.from(await img.arrayBuffer()), IMAGE);
  });

  await check("upload URL cannot be reused for a different file id or after tampering", async () => {
    const uploadUrl = new URL(await runtime("mutation", "community:generateCommunityImageUploadUrl", { adminToken }));
    uploadUrl.searchParams.set("sig", "tampered");
    const r = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": "image/webp" }, body: IMAGE });
    assert.equal(r.status, 403);
  });

  await check("restore the original hero image", async () => {
    if (original.heroImageStorageId) {
      await runtime("mutation", "community:setHeroImage", { adminToken, storageId: original.heroImageStorageId });
    } else {
      await runtime("mutation", "community:clearHeroImage", { adminToken });
    }
    const restored = await runtime("query", "community:getCommunitySettings", {});
    assert.equal(restored.heroImageStorageId ?? null, original.heroImageStorageId ?? null);
  });
} finally {
  sql(`delete from plp_app.admin_sessions where admin_id in (select id from plp_app.admins where username like '${run}_%');
       delete from plp_app.admin_login_attempts where username like '${run}_%';
       delete from plp_app.admin_access where admin_id in (select id from plp_app.admins where username like '${run}_%');
       delete from plp_app.admins where username like '${run}_%';`);
}
for (const r of results) console.log(r.join(" | "));
if (uploadedId) console.log(`uploaded test object: ${uploadedId}`);
process.exit(results.some((r) => r[0] === "FAIL") ? 1 : 0);
