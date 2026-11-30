#!/usr/bin/env node
// DEV squad-invitation E2E through plp-runtime with real Clerk *test* identities
// (development instance, +clerk_test emails, code 424242) and a temporary plp_app admin.
// Flow: isolated test event -> PIC uploads logo -> sends invitations -> members accept/reject
// -> cross-squad conflict -> PIC replaces -> finalize -> admin approve -> readback -> cleanup.
// Fixture verification: the fresh test profiles are marked verified on DEV only.
// Usage: SUPABASE_BIN=<cli> PLP_PUBLISHABLE_KEY=<DEV key> CLERK_FAPI=<dev fapi host> \
//   node --env-file-if-exists=.env.e2e.local scripts/runtime-squad-invitation-e2e.mjs
// DEV Clerk bot protection rejects scripted sign-ups; CLERK_SECRET_KEY (DEV sk_test_ only, from the
// gitignored .env.e2e.local) mints a Clerk Testing Token that FAPI accepts instead.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const REF = "rlbyswuwtbhssbicgeao";
const BASE = `https://${REF}.supabase.co/functions/v1`;
const FAPI = `https://${process.env.CLERK_FAPI}`;
const KEY = process.env.PLP_PUBLISHABLE_KEY;
const SB = process.env.SUPABASE_BIN ?? "supabase";
const run = `sqe2e${Date.now()}`;
assert.ok(KEY && process.env.CLERK_FAPI, "PLP_PUBLISHABLE_KEY and CLERK_FAPI are required");
const SECRET = process.env.CLERK_SECRET_KEY;
assert.ok(!SECRET || SECRET.startsWith("sk_test_"), "CLERK_SECRET_KEY must be a DEV (sk_test_) key");
const testingToken = SECRET
  ? (
      await (
        await fetch("https://api.clerk.com/v1/testing_tokens", {
          method: "POST",
          headers: { Authorization: `Bearer ${SECRET}` },
        })
      ).json()
    ).token
  : null;
const withTesting = (url) =>
  testingToken ? `${url}${url.includes("?") ? "&" : "?"}__clerk_testing_token=${testingToken}` : url;

const sql = (q) => {
  const out = execFileSync(SB, ["db", "query", `--remote=${REF}`, "--yes", "--agent", "no", "-o", "json", q], {
    cwd: "/tmp",
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const j = out.slice(out.indexOf("["));
  return JSON.parse(j.slice(0, j.lastIndexOf("]") + 1));
};

async function clerk(path, db, body, method = "POST") {
  const r = await fetch(withTesting(`${FAPI}${path}${path.includes("?") ? "&" : "?"}__clerk_db_jwt=${db}`), {
    method,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body ? new URLSearchParams(body) : undefined,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`clerk ${path}: ${JSON.stringify(j.errors ?? j).slice(0, 200)}`);
  return j;
}

async function createMember(tag) {
  const { token: db } = await (await fetch(withTesting(`${FAPI}/v1/dev_browser`), { method: "POST" })).json();
  const id = randomBytes(4).toString("hex");
  const su = await clerk("/v1/client/sign_ups", db, {
    email_address: `plp-e2e-${tag}-${id}+clerk_test@example.com`,
    username: `plpsq${tag}${id}`,
    password: randomBytes(18).toString("base64url"),
    first_name: "E2E",
    last_name: tag.toUpperCase(),
  });
  await clerk(`/v1/client/sign_ups/${su.response.id}/prepare_verification`, db, { strategy: "email_code" });
  const done = await clerk(`/v1/client/sign_ups/${su.response.id}/attempt_verification`, db, { code: "424242" });
  const sessionId = done.response.created_session_id;
  const token = async () => (await clerk(`/v1/client/sessions/${sessionId}/tokens/convex`, db, {})).jwt;
  const jwt = await token();
  const sub = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).sub;
  return { tag, db, sub, token };
}

async function runtime(kind, path, args, auth) {
  const headers = { apikey: KEY, "Content-Type": "application/json" };
  if (auth) headers.Authorization = `Bearer ${await auth.token()}`;
  const r = await fetch(`${BASE}/plp-runtime`, { method: "POST", headers, body: JSON.stringify({ kind, path, args }) });
  const b = await r.json();
  if (b.status !== "success") throw Object.assign(new Error(b.errorData ?? b.errorMessage), { data: b.errorData });
  return b.value;
}

async function createAdmin() {
  const password = randomBytes(18).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const hash = pbkdf2Sync(password, Buffer.from(salt, "hex"), 210000, 32, "sha256").toString("hex");
  sql(`with a as (insert into plp_app.admins(username,password_hash,salt,iterations,label)
       values ('${run}','${hash}','${salt}',210000,'squad invitation e2e') returning id)
       insert into plp_app.admin_access(admin_id,role,status,permissions)
       select id,'admin','active',ARRAY['tournament_management']::text[] from a`);
  const r = await fetch(`${BASE}/plp-admin`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ operation: "loginAdmin", args: { username: run, password } }),
  });
  return (await r.json()).result.token;
}

const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(["PASS", name]);
  } catch (e) {
    results.push(["FAIL", name, String(e.message).slice(0, 240)]);
  }
};
const rejects = async (promise, pattern) => {
  const error = await promise.then(
    () => null,
    (e) => e,
  );
  assert.ok(error, "expected rejection");
  if (pattern) assert.match(String(error.message), pattern);
};

const tags = ["pic", "b", "c", "d", "e", "f", "g", "h"];
const m = {};
for (const tag of tags) m[tag] = await createMember(tag);
let adminToken;
let event;
try {
  adminToken = await createAdmin();
  for (const tag of tags) {
    await runtime("mutation", "profiles:createProfile", {
      clerkUserId: m[tag].sub,
      displayName: `E2E ${tag.toUpperCase()}`,
      whatsappName: `E2E ${tag}`,
      ingameNickname: `${run}${tag}`,
      mainRole: "Roam",
      currentRank: "Mythical Glory",
      province: "Jawa Timur",
      cityOrRegency: "Kota Malang",
      alreadyJoinedCommunityGroup: "yes",
      reasonToJoin: "Squad invitation E2E",
      cultureConsent: true,
      registrationMode: "solo",
    }, m[tag]);
  }
  // Fixture verification of the fresh DEV test profiles only.
  sql(`update plp_runtime.documents set payload = payload || jsonb_build_object(
         'memberStatus','verified_member','participationStatus','active','mobileLegendId','e2e-' || substr(payload->>'clerkUserId', 6, 10))
       where collection_name='profiles' and payload->>'clerkUserId' in (${tags.map((t) => `'${m[t].sub}'`).join(",")})`);
  for (const tag of tags) {
    m[tag].profileId = (await runtime("query", "profiles:getMyProfile", { clerkUserId: m[tag].sub }, m[tag]))._id;
  }

  const now = Date.now();
  event = await runtime("mutation", "tournaments:createEvent", {
    adminToken,
    idempotencyKey: run,
    name: `E2E Squad Clash ${run}`,
    competitionType: "5v5",
    capacity: 8,
    formatPreset: "group_to_single",
    registrationMode: "squad",
    squadMaxSubstitutes: 2,
    testEvent: true,
    bestOf: 1,
    playoffBestOf: 3,
    finalBestOf: 5,
    openRegistration: true,
    registrationStartsAt: new Date(now - 60_000).toISOString(),
    registrationDeadlineAt: new Date(now + 3 * 86_400_000).toISOString(),
    matchAt: new Date(now + 7 * 86_400_000).toISOString(),
    timezoneLabel: "WIB",
  });
  const tId = event.tournamentId;
  const id = (t) => m[t].profileId;

  await check("squad event persists squad registration mode and 8-squad capacity", async () => {
    const [row] = sql(`select payload->>'registrationPolicy' p, payload->>'squadCapacity' c from plp_runtime.documents where collection_name='tournaments' and convex_id='${tId}'`);
    assert.deepEqual(row, { p: "squad_v1", c: "8" });
  });

  let logoStorageId;
  await check("PIC uploads a real PNG logo through the signed upload URL", async () => {
    const url = await runtime("mutation", "tournamentSquads:generateLogoUploadUrl", {}, m.pic);
    const bytes = readFileSync(new URL("../public/favicon-32.png", import.meta.url));
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "image/png" }, body: bytes });
    logoStorageId = (await r.json()).storageId;
    assert.ok(logoStorageId);
  });

  let squadId;
  let otherId;
  await check("PIC sends invitations: draft with PIC auto-accepted, others pending", async () => {
    const res = await runtime("mutation", "tournamentSquads:submit", {
      tournamentId: tId,
      name: `Kopi ${run.slice(-5)}`,
      logoStorageId,
      playerProfileIds: [id("pic"), id("b"), id("c"), id("d"), id("e")],
      substituteProfileIds: [id("f")],
    }, m.pic);
    squadId = res.squadId;
    assert.equal(res.status, "draft");
    const mine = await runtime("query", "tournamentSquads:getMine", { tournamentId: tId }, m.pic);
    assert.deepEqual(
      [mine.squad.readiness.accepted, mine.squad.readiness.pending, mine.squad.readiness.ready],
      [1, 5, false],
    );
  });

  await check("second PIC invites overlapping members (allowed while uncommitted)", async () => {
    const res = await runtime("mutation", "tournamentSquads:submit", {
      tournamentId: tId,
      name: `Teh ${run.slice(-5)}`,
      logoStorageId,
      playerProfileIds: [id("h"), id("b"), id("c"), id("d"), id("e")],
      substituteProfileIds: [],
    }, m.h);
    otherId = res.squadId;
    const b = await runtime("query", "tournamentSquads:getMine", { tournamentId: tId }, m.b);
    assert.equal(b.invitations.length, 2);
  });

  await check("main-player and substitute invitations reach the Inbox with the role", async () => {
    const inboxB = await runtime("query", "notifications:listMine", {}, m.b);
    const inboxF = await runtime("query", "notifications:listMine", {}, m.f);
    assert.ok(inboxB.page.some((n) => /sebagai Pemain Utama/.test(n.body)));
    assert.ok(inboxF.page.some((n) => /sebagai Pemain Cadangan/.test(n.body)));
  });

  await check("PIC and outsiders cannot answer someone else's invitation", async () => {
    await rejects(runtime("mutation", "tournamentSquads:respondInvitation", { squadId, accept: true }, m.pic), /PIC/);
    await rejects(runtime("mutation", "tournamentSquads:respondInvitation", { squadId, accept: true }, m.g), /Undangan/);
    await rejects(runtime("mutation", "tournamentSquads:respondInvitation", { squadId, accept: true }));
  });

  await check("finalize and admin approve are blocked while invitations are pending", async () => {
    await rejects(runtime("mutation", "tournamentSquads:finalize", { squadId }, m.pic), /belum/);
    await rejects(runtime("mutation", "tournamentSquads:review", { adminToken, squadId, decision: "approve" }));
  });

  await check("main players accept; substitute rejects; PIC sees the responses", async () => {
    for (const t of ["b", "c", "d", "e"]) {
      await runtime("mutation", "tournamentSquads:respondInvitation", { squadId, accept: true }, m[t]);
    }
    await runtime("mutation", "tournamentSquads:respondInvitation", { squadId, accept: false }, m.f);
    const mine = await runtime("query", "tournamentSquads:getMine", { tournamentId: tId }, m.pic);
    assert.deepEqual([mine.squad.readiness.accepted, mine.squad.readiness.rejected], [5, 1]);
    const inbox = await runtime("query", "notifications:listMine", {}, m.pic);
    assert.ok(inbox.page.some((n) => n.title === "Undangan squad ditolak"));
    assert.ok(inbox.page.some((n) => n.title === "Undangan squad diterima"));
  });

  await check("cross-squad acceptance is prevented and the other PIC is told", async () => {
    await rejects(runtime("mutation", "tournamentSquads:respondInvitation", { squadId: otherId, accept: true }, m.b));
    const other = await runtime("query", "tournamentSquads:getMine", { tournamentId: tId }, m.h);
    assert.equal(other.squad.readiness.rejected, 4);
  });

  await check("PIC replaces the rejected substitute without recreating the squad", async () => {
    const res = await runtime("mutation", "tournamentSquads:submit", {
      tournamentId: tId,
      squadId,
      name: `Kopi ${run.slice(-5)}`,
      logoStorageId,
      playerProfileIds: [id("pic"), id("b"), id("c"), id("d"), id("e")],
      substituteProfileIds: [id("g")],
    }, m.pic);
    assert.equal(res.status, "draft");
    await runtime("mutation", "tournamentSquads:respondInvitation", { squadId, accept: true }, m.g);
    const mine = await runtime("query", "tournamentSquads:getMine", { tournamentId: tId }, m.pic);
    assert.equal(mine.squad.readiness.ready, true);
  });

  await check("PIC finalizes; admin sees it pending and approves; participant created", async () => {
    const fin = await runtime("mutation", "tournamentSquads:finalize", { squadId }, m.pic);
    assert.equal(fin.status, "pending");
    const list = await runtime("query", "tournamentSquads:listAdmin", { adminToken, tournamentId: tId });
    assert.equal(list.pendingReviewCount, 1);
    assert.equal(list.awaitingMembersCount, 1);
    await runtime("mutation", "tournamentSquads:review", { adminToken, squadId, decision: "approve" });
    const [row] = sql(`select payload->>'status' s, payload->>'participantId' p from plp_runtime.documents where collection_name='tournamentSquads' and convex_id='${squadId}'`);
    assert.equal(row.s, "approved");
    const [part] = sql(`select payload->>'displayName' n, payload->>'avatarUrl' a from plp_runtime.documents where collection_name='tournamentParticipants' and convex_id='${row.p}'`);
    assert.ok(part.n.startsWith("Kopi") && part.a, "participant with logo");
  });

  await check("confirmed member and substitute see the approved squad after reload", async () => {
    for (const t of ["c", "g"]) {
      const view = await runtime("query", "tournamentSquads:getMine", { tournamentId: tId }, m[t]);
      assert.equal(view.squad.status, "approved");
      assert.ok(view.squad.logoUrl);
    }
    const f = await runtime("query", "tournamentSquads:getMine", { tournamentId: tId }, m.f);
    assert.equal(f.squad, null);
  });

  await check("no duplicate squad membership rows for any member", async () => {
    const rows = sql(`select payload from plp_runtime.documents where collection_name='tournamentSquads' and payload->>'tournamentId'='${tId}'`);
    const committed = rows.flatMap((r) =>
      (r.payload.invitations ?? []).filter((i) => i.status === "accepted").map((i) => i.profileId),
    );
    assert.equal(new Set(committed).size, committed.length);
  });
} finally {
  if (event) {
    sql(`delete from plp_runtime.documents where payload->>'tournamentId'='${event.tournamentId}'
         or payload->>'roomId'='${event.roomId}' or convex_id in ('${event.tournamentId}','${event.roomId}')`);
  }
  sql(`delete from plp_runtime.documents where collection_name in ('profiles','signedUsers','profileVerificationAuditLogs','memberLinks','userNotifications')
       and (payload->>'clerkUserId' in (${tags.map((t) => `'${m[t].sub}'`).join(",")})
         or payload->>'recipientClerkUserId' in (${tags.map((t) => `'${m[t].sub}'`).join(",")}))`);
  sql(`delete from plp_app.admins where username='${run}'`);
  for (const tag of tags) await clerk("/v1/me", m[tag].db, null, "DELETE").catch(() => {});
  const [left] = sql(`select count(*)::int n from plp_runtime.documents where payload::text like '%${run}%'`);
  results.push([left.n === 0 ? "PASS" : "FAIL", `cleanup removed E2E documents (${left.n} left)`]);
}
for (const r of results) console.log(r.join(" | "));
process.exit(results.some((r) => r[0] === "FAIL") ? 1 : 0);
