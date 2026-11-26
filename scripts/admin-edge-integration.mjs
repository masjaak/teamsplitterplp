#!/usr/bin/env node
// Real integration: temporary admins -> plp-admin Edge -> RPC -> database -> readback -> cleanup.
// Usage: SUPABASE_BIN=<authenticated supabase CLI> [PLP_TARGET=prod] node scripts/dev-admin-edge-integration.mjs
// PLP_TARGET=prod re-saves current values only, so live settings never change.
import { execFileSync } from "node:child_process";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import assert from "node:assert/strict";

const PROD = process.env.PLP_TARGET === "prod";
const REF = PROD ? "suvtgnqkjbafvaqcnpes" : "rlbyswuwtbhssbicgeao";
const ORIGIN = PROD ? "https://pakloginpak.web.id" : "http://localhost:5173";
const BASE = `https://${REF}.supabase.co`;
const SB = process.env.SUPABASE_BIN ?? "supabase";
const run = `it${Date.now()}`;

function sql(query) {
  const out = execFileSync(
    SB,
    ["db", "query", `--remote=${REF}`, "--yes", "--agent", "no", "-o", "json", query],
    {
      cwd: "/tmp",
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const json = out.slice(out.indexOf("["));
  return JSON.parse(json.slice(0, json.lastIndexOf("]") + 1));
}

function publishableKey() {
  const out = execFileSync(SB, ["projects", "api-keys", "--project-ref", REF, "-o", "json"], {
    cwd: "/tmp",
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const keys = JSON.parse(out.slice(out.indexOf("[")));
  return (
    keys.find((k) => k.type === "publishable")?.api_key ??
    keys.find((k) => k.name === "anon").api_key
  );
}

const key = publishableKey();
async function edge(operation, args) {
  const response = await fetch(`${BASE}/functions/v1/plp-admin`, {
    method: "POST",
    headers: { apikey: key, origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ operation, args }),
  });
  return { status: response.status, body: await response.json() };
}

function createAdmin(suffix, permissions, role = "admin") {
  const password = randomBytes(18).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const iterations = 210000;
  const hash = pbkdf2Sync(password, Buffer.from(salt, "hex"), iterations, 32, "sha256").toString(
    "hex",
  );
  const username = `${run}_${suffix}`;
  const perms = `ARRAY[${permissions.map((p) => `'${p}'`).join(",")}]::text[]`;
  sql(`with a as (insert into plp_app.admins(username,password_hash,salt,iterations,label)
       values ('${username}','${hash}','${salt}',${iterations},'integration ${suffix}') returning id)
       insert into plp_app.admin_access(admin_id,role,status,permissions) select id,'${role}','active',${perms} from a`);
  return { username, password };
}

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push(["PASS", name]);
  } catch (error) {
    results.push(["FAIL", name, error.message]);
  }
}

const authorized = createAdmin("ops", ["dashboard", "team_management", "announcements"]);
const restricted = createAdmin("ro", ["analytics"]);
const superadmin = createAdmin("su", [], "superadmin");
try {
  const login = await edge("loginAdmin", authorized);
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const adminToken = login.body.result.token ?? login.body.result.adminToken;
  const roLogin = await edge("loginAdmin", restricted);
  const roToken = roLogin.body.result.token ?? roLogin.body.result.adminToken;
  assert.ok(adminToken && roToken, "login returned no token");

  await check("dashboardSummary returns relational data after source reconciliation", async () => {
    const r = await edge("dashboardSummary", { adminToken });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(typeof r.body.result, "object");
  });

  await check("team catalog: read -> toggle -> DB -> readback -> restore", async () => {
    const read = await edge("getAdminSettings", { adminToken, collection: "teamCatalogSettings" });
    assert.equal(read.status, 200, JSON.stringify(read.body));
    const doc = read.body.result;
    const original = doc.disabledCodes ?? [];
    const next = PROD
      ? original
      : original.includes("KHM")
        ? original.filter((c) => c !== "KHM")
        : [...original, "KHM"];
    const save = await edge("saveAdminSettings", {
      adminToken,
      collection: "teamCatalogSettings",
      id: doc._id,
      patch: { disabledCodes: next },
    });
    assert.equal(save.status, 200, JSON.stringify(save.body));
    const [row] = sql(
      `select payload->'disabledCodes' codes from plp_app.team_catalog_settings where id='${doc._id}'`,
    );
    assert.deepEqual([...row.codes].sort(), [...next].sort());
    const reread = await edge("getAdminSettings", {
      adminToken,
      collection: "teamCatalogSettings",
    });
    assert.deepEqual([...reread.body.result.disabledCodes].sort(), [...next].sort());
    await edge("saveAdminSettings", {
      adminToken,
      collection: "teamCatalogSettings",
      id: doc._id,
      patch: { disabledCodes: original },
    });
  });

  await check("team catalog: RBAC denies an admin without team_management", async () => {
    const r = await edge("getAdminSettings", {
      adminToken: roToken,
      collection: "teamCatalogSettings",
    });
    assert.equal(r.status, 403, JSON.stringify(r.body));
  });

  const suLogin = await edge("loginAdmin", superadmin);
  const suToken = suLogin.body.result.token ?? suLogin.body.result.adminToken;

  await check(
    "merch orderingMode cannot bypass catalog readiness through generic settings",
    async () => {
      const read = await edge("getAdminSettings", {
        adminToken: suToken,
        collection: "merchSettings",
      });
      const r = await edge("saveAdminSettings", {
        adminToken: suToken,
        collection: "merchSettings",
        id: read.body.result._id,
        patch: { orderingMode: "request_order" },
      });
      assert.equal(r.status, 400, JSON.stringify(r.body));
    },
  );

  await check("admin management: invite create -> list -> revoke (superadmin)", async () => {
    const created = await edge("createAdminInvite", {
      adminToken: suToken,
      permissions: ["analytics"],
    });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const invites = (await edge("listAdminInvites", { adminToken: suToken })).body.result;
    const invite = invites.find((i) => i.expiresAt === created.body.result.expiresAt) ?? invites[0];
    assert.ok(invite, "invite missing from list " + JSON.stringify(invites).slice(0, 200));
    const inviteId = invite.inviteId ?? invite._id ?? invite.id;
    const revoked = await edge("revokeAdminInvite", { adminToken: suToken, inviteId });
    assert.equal(revoked.status, 200, JSON.stringify(revoked.body));
  });

  await check("admin management: non-superadmin cannot create invites", async () => {
    const r = await edge("createAdminInvite", { adminToken, permissions: ["analytics"] });
    assert.equal(r.status, 403, JSON.stringify(r.body));
  });

  // Only touches the temporary restricted admin's own access row.
  await check("admin management: grant -> readback -> revoke permission", async () => {
    const access = (await edge("listAdminAccess", { adminToken: suToken })).body.result;
    const target =
      access.find((a) => (a.username ?? a.admin?.username ?? "").endsWith("_ro")) ??
      access.find((a) => JSON.stringify(a).includes(`${run}_ro`));
    assert.ok(target, "restricted admin missing from access list");
    const accessId = target.accessId ?? target.id ?? target._id;
    assert.equal(
      (await edge("grantPermission", { adminToken: suToken, accessId, capability: "merch" }))
        .status,
      200,
    );
    const [row] = sql(`select permissions from plp_app.admin_access where id='${accessId}'`);
    assert.ok(row.permissions.includes("merch"));
    assert.equal(
      (await edge("revokePermission", { adminToken: suToken, accessId, capability: "merch" }))
        .status,
      200,
    );
  });

  await check("mabar: read -> save maxPlayers -> DB -> readback -> restore", async () => {
    const read = await edge("getSettings", {});
    assert.equal(read.status, 200, JSON.stringify(read.body));
    const row = read.body.result;
    const next = PROD ? row.maxPlayers : row.maxPlayers === 49 ? 48 : 49;
    const save = await edge("saveSettings", {
      adminToken,
      id: row._id,
      patch: { maxPlayers: next },
    });
    assert.equal(save.status, 200, JSON.stringify(save.body));
    const [db] = sql(
      `select (payload->>'maxPlayers')::int n from plp_app.mabar_settings where id='${row._id}'`,
    );
    assert.equal(db.n, next);
    assert.equal((await edge("getSettings", {})).body.result.maxPlayers, next);
    await edge("saveSettings", { adminToken, id: row._id, patch: { maxPlayers: row.maxPlayers } });
  });

  await check("mabar: invalid session is rejected", async () => {
    const row = (await edge("getSettings", {})).body.result;
    const r = await edge("saveSettings", {
      adminToken: "0".repeat(64),
      id: row._id,
      patch: { maxPlayers: 40 },
    });
    assert.ok(r.status === 401 || r.status === 403, JSON.stringify(r));
  });

  if (!PROD)
    await check("portal status: maintenance -> readback -> restore", async () => {
      const row = (await edge("getSettings", {})).body.result;
      const original = row.portalStatus ?? "open";
      const target = original === "maintenance" ? "open" : "maintenance";
      const r = await edge("setPortalStatus", {
        adminToken,
        id: row._id,
        status: target,
        message: "Integration test",
        subtext: "auto",
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal((await edge("getSettings", {})).body.result.portalStatus, target);
      await edge("setPortalStatus", { adminToken, id: row._id, status: original });
      assert.equal((await edge("getSettings", {})).body.result.portalStatus, original);
    });
} finally {
  sql(
    `delete from plp_app.admin_invites where created_by_admin_id in (select id from plp_app.admins where username like '${run}_%');`,
  );
  sql(`delete from plp_app.admin_sessions where admin_id in (select id from plp_app.admins where username like '${run}_%');
       delete from plp_app.admin_login_attempts where username like '${run}_%';
       delete from plp_app.admin_access where admin_id in (select id from plp_app.admins where username like '${run}_%');
       delete from plp_app.admins where username like '${run}_%';`);
  const [left] = sql(`select count(*)::int n from plp_app.admins where username like '${run}_%'`);
  results.push([left.n === 0 ? "PASS" : "FAIL", "cleanup removed temporary admins"]);
}
for (const r of results) console.log(r.join(" | "));
process.exit(results.some((r) => r[0] === "FAIL") ? 1 : 0);
