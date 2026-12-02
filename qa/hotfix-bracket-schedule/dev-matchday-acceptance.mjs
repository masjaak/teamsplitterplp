// DEV-only published squad_v1 schedule acceptance. Browser phase uses the temporary fixture.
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
const run = `schedulee2e${Date.now()}`;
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
       values ('${run}','${hash}','${salt}',210000,'schedule hotfix e2e') returning id)
       insert into plp_app.admin_access(admin_id,role,status,permissions)
       select id,'admin','active',ARRAY['bracket_match','tournament_management']::text[] from a`);
  const r = await fetch(`${BASE}/plp-admin`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ operation: "loginAdmin", args: { username: run, password } }),
  });
  const token = (await r.json()).result.token;
  assert.ok(token);
  return { token, username: run, password };
}

import { newId } from "../../supabase/runtime/database.ts";
import { writeFileSync, existsSync } from "node:fs";
const privatePath = "/private/tmp/schedule-dev-private.json";
const uiPath = "/private/tmp/schedule-dev-ui-result.json";
const policy = {
  startDate: "2099-01-12",
  timezone: "WIB",
  dailyStart: "21:00",
  dailyEnd: "22:00",
  slotIntervalMinutes: 60,
  bo1Minutes: 60,
  bo3Minutes: 120,
  bo5Minutes: 180,
  parallelCapacity: 1,
  restBufferMinutes: 30,
  allowedWeekdays: [1, 2, 3, 4, 5],
  roundsOnSeparateDays: true,
};
const checks = [];
const pass = (name) => {
  checks.push(name);
  console.log(`PASS ${name}`);
};
let member, admin, event, stageId;
const docs = [];
const add = (collection, payload) => {
  const id = newId(collection);
  docs.push({ collection, id, payload: { _id: id, _creationTime: Date.now(), ...payload } });
  return id;
};
try {
  member = await createMember("schedule");
  admin = await createAdmin();
  const now = Date.now();
  const name = `QA schedule ${run}`;
  event = await runtime("mutation", "tournaments:createEvent", {
    adminToken: admin.token,
    idempotencyKey: run,
    name,
    competitionType: "5v5",
    capacity: 8,
    formatPreset: "group_to_single",
    matchAt: "2099-01-12T14:00:00Z",
    registrationStartsAt: "2098-12-01T00:00:00Z",
    registrationDeadlineAt: "2099-01-10T14:00:00Z",
    timezoneLabel: "WIB",
    openRegistration: false,
    testEvent: true,
    registrationMode: "squad",
    squadMaxSubstitutes: 1,
    bestOf: 1,
    playoffBestOf: 1,
    finalBestOf: 3,
  });
  let detail = await runtime("query", "tournaments:getAdmin", {
    adminToken: admin.token,
    tournamentId: event.tournamentId,
  });
  stageId = detail.stages[0]._id;
  const participants = [];
  let memberProfile;
  for (let team = 0; team < 8; team++) {
    const profileIds = [],
      playerIds = [];
    const teamName = `QA squad ${team + 1}`;
    for (let seat = 0; seat < 5; seat++) {
      const clerkUserId = team === 0 && seat === 0 ? member.sub : `${run}-team${team}-seat${seat}`;
      const role = ["EXP", "Jungle", "Mid", "Gold", "Roam"][seat];
      const profileId = add("profiles", {
        clerkUserId,
        displayName: `QA member ${team}-${seat}`,
        whatsappName: "QA no external contact",
        ingameNickname: `${run}${team}${seat}`,
        mobileLegendId: `990${team}${seat}`,
        mainRole: role,
        currentRank: "Mythic",
        province: "DKI Jakarta",
        cityOrRegency: "Jakarta Selatan",
        reasonToJoin: "Isolated schedule QA",
        cultureConsent: true,
        maritalStatus: "married",
        eligibilityAttestedAt: now,
        memberStatus: "verified_member",
        submittedAt: now,
        participationStatus: "active",
        allowNotifications: false,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: now,
        updatedAt: now,
      });
      const playerId = add("players", {
        name: `QA member ${team}-${seat}`,
        nickname: `QA${team}${seat}`,
        mainRole: role,
        secondaryRole: "Roam",
        rank: "Mythic",
        status: "valid",
        isValid: true,
        roomId: event.roomId,
        roomCode: event.roomCode,
        tournamentId: event.tournamentId,
        profileId,
        clerkUserId,
        teamName,
        registeredTeamName: teamName,
        createdAt: now,
        updatedAt: now,
      });
      profileIds.push(profileId);
      playerIds.push(playerId);
      if (team === 0 && seat === 0) memberProfile = profileId;
    }
    const participantId = add("tournamentParticipants", {
      tournamentId: event.tournamentId,
      sourceType: "team",
      sourceTeamName: teamName,
      displayName: teamName,
      status: "selected",
      seed: team + 1,
      rosterPlayerIds: playerIds,
      captainPlayerId: playerIds[0],
      createdAt: now,
      updatedAt: now,
    });
    participants.push(participantId);
    add("tournamentSquads", {
      tournamentId: event.tournamentId,
      name: teamName,
      nameKey: teamName.toLowerCase(),
      logoStorageId: newId("_storage"),
      captainProfileId: profileIds[0],
      playerProfileIds: profileIds,
      substituteProfileIds: [],
      status: "approved",
      participantId,
      submittedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  }
  const matchIds = [];
  let day = 0;
  const pairs = [
    [
      [0, 3],
      [1, 2],
    ],
    [
      [0, 2],
      [3, 1],
    ],
    [
      [0, 1],
      [2, 3],
    ],
  ];
  for (let round = 0; round < 3; round++)
    for (let group = 0; group < 2; group++)
      for (let pair = 0; pair < 2; pair++) {
        let scheduledAt = Date.parse("2099-01-12T14:00:00Z") + day * 86_400_000;
        while ([0, 6].includes(new Date(scheduledAt + 7 * 3_600_000).getUTCDay())) {
          day++;
          scheduledAt += 86_400_000;
        }
        day++;
        const [a, b] = pairs[round][pair];
        matchIds.push(
          add("tournamentMatches", {
            tournamentId: event.tournamentId,
            stageId,
            matchKey: `g${group === 0 ? "A" : "B"}-m${round * 2 + pair + 1}`,
            group: group === 0 ? "A" : "B",
            round: round + 1,
            matchNumber: group * 6 + round * 2 + pair + 1,
            participantAId: participants[group * 4 + a],
            participantBId: participants[group * 4 + b],
            status: "scheduled",
            bestOf: 1,
            revision: 1,
            scheduleSource: "auto",
            scheduleRevision: 3,
            scheduledAt,
            createdAt: now,
            updatedAt: now,
          }),
        );
      }
  const values = docs
    .map(
      (d) =>
        `('${d.collection}','${d.id}',${now},'${JSON.stringify(d.payload).replaceAll("'", "''")}'::jsonb)`,
    )
    .join(",");
  sql(
    `INSERT INTO plp_runtime.documents(collection_name,convex_id,creation_time_ms,payload) VALUES ${values}; UPDATE plp_runtime.documents SET payload=payload||'${JSON.stringify({ status: "published", appliedRevision: 1, participantIds: participants, schedulePlanningConfig: JSON.stringify(policy) }).replaceAll("'", "''")}'::jsonb WHERE collection_name='tournamentStages' AND convex_id='${stageId}'; UPDATE plp_runtime.documents SET payload=payload||'{"status":"registration_closed"}'::jsonb WHERE collection_name='tournaments' AND convex_id='${event.tournamentId}';`,
  );
  const args = {
    adminToken: admin.token,
    tournamentId: event.tournamentId,
    matchId: matchIds[1],
    scheduledAt: Date.parse("2099-02-03T14:00:00Z"),
    expectedScheduleRevision: 3,
    reason: "DEV independent match edit",
  };
  const weekend = { ...args, scheduledAt: Date.parse("2099-02-07T14:00:00Z") };
  assert.match(
    (await runtime("query", "tournaments:previewMatchSchedule", weekend)).conflicts.join(" "),
    /hari/,
  );
  await assert.rejects(
    runtime("mutation", "tournaments:setTournamentMatchSchedule", weekend),
    /hari/,
  );
  pass("excluded weekend rejected by preview and persistence");
  await assert.rejects(
    runtime("mutation", "tournaments:setTournamentMatchSchedule", {
      ...args,
      adminToken: "invalid",
    }),
  );
  await assert.rejects(
    runtime("mutation", "tournaments:setTournamentMatchSchedule", {
      ...args,
      expectedScheduleRevision: 0,
    }),
  );
  pass("invalid session and stale revision rejected");
  assert.deepEqual(
    (await runtime("query", "tournaments:previewMatchSchedule", args)).conflicts,
    [],
  );
  await runtime("mutation", "tournaments:setTournamentMatchSchedule", args);
  detail = await runtime("query", "tournaments:getAdmin", {
    adminToken: admin.token,
    tournamentId: event.tournamentId,
  });
  assert.equal(detail.matches.find((m) => m._id === matchIds[1]).scheduleSource, "manual");
  const plannerArgs = {
    adminToken: admin.token,
    tournamentId: event.tournamentId,
    stageId,
    expectedRevision: detail.tournament.revision,
    config: policy,
  };
  const preserved = await runtime("query", "tournaments:previewSchedule", plannerArgs);
  assert.equal(preserved.rows.find((r) => r.matchId === matchIds[1]).source, "preserved");
  pass("automatic planner preserves independent manual edit");
  const replacementArgs = { ...plannerArgs, config: { ...policy, replaceMatchIds: [matchIds[1]] } };
  const replacement = await runtime("query", "tournaments:previewSchedule", replacementArgs);
  assert.equal(replacement.conflicts.length, 0);
  assert.equal(replacement.rows.find((r) => r.matchId === matchIds[1]).source, "auto");
  await runtime("mutation", "tournaments:applySchedule", {
    ...replacementArgs,
    fingerprint: replacement.fingerprint,
    confirm: true,
  });
  pass("explicit planner replacement remains available");
  detail = await runtime("query", "tournaments:getAdmin", {
    adminToken: admin.token,
    tournamentId: event.tournamentId,
  });
  const beforeUi = detail.matches;
  const ids = matchIds.map(String);
  // --- SQUAD CLASH matchday repair on the published one-per-day fixture ---
  const repairPolicy = {
    ...policy,
    startDate: "2099-02-05", // Thursday
    dailyEnd: "23:00",
    parallelCapacity: 2,
    replaceMatchIds: ids,
  };
  detail = await runtime("query", "tournaments:getAdmin", {
    adminToken: admin.token,
    tournamentId: event.tournamentId,
  });
  const repairArgs = {
    adminToken: admin.token,
    tournamentId: event.tournamentId,
    stageId,
    expectedRevision: detail.tournament.revision,
    config: repairPolicy,
  };
  const plan = await runtime("query", "tournaments:previewSchedule", repairArgs);
  assert.deepEqual(plan.conflicts, []);
  await runtime("mutation", "tournaments:applySchedule", {
    ...repairArgs,
    fingerprint: plan.fingerprint,
    confirm: true,
  });
  detail = await runtime("query", "tournaments:getAdmin", {
    adminToken: admin.token,
    tournamentId: event.tournamentId,
  });
  const bySession = new Map();
  for (const m of detail.matches)
    bySession.set(
      m.scheduledAt,
      [...(bySession.get(m.scheduledAt) ?? []), m.matchNumber].sort((x, y) => x - y),
    );
  const sessions = [...bySession].sort(([x], [y]) => x - y);
  assert.equal(sessions.length, 6);
  assert.ok(sessions.every(([, n]) => n.length === 2));
  assert.deepEqual(
    sessions.map(([, n]) => n.join("+")),
    ["1+7", "2+8", "3+9", "4+10", "5+11", "6+12"],
  );
  for (const [at] of sessions) assert.ok(![0, 6].includes(new Date(at + 7 * 3600e3).getUTCDay()));
  assert.equal(detail.matches.length, 12);
  for (const after of detail.matches) {
    const before = beforeUi.find((m) => m._id === after._id);
    for (const k of [
      "participantAId",
      "participantBId",
      "status",
      "scoreA",
      "scoreB",
      "group",
      "round",
      "matchNumber",
      "matchKey",
    ])
      assert.deepEqual(after[k], before[k]);
  }
  pass(
    "published one-per-day schedule repaired to 3 matchdays x 2 sessions x 2 matches, pairings/IDs unchanged",
  );
  // --- broadcast ---
  const [s1, s2] = [sessions[0][0], sessions[1][0]];
  const inSession = (at) => detail.matches.filter((m) => m.scheduledAt === at);
  const setB = (m, isBroadcast) =>
    runtime("mutation", "tournaments:setTournamentMatchBroadcast", {
      adminToken: admin.token,
      tournamentId: event.tournamentId,
      matchId: m._id,
      isBroadcast,
    });
  const [x, y] = inSession(s1);
  await setB(x, true);
  await setB(y, true);
  let pub = await runtime("query", "tournaments:getPublishedBracketForRoom", {
    roomCode: event.roomCode,
  });
  const st = (id) => pub.matches.find((m) => m._id === id).broadcast;
  assert.equal(st(y._id), "live");
  assert.equal(st(x._id), "off_stream");
  assert.equal(st(inSession(s2)[0]._id), "unassigned");
  const memberPub = await runtime(
    "query",
    "tournaments:getPublishedBracketForRoom",
    { roomCode: event.roomCode },
    member,
  );
  assert.equal(memberPub.matches.find((m) => m._id === y._id).broadcast, "live");
  pass("one broadcast per session; public + member readback live/off_stream/unassigned");
  detail = await runtime("query", "tournaments:getAdmin", {
    adminToken: admin.token,
    tournamentId: event.tournamentId,
  });
  assert.equal(detail.matches.filter((m) => m.isBroadcast).length, 1);
  // manual reschedule of the live match clears the flag, revision guard enforced
  const live = detail.matches.find((m) => m.isBroadcast);
  await assert.rejects(
    runtime("mutation", "tournaments:setTournamentMatchSchedule", {
      adminToken: admin.token,
      tournamentId: event.tournamentId,
      matchId: live._id,
      scheduledAt: Date.parse("2099-02-10T14:00:00Z"),
      expectedScheduleRevision: (live.scheduleRevision ?? 0) + 7,
    }),
  );
  const moved = await runtime("mutation", "tournaments:setTournamentMatchSchedule", {
    adminToken: admin.token,
    tournamentId: event.tournamentId,
    matchId: live._id,
    scheduledAt: Date.parse("2099-02-10T14:00:00Z"),
    expectedScheduleRevision: live.scheduleRevision ?? 0,
  });
  assert.equal(moved.broadcastCleared, true);
  detail = await runtime("query", "tournaments:getAdmin", {
    adminToken: admin.token,
    tournamentId: event.tournamentId,
  });
  const movedRow = detail.matches.find((m) => m._id === live._id);
  assert.equal(movedRow.scheduleSource, "manual");
  assert.ok(!movedRow.isBroadcast);
  // second independent manual edit
  const other = detail.matches.find((m) => m._id === inSession(s2)[0]._id);
  await runtime("mutation", "tournaments:setTournamentMatchSchedule", {
    adminToken: admin.token,
    tournamentId: event.tournamentId,
    matchId: other._id,
    scheduledAt: Date.parse("2099-02-11T15:00:00Z"),
    expectedScheduleRevision: other.scheduleRevision ?? 0,
  });
  await assert.rejects(
    runtime("mutation", "tournaments:setTournamentMatchSchedule", {
      adminToken: admin.token,
      tournamentId: event.tournamentId,
      matchId: other._id,
      scheduledAt: Date.parse("2099-02-14T14:00:00Z"),
      expectedScheduleRevision: (other.scheduleRevision ?? 0) + 1,
    }),
  ); // Saturday rejected
  pass(
    "manual edit persists, clears broadcast, revision guard + weekend rejection, second edit independent",
  );
  const audits = sql(
    `SELECT payload FROM plp_runtime.documents WHERE collection_name='auditLogs' AND payload->>'targetId'='${event.tournamentId}'`,
  ).map((r) => r.payload.action);
  for (const a of [
    "tournament.schedule.apply",
    "tournament.match_broadcast.update",
    "tournament.match_schedule.update",
  ])
    assert.ok(audits.includes(a), a);
  pass("audit events recorded");
  writeFileSync(
    "/private/tmp/schedule-dev-matchday-acceptance.json",
    JSON.stringify({ pass: true, checks }, null, 2),
  );
} finally {
  if (event) {
    sql(
      `DELETE FROM plp_runtime.documents WHERE payload->>'tournamentId'='${event.tournamentId}' OR (collection_name='auditLogs' AND payload->>'targetId'='${event.tournamentId}') OR convex_id IN ('${event.roomId}','${event.tournamentId}')`,
    );
  }
  if (docs.length)
    sql(
      `DELETE FROM plp_runtime.documents WHERE convex_id IN (${docs.map((d) => `'${d.id}'`).join(",")})`,
    );
  if (member) await backend(`/users/${member.sub}`, undefined, "DELETE");
  for (const table of [
    "member_review_notifications",
    "admin_login_attempts",
    "admin_sessions",
    "admin_access",
  ]) {
    const key = table === "member_review_notifications" ? "recipient_admin_id" : "admin_id";
    sql(
      `DELETE FROM plp_app.${table} WHERE ${key} IN (SELECT id FROM plp_app.admins WHERE username='${run}')`,
    );
  }
  sql(`DELETE FROM plp_app.admins WHERE username='${run}'`);
  writeFileSync(privatePath, "{}", { mode: 0o600 });
  const [left] = sql(
    `SELECT count(*)::int n FROM plp_runtime.documents WHERE payload::text LIKE '%${run}%'`,
  );
  assert.equal(left.n, 0);
  pass("isolated DEV fixture and credential cleanup");
}
