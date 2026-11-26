#!/usr/bin/env node
// DEV member E2E: two Clerk *test* identities (development instance, +clerk_test emails, fixed
// test code 424242) exercise the original profile functions through plp-runtime.
// Verifies token propagation, identity mapping, create/read/update persistence, cross-member
// denial, forged-token rejection and that runtime data is not exposed through PostgREST.
// Usage: SUPABASE_BIN=<cli> PLP_PUBLISHABLE_KEY=<DEV key> CLERK_FAPI=<dev fapi host> node scripts/runtime-member-e2e.mjs
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const REF = "rlbyswuwtbhssbicgeao";
const SUPABASE = `https://${REF}.supabase.co`;
const FAPI = `https://${process.env.CLERK_FAPI}`;
const KEY = process.env.PLP_PUBLISHABLE_KEY;
const SB = process.env.SUPABASE_BIN ?? "supabase";
const sql = (q) => {
  const out = execFileSync(
    SB,
    ["db", "query", `--remote=${REF}`, "--yes", "--agent", "no", "-o", "json", q],
    {
      cwd: "/tmp",
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const j = out.slice(out.indexOf("["));
  return JSON.parse(j.slice(0, j.lastIndexOf("]") + 1));
};

async function clerk(path, db, body, method = "POST") {
  const r = await fetch(`${FAPI}${path}${path.includes("?") ? "&" : "?"}__clerk_db_jwt=${db}`, {
    method,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body ? new URLSearchParams(body) : undefined,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`clerk ${path}: ${JSON.stringify(j.errors ?? j).slice(0, 200)}`);
  return j;
}
async function createMember(tag) {
  const { token: db } = await (await fetch(`${FAPI}/v1/dev_browser`, { method: "POST" })).json();
  const id = randomBytes(4).toString("hex");
  const su = await clerk("/v1/client/sign_ups", db, {
    email_address: `plp-e2e-${tag}-${id}+clerk_test@example.com`,
    username: `plpe2e${tag}${id}`,
    password: randomBytes(18).toString("base64url"),
    first_name: "E2E",
    last_name: tag.toUpperCase(),
  });
  const signUpId = su.response.id;
  await clerk(`/v1/client/sign_ups/${signUpId}/prepare_verification`, db, {
    strategy: "email_code",
  });
  const done = await clerk(`/v1/client/sign_ups/${signUpId}/attempt_verification`, db, {
    code: "424242",
  });
  const sessionId = done.response.created_session_id;
  assert.ok(sessionId, "sign-up did not create a session");
  const { jwt } = await clerk(`/v1/client/sessions/${sessionId}/tokens/convex`, db, {});
  return { db, jwt, sub: JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).sub };
}
async function runtime(kind, path, args, jwt) {
  const headers = { apikey: KEY, "Content-Type": "application/json" };
  if (jwt) headers.Authorization = `Bearer ${jwt}`;
  const r = await fetch(`${SUPABASE}/functions/v1/plp-runtime`, {
    method: "POST",
    headers,
    body: JSON.stringify({ kind, path, args }),
  });
  const b = await r.json();
  if (b.status !== "success") throw Object.assign(new Error(b.errorMessage), { data: b.errorData });
  return b.value;
}

const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(["PASS", name]);
  } catch (e) {
    results.push(["FAIL", name, String(e.message).slice(0, 220)]);
  }
};
const profile = (sub, nick) => ({
  clerkUserId: sub,
  displayName: `E2E ${nick}`,
  whatsappName: `E2E ${nick}`,
  ingameNickname: nick,
  mainRole: "Roam",
  currentRank: "Mythical Glory",
  province: "Jawa Timur",
  cityOrRegency: "Kota Malang",
  alreadyJoinedCommunityGroup: "yes",
  reasonToJoin: "E2E verification",
  cultureConsent: true,
  registrationMode: "solo",
});

const a = await createMember("a");
const b = await createMember("b");
try {
  await check("Clerk test identities receive distinct verified subjects", async () => {
    assert.ok(a.sub && b.sub && a.sub !== b.sub);
  });
  await check("profile create -> read -> persisted in Supabase (member A)", async () => {
    await runtime(
      "mutation",
      "profiles:createProfile",
      profile(a.sub, `e2ea${Date.now() % 100000}`),
      a.jwt,
    );
    const mine = await runtime("query", "profiles:getMyProfile", { clerkUserId: a.sub }, a.jwt);
    assert.equal(mine?.clerkUserId, a.sub);
    const [row] = sql(
      `select count(*)::int n from plp_runtime.documents where collection_name='profiles' and payload->>'clerkUserId'='${a.sub}'`,
    );
    assert.equal(row.n, 1);
  });
  await check("profile update persists and reads back", async () => {
    await runtime(
      "mutation",
      "profiles:updateProfile",
      { clerkUserId: a.sub, patch: { reasonToJoin: "E2E updated" } },
      a.jwt,
    );
    const [row] = sql(
      `select payload->>'reasonToJoin' r from plp_runtime.documents where collection_name='profiles' and payload->>'clerkUserId'='${a.sub}'`,
    );
    const mine = await runtime("query", "profiles:getMyProfile", { clerkUserId: a.sub }, a.jwt);
    assert.ok(
      row.r === "E2E updated" || mine?.pendingUpdate || mine?.reasonToJoin === "E2E updated",
      `stored=${row.r}`,
    );
  });
  await check(
    "cross-member read denied: B asking for A's profile gets only B's (none)",
    async () => {
      const leak = await runtime("query", "profiles:getMyProfile", { clerkUserId: a.sub }, b.jwt);
      assert.ok(!leak || leak.clerkUserId === b.sub, "B received A's profile");
    },
  );
  await check("cross-member write denied: B cannot update A's profile", async () => {
    const before = sql(
      `select payload from plp_runtime.documents where collection_name='profiles' and payload->>'clerkUserId'='${a.sub}'`,
    )[0].payload;
    await runtime(
      "mutation",
      "profiles:updateProfile",
      { clerkUserId: a.sub, patch: { reasonToJoin: "hijack" } },
      b.jwt,
    ).catch(() => {});
    const after = sql(
      `select payload from plp_runtime.documents where collection_name='profiles' and payload->>'clerkUserId'='${a.sub}'`,
    )[0].payload;
    assert.deepEqual(after, before);
  });
  await check("no token and forged token are rejected for member data", async () => {
    await assert.rejects(runtime("query", "profiles:getMyProfile", { clerkUserId: a.sub }));
    const forged =
      a.jwt.split(".").slice(0, 2).join(".") + "." + Buffer.from("forged").toString("base64url");
    await assert.rejects(runtime("query", "profiles:getMyProfile", { clerkUserId: a.sub }, forged));
  });
  await check(
    "RLS: runtime documents are not readable through PostgREST with a member token",
    async () => {
      for (const path of [
        "/rest/v1/documents?select=*&limit=1",
        "/rest/v1/compat_documents?select=*&limit=1",
      ]) {
        const r = await fetch(`${SUPABASE}${path}`, {
          headers: {
            apikey: KEY,
            Authorization: `Bearer ${a.jwt}`,
            "Accept-Profile": "plp_runtime",
          },
        });
        const body = await r.text();
        assert.ok(r.status >= 400 || body === "[]", `${path} -> ${r.status} ${body.slice(0, 80)}`);
      }
    },
  );
} finally {
  for (const m of [a, b]) {
    sql(
      `delete from plp_runtime.documents where payload->>'clerkUserId'='${m.sub}' and collection_name in ('profiles','signedUsers','profileVerificationAuditLogs','memberLinks')`,
    );
    await clerk("/v1/me", m.db, null, "DELETE").catch((e) =>
      results.push(["NOTE", `Clerk test user not self-deletable: ${e.message.slice(0, 80)}`]),
    );
  }
  const [left] = sql(
    `select count(*)::int n from plp_runtime.documents where payload->>'clerkUserId' in ('${a.sub}','${b.sub}')`,
  );
  results.push([
    left.n === 0 ? "PASS" : "FAIL",
    `cleanup removed test member documents (${left.n} left)`,
  ]);
}
for (const r of results) console.log(r.join(" | "));
process.exit(results.some((r) => r[0] === "FAIL") ? 1 : 0);
