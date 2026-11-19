import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { randomBytes } from "node:crypto";

export const DEV_ADMIN_URL = "https://rlbyswuwtbhssbicgeao.supabase.co/functions/v1/plp-admin";

export async function verifyAdminDevRuntime({
  username,
  password,
  endpoint = DEV_ADMIN_URL,
  fetchImpl = fetch,
}) {
  assert.equal(endpoint, DEV_ADMIN_URL, "Only the isolated PLP DEV backend is allowed");
  assert.match(username, /^migration-e2e-[a-f0-9]{16}$/);
  assert.equal(typeof password, "string");
  let checks = 0;
  const call = async (operation, args, expectedStatus = 200, origin) => {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) },
      body: JSON.stringify({ operation, args }),
      signal: AbortSignal.timeout(30000),
    });
    assert.ok(
      (Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus]).includes(response.status),
      `Unexpected status ${response.status} for ${operation}`,
    );
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    checks++;
    return { ...(await response.json()), status: response.status };
  };
  await call("_getAdminByUsername", {}, 400);
  await call("getCurrentAdmin", { adminToken: "invalid" }, 403, "https://evil.example");
  assert.equal((await call("getCurrentAdmin", { adminToken: "invalid" })).result, null);
  await call("loginAdmin", { username, password: `${password}-wrong` }, 401);
  const login = await call("loginAdmin", { username: ` ${username.toUpperCase()} `, password });
  assert.match(login.result.token, /^[a-f0-9]{64}$/);
  const adminToken = login.result.token;
  const childTokens = [];
  const createdInviteExpiries = [];
  let settingsBefore;
  try {
    const self = await call("getCurrentAdmin", { adminToken });
    assert.equal(self.result.username, username);
    assert.deepEqual(Object.keys(self.result).sort(), ["_id", "label", "username"]);
    const access = await call("getCurrentAdminAccess", { adminToken });
    assert.equal(access.result.status, "active");
    assert.deepEqual(access.result.permissions, ["member_review"]);
    assert.equal(access.result.role, "superadmin");
    settingsBefore = (await call("getSettings", {})).result;
    assert.ok(settingsBefore?._id);
    const settingsId = settingsBefore._id;
    const defaults = await Promise.all([
      call("ensureDefaultSettings", {}),
      call("ensureDefaultSettings", {}),
    ]);
    assert.ok(defaults.every((d) => d.result === settingsId));
    await call(
      "saveSettings",
      { adminToken: "invalid", id: settingsId, patch: { maxPlayers: 55 } },
      403,
    );
    await call("saveSettings", {
      adminToken,
      id: settingsId,
      patch: { maxPlayers: 55, closedMessage: "  Migration fixture  " },
    });
    const changedSettings = (await call("getSettings", {})).result;
    assert.equal(changedSettings.maxPlayers, 55);
    assert.equal(changedSettings.closedMessage, "Migration fixture");
    await call("closeRegistration", { adminToken, id: settingsId });
    assert.equal((await call("getSettings", {})).result.registrationStatus, "Closed");
    await call("openRegistration", { adminToken, id: settingsId });
    assert.equal((await call("getSettings", {})).result.registrationStatus, "Open");
    await call("setPortalStatus", {
      adminToken,
      id: settingsId,
      status: " MAINTENANCE ",
      message: "Migration fixture",
    });
    assert.equal((await call("getSettings", {})).result.portalStatus, "maintenance");
    await call("setPortalStatus", { adminToken, id: settingsId, status: "open" });
    assert.ok(!("portalMessage" in (await call("getSettings", {})).result));
    assert.ok(
      (await call("listAdmins", { adminToken })).result.some((a) => a._id === self.result._id),
    );
    const ownAccess = (await call("listAdminAccess", { adminToken })).result.find(
      (a) => a.adminId === self.result._id,
    );
    await call("disableAdmin", { adminToken, accessId: ownAccess.accessId }, 403);
    await call("deleteAdmin", { adminToken, id: self.result._id }, 403);
    const invitation = (
      await call("createAdminInvite", {
        adminToken,
        permissions: ["member_review"],
        expiresInDays: 1,
      })
    ).result;
    createdInviteExpiries.push(invitation.expiresAt);
    assert.match(invitation.code, /^PLP-(?:[A-Z0-9]{4}-){3}[A-Z0-9]{4}$/);
    const invitedUsername = `${username}-invited`;
    const invitedPassword = `${password}-invited`;
    await call("registerAdminWithInvite", {
      inviteCode: invitation.code,
      username: invitedUsername,
      label: "Migration invite fixture",
      password: invitedPassword,
    });
    await call(
      "registerAdminWithInvite",
      { inviteCode: invitation.code, username: `${username}-replay`, password: invitedPassword },
      400,
    );
    const memberToken = (
      await call("loginAdmin", { username: invitedUsername, password: invitedPassword })
    ).result.token;
    childTokens.push(memberToken);
    await call("listAdmins", { adminToken: memberToken }, 403);
    const memberAccess = (await call("listAdminAccess", { adminToken })).result.find(
      (a) => a.username === invitedUsername,
    );
    assert.ok(memberAccess?.accessId);
    await call("grantPermission", {
      adminToken,
      accessId: memberAccess.accessId,
      capability: "analytics",
    });
    assert.ok(
      (
        await call("getCurrentAdminAccess", { adminToken: memberToken })
      ).result.permissions.includes("analytics"),
    );
    await call("revokePermission", {
      adminToken,
      accessId: memberAccess.accessId,
      capability: "analytics",
    });
    assert.ok(
      !(
        await call("getCurrentAdminAccess", { adminToken: memberToken })
      ).result.permissions.includes("analytics"),
    );
    await call("updateMyAdminProfile", {
      adminToken: memberToken,
      username: invitedUsername,
      displayName: "Updated migration fixture",
    });
    assert.equal(
      (await call("getCurrentAdmin", { adminToken: memberToken })).result.label,
      "Updated migration fixture",
    );
    await call("disableAdmin", { adminToken, accessId: memberAccess.accessId });
    assert.equal((await call("getCurrentAdmin", { adminToken: memberToken })).result, null);
    await call("activateAdmin", { adminToken, accessId: memberAccess.accessId });
    const otherToken = (
      await call("loginAdmin", { username: invitedUsername, password: invitedPassword })
    ).result.token;
    childTokens.push(otherToken);
    await call("changeMyAdminPassword", {
      adminToken: memberToken,
      currentPassword: invitedPassword,
      newPassword: `${invitedPassword}-changed`,
    });
    assert.equal((await call("getCurrentAdmin", { adminToken: otherToken })).result, null);
    assert.ok((await call("getCurrentAdmin", { adminToken: memberToken })).result);
    await call("loginAdmin", { username: invitedUsername, password: invitedPassword }, 401);
    const changedLogin = (
      await call("loginAdmin", {
        username: invitedUsername,
        password: `${invitedPassword}-changed`,
      })
    ).result;
    childTokens.push(changedLogin.token);
    await call("revokeAdminSession", { token: changedLogin.token });
    const unused = (await call("createAdminInvite", { adminToken, permissions: [] })).result;
    createdInviteExpiries.push(unused.expiresAt);
    const invites = (await call("listAdminInvites", { adminToken })).result;
    const unusedRow = invites.find(
      (i) => i.status === "active" && i.expiresAt === unused.expiresAt,
    );
    assert.ok(unusedRow);
    assert.ok(invites.every((i) => !("codeHash" in i) && !("code" in i)));
    await call("revokeAdminInvite", { adminToken, inviteId: unusedRow._id });
    await call(
      "registerAdminWithInvite",
      { inviteCode: unused.code, username: `${username}-revoked`, password: invitedPassword },
      400,
    );
    await call("deleteAdmin", { adminToken, id: memberAccess.adminId });
    assert.equal((await call("getCurrentAdmin", { adminToken: memberToken })).result, null);

    const raceInvite = (await call("createAdminInvite", { adminToken, permissions: [] })).result;
    createdInviteExpiries.push(raceInvite.expiresAt);
    const race = await Promise.all(
      ["race-a", "race-b"].map((suffix) =>
        call(
          "registerAdminWithInvite",
          {
            username: `${username}-${suffix}`,
            password: invitedPassword,
            inviteCode: raceInvite.code,
          },
          [200, 400],
        ),
      ),
    );
    assert.equal(
      race.filter((r) => r.status === 200).length,
      1,
      "One invitation must create exactly one account under concurrency",
    );
    const unknownUsername = `${username}-${randomBytes(4).toString("hex")}`;
    const attempts = await Promise.all(
      Array.from({ length: 12 }, () =>
        call(
          "loginAdmin",
          { username: unknownUsername, password: "invalid-fixture-password" },
          [401, 429],
        ),
      ),
    );
    assert.equal(
      attempts.filter((r) => r.status === 401).length,
      10,
      "Exactly ten concurrent attempts may hash",
    );
    assert.equal(
      attempts.filter((r) => r.status === 429).length,
      2,
      "Excess concurrent attempts must be rejected",
    );
  } finally {
    try {
      if (settingsBefore) {
        const patch = Object.fromEntries(
          [
            "registrationStatus",
            "maxPlayers",
            "registrationDeadline",
            "matchTime",
            "closedMessage",
          ].map((k) => [k, settingsBefore[k]]),
        );
        await call("saveSettings", { adminToken, id: settingsBefore._id, patch });
        await call("setPortalStatus", {
          adminToken,
          id: settingsBefore._id,
          status: settingsBefore.portalStatus ?? "open",
          ...(settingsBefore.portalMessage === undefined
            ? {}
            : { message: settingsBefore.portalMessage }),
          ...(settingsBefore.portalSubtext === undefined
            ? {}
            : { subtext: settingsBefore.portalSubtext }),
        });
      }
      for (const token of childTokens) await call("revokeAdminSession", { token });
      const accounts = (await call("listAdmins", { adminToken })).result;
      for (const child of accounts.filter((a) => a.username.startsWith(`${username}-`))) {
        await call("deleteAdmin", { adminToken, id: child._id });
      }
      const invites = (await call("listAdminInvites", { adminToken })).result;
      for (const invite of invites.filter(
        (i) => i.status === "active" && createdInviteExpiries.includes(i.expiresAt),
      )) {
        await call("revokeAdminInvite", { adminToken, inviteId: invite._id });
      }
    } finally {
      await call("revokeAdminSession", { token: adminToken });
    }
  }
  assert.equal((await call("getCurrentAdmin", { adminToken })).result, null);
  return {
    status: "PASS",
    environment: "Supabase DEV",
    checks,
    fixtureOnly: true,
    outboundEffects: 0,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    assert.ok(process.env.PLP_ADMIN_FIXTURE_FILE, "Private fixture file required");
    const fixture = JSON.parse(await readFile(process.env.PLP_ADMIN_FIXTURE_FILE, "utf8"));
    console.log(JSON.stringify(await verifyAdminDevRuntime(fixture)));
  } catch (error) {
    console.error(
      JSON.stringify({
        status: "FAIL",
        code: error.cause?.code ?? error.code ?? error.name,
        expectedStatus: typeof error.expected === "number" ? error.expected : undefined,
        actualStatus: typeof error.actual === "number" ? error.actual : undefined,
      }),
    );
    process.exitCode = 1;
  }
}
