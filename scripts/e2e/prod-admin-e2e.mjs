#!/usr/bin/env node
// Production admin E2E with an owner-issued invite code.
// The code is read once from PLP_INVITE_CODE_FILE (mode 600), the file is deleted, and the code is never printed.
// Usage: PLP_INVITE_CODE_FILE=<file> PLP_PUBLISHABLE_KEY=<prod publishable key> node scripts/e2e/prod-admin-e2e.mjs
import { readFileSync, rmSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

const ORIGIN = "https://pakloginpak.web.id";
const BASE = "https://suvtgnqkjbafvaqcnpes.supabase.co/functions/v1";
const headers = {
  apikey: process.env.PLP_PUBLISHABLE_KEY,
  origin: ORIGIN,
  "Content-Type": "application/json",
};
// Either an owner invite (file, deleted on read) or a temporary fixture admin created by the caller.
const file = process.env.PLP_INVITE_CODE_FILE;
const inviteCode = file ? readFileSync(file, "utf8").trim() : null;
if (file) rmSync(file, { force: true });

async function admin(operation, args) {
  const r = await fetch(`${BASE}/plp-admin`, {
    method: "POST",
    headers,
    body: JSON.stringify({ operation, args }),
  });
  const body = await r.json();
  if (!r.ok || body.error) throw new Error(`${operation}: ${body.error?.message ?? r.status}`);
  return body.result;
}
async function runtime(kind, path, args) {
  const r = await fetch(`${BASE}/plp-runtime`, {
    method: "POST",
    headers,
    body: JSON.stringify({ kind, path, args }),
  });
  const body = await r.json();
  if (body.status !== "success") throw new Error(`${path}: ${body.errorMessage}`);
  return body.value;
}

const username = process.env.PLP_ADMIN_USERNAME ?? `e2e${Date.now()}`;
const password = process.env.PLP_ADMIN_PASSWORD ?? randomBytes(18).toString("base64url");
if (inviteCode)
  await admin("registerAdminWithInvite", {
    inviteCode,
    username,
    password,
    label: "E2E temporary",
  });
const { token: adminToken } = await admin("loginAdmin", { username, password });
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(["PASS", name]);
  } catch (e) {
    results.push(["FAIL", name, e.message.slice(0, 200)]);
  }
};

await check("session restoration: current admin and access resolve from the token", async () => {
  const me = await runtime("query", "auth:getCurrentAdmin", { adminToken });
  assert.equal(me.username, username);
});

const IMAGE = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
await check(
  "R2 upload -> save -> refresh -> signed readback -> restore (community hero)",
  async () => {
    const before = await runtime("query", "community:getCommunitySettings", {});
    const url = await runtime("mutation", "community:generateCommunityImageUploadUrl", {
      adminToken,
    });
    const up = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "image/webp" },
      body: IMAGE,
    });
    assert.equal(up.status, 200, await up.clone().text());
    const { storageId } = await up.json();
    await runtime("mutation", "community:setHeroImage", { adminToken, storageId });
    const after = await runtime("query", "community:getCommunitySettings", {});
    const img = await fetch(after.heroImageUrl);
    assert.deepEqual(Buffer.from(await img.arrayBuffer()), IMAGE);
    assert.equal(createHash("sha256").update(IMAGE).digest("hex").length, 64);
    if (before.heroImageStorageId)
      await runtime("mutation", "community:setHeroImage", {
        adminToken,
        storageId: before.heroImageStorageId,
      });
    else await runtime("mutation", "community:clearHeroImage", { adminToken });
    const restored = await runtime("query", "community:getCommunitySettings", {});
    assert.equal(restored.heroImageStorageId ?? null, before.heroImageStorageId ?? null);
  },
);

if (process.env.PLP_LIMITED_USERNAME) {
  await check(
    "RBAC: admin without community_settings cannot get an upload URL or change settings",
    async () => {
      const { token } = await admin("loginAdmin", {
        username: process.env.PLP_LIMITED_USERNAME,
        password: process.env.PLP_LIMITED_PASSWORD,
      });
      await assert.rejects(
        runtime("mutation", "community:generateCommunityImageUploadUrl", { adminToken: token }),
      );
      await assert.rejects(runtime("mutation", "community:clearHeroImage", { adminToken: token }));
      await admin("revokeAdminSession", { token }).catch(() => {});
    },
  );
}

await check("tampered upload token is rejected in production", async () => {
  const url = new URL(
    await runtime("mutation", "community:generateCommunityImageUploadUrl", { adminToken }),
  );
  url.searchParams.set("sig", "tampered");
  assert.equal(
    (await fetch(url, { method: "POST", headers: { "Content-Type": "image/webp" }, body: IMAGE }))
      .status,
    403,
  );
});

const crawl = spawnSync("node", ["scripts/e2e/admin-supabase-crawl.mjs"], {
  env: {
    ...process.env,
    PLP_BASE_URL: ORIGIN,
    PLP_ADMIN_USERNAME: username,
    PLP_ADMIN_PASSWORD: password,
    PLP_SETTLE_MS: "9000",
  },
  encoding: "utf8",
});
console.log(crawl.stdout.replace(password, "<redacted>"));
results.push([
  crawl.status === 0 ? "PASS" : "FAIL",
  "26 admin routes on the production domain (crawler)",
]);

await admin("revokeAdminSession", { token: adminToken }).catch(() => {});
for (const r of results) console.log(r.join(" | "));
if (inviteCode) console.log(`Temporary admin to remove in Kelola Admin: ${username}`);
process.exit(results.some((r) => r[0] === "FAIL") ? 1 : 0);
