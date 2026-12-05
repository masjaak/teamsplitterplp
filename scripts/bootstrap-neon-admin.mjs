#!/usr/bin/env node
import { randomBytes, pbkdf2Sync } from "node:crypto";
import postgres from "postgres";
import { ensureNeonRuntimeSchema } from "../supabase/runtime/neon_schema.ts";
import { newId } from "../supabase/runtime/database.ts";

const url = process.env.RUNTIME_DATABASE_URL;
const username = process.env.NEON_BOOTSTRAP_ADMIN_USERNAME?.trim();
const password = process.env.NEON_BOOTSTRAP_ADMIN_PASSWORD;
if (!url || !username || !password) {
  throw new Error("Set RUNTIME_DATABASE_URL, NEON_BOOTSTRAP_ADMIN_USERNAME, and NEON_BOOTSTRAP_ADMIN_PASSWORD.");
}
const db = postgres(url, { max: 1, idle_timeout: 5, connect_timeout: 5, max_lifetime: 60, prepare: false, ssl: "require" });
try {
  await ensureNeonRuntimeSchema(db);
  const [existing] = await db.unsafe("SELECT count(*)::int AS count FROM plp_app.admins");
  if (Number(existing.count) !== 0) throw new Error("Neon Admin bootstrap is only allowed while no Admin accounts exist.");
  const id = newId("admins");
  const accessId = newId("adminAccess");
  const salt = randomBytes(16).toString("hex");
  const iterations = 600_000;
  const passwordHash = pbkdf2Sync(password, Buffer.from(salt, "hex"), iterations, 32, "sha256").toString("hex");
  const now = Date.now();
  await db.begin("isolation level serializable", async (tx) => {
    const [count] = await tx.unsafe("SELECT count(*)::int AS count FROM plp_app.admins");
    if (Number(count.count) !== 0) throw new Error("An Admin account was created concurrently; no bootstrap account was added.");
    await tx.unsafe(
      "INSERT INTO plp_app.admins (id,username,password_hash,salt,iterations,label,created_at_ms) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [id, username, passwordHash, salt, iterations, "Neon bootstrap superadmin", now],
    );
    await tx.unsafe(
      "INSERT INTO plp_app.admin_access (id,admin_id,role,status,permissions,created_at_ms,updated_at_ms) VALUES ($1,$2,'superadmin','active','{}',$3,$3)",
      [accessId, id, now],
    );
  });
  console.log("Created the initial Neon superadmin.");
} finally {
  await db.end();
}
