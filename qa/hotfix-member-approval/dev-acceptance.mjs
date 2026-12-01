// DEV-only isolated fixture acceptance. Uses existing runtime/Clerk fixture contracts.
// Requires SUPABASE_BIN (CLI 3.x), PLP_PUBLISHABLE_KEY, CLERK_FAPI and CLERK_SECRET_KEY (sk_test_).
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const REF = "rlbyswuwtbhssbicgeao";
const BASE = `https://${REF}.supabase.co/functions/v1`;
const FAPI = `https://${process.env.CLERK_FAPI}`;
const KEY = process.env.PLP_PUBLISHABLE_KEY;
const SB = process.env.SUPABASE_BIN ?? "supabase";
const run = `manuale2e${Date.now()}`;
assert.ok(KEY && process.env.CLERK_FAPI, "PLP_PUBLISHABLE_KEY and CLERK_FAPI are required");
const SECRET = process.env.CLERK_SECRET_KEY;
assert.ok(SECRET?.startsWith("sk_test_"), "CLERK_SECRET_KEY must be a DEV (sk_test_) key");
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
  testingToken
    ? `${url}${url.includes("?") ? "&" : "?"}__clerk_testing_token=${testingToken}`
    : url;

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
  const r = await fetch(
    withTesting(`${FAPI}${path}${path.includes("?") ? "&" : "?"}__clerk_db_jwt=${db}`),
    {
      method,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body ? new URLSearchParams(body) : undefined,
    },
  );
  const j = await r.json();
  if (!r.ok) throw new Error(`clerk ${path}: ${JSON.stringify(j.errors ?? j).slice(0, 200)}`);
  return j;
}

async function backend(path, body, method = "POST") {
  const response = await fetch(`https://api.clerk.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      `Clerk fixture ${path}: ${JSON.stringify(result.errors ?? result).slice(0, 200)}`,
    );
  return result;
}

async function createMember(tag) {
  const id = randomBytes(4).toString("hex");
  const user = await backend("/users", {
    email_address: [`plp-e2e-${run}-${tag}-${id}+clerk_test@example.com`],
    username: `plpsq${run}${tag}${id}`,
    password: randomBytes(18).toString("base64url"),
    first_name: "E2E",
    last_name: tag.toUpperCase(),
  });
  try {
    const { token: db } = await (
      await fetch(withTesting(`${FAPI}/v1/dev_browser`), { method: "POST" })
    ).json();
    const ticket = await backend("/sign_in_tokens", { user_id: user.id, expires_in_seconds: 300 });
    const signedIn = await clerk("/v1/client/sign_ins", db, {
      strategy: "ticket",
      ticket: ticket.token,
    });
    const sessionId = signedIn.response.created_session_id;
    const token = async () =>
      (await clerk(`/v1/client/sessions/${sessionId}/tokens/convex`, db, {})).jwt;
    const jwt = await token();
    const sub = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).sub;
    assert.equal(sub, user.id);
    return { tag, db, sub, token };
  } catch (error) {
    await backend(`/users/${user.id}`, undefined, "DELETE");
    throw error;
  }
}

async function runtime(kind, path, args, auth) {
  const headers = { apikey: KEY, "Content-Type": "application/json" };
  if (auth) headers.Authorization = `Bearer ${await auth.token()}`;
  const r = await fetch(`${BASE}/plp-runtime`, {
    method: "POST",
    headers,
    body: JSON.stringify({ kind, path, args }),
  });
  const b = await r.json();
  if (b.status !== "success")
    throw Object.assign(new Error(b.errorData ?? b.errorMessage), { data: b.errorData });
  return b.value;
}

async function createAdmin() {
  const password = randomBytes(18).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const hash = pbkdf2Sync(password, Buffer.from(salt, "hex"), 210000, 32, "sha256").toString("hex");
  sql(`with a as (insert into plp_app.admins(username,password_hash,salt,iterations,label)
       values ('${run}','${hash}','${salt}',210000,'manual approval e2e') returning id)
       insert into plp_app.admin_access(admin_id,role,status,permissions)
       select id,'admin','active',ARRAY['member_review']::text[] from a`);
  const r = await fetch(`${BASE}/plp-admin`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ operation: "loginAdmin", args: { username: run, password } }),
  });
  return (await r.json()).result.token;
}


let member, profileId;
try {
  member = await createMember("review");
  const adminToken = await createAdmin();
  await runtime("mutation", "profiles:createProfile", {
    clerkUserId: member.sub, displayName: run, whatsappName: "08000000001",
    mlbbId: `${Date.now()}`.slice(-9), mlbbServerId: "8310", ingameNickname: run,
    mainRole: "Roam", currentRank: "Mythical Glory", province: "Jawa Timur", cityOrRegency: "Kota Malang",
    alreadyJoinedCommunityGroup: "yes", reasonToJoin: "Isolated manual approval acceptance", cultureConsent: true,
    notificationConsent: true, allowNotifications: false, maritalStatus: "married", eligibilityAttested: true,
    hasChildren: false, registrationMode: "solo",
  }, member);
  const before = await runtime("query", "profiles:getMyProfile", { clerkUserId: member.sub }, member);
  profileId = before._id;
  const page = await runtime("query", "profiles:listMemberVerificationProfiles", { adminToken, section: "pending", search: run });
  assert.equal(page.rows.find(row => row.profileId === profileId)?.canApprove, true);
  const args = { adminToken, profileId, expectedUpdatedAt: before.updatedAt, reason: "DEV isolated human review fixture", confirmed: true };
  await assert.rejects(runtime("mutation", "profiles:approveMemberVerificationProfile", { adminToken, profileId }), /Hermes/);
  await assert.rejects(runtime("mutation", "profiles:manualApproveMemberVerificationProfile", { ...args, reason: " " }));
  await assert.rejects(runtime("mutation", "profiles:manualApproveMemberVerificationProfile", { ...args, adminToken: "invalid" }));
  const result = await runtime("mutation", "profiles:manualApproveMemberVerificationProfile", args);
  assert.equal(result.memberStatus, "verified_member");
  const after = await runtime("query", "profiles:getMyProfile", { clerkUserId: member.sub }, member);
  assert.equal(after.memberStatus, "verified_member");
  assert.equal(after.approvalSourceType, "MANUAL_ADMIN_APPROVAL");
  assert.equal(after.whatsappMembershipProofAt, before.whatsappMembershipProofAt);
  const verified = await runtime("query", "profiles:listMemberVerificationProfiles", { adminToken, section: "verified", search: run });
  assert.equal(verified.rows[0]?.profileId, profileId);
  const [audit] = sql(`select payload from plp_runtime.documents where collection_name='profileVerificationAuditLogs' and payload->>'profileId'='${profileId}' and payload->>'approvalSourceType'='MANUAL_ADMIN_APPROVAL'`);
  assert.ok(audit.payload.actorAdminId);
  assert.equal(audit.payload.reason, args.reason);
  await assert.rejects(runtime("mutation", "profiles:manualApproveMemberVerificationProfile", args));
  console.log("PASS authenticated DEV manual approval: projection, auth/reason guards, automatic proof guard, persistence/reload, verified list, provenance/actor/reason, repeated submission");
} finally {
  if (profileId) sql(`delete from plp_runtime.documents where convex_id='${profileId}' or payload->>'profileId'='${profileId}'`);
  if (member) {
    sql(`delete from plp_runtime.documents where payload->>'clerkUserId'='${member.sub}' or payload->>'recipientClerkUserId'='${member.sub}'`);
    await backend(`/users/${member.sub}`, undefined, "DELETE");
  }
  for (const table of ["member_review_notifications", "admin_login_attempts", "admin_sessions", "admin_access"]) {
    const key = table === "member_review_notifications" ? "recipient_admin_id" : "admin_id";
    sql(`delete from plp_app.${table} where ${key} in (select id from plp_app.admins where username='${run}')`);
  }
  sql(`delete from plp_app.admins where username='${run}'`);
  console.log("PASS isolated DEV fixture cleanup");
}
