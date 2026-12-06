#!/usr/bin/env node
import postgres from "postgres";
import { bootstrapNeonAdmin } from "./bootstrap-neon-admin-lib.mjs";

const url = process.env.RUNTIME_DATABASE_URL;
const username = process.env.NEON_BOOTSTRAP_ADMIN_USERNAME;
const password = process.env.NEON_BOOTSTRAP_ADMIN_PASSWORD;
if (!url || !username || !password) {
  throw new Error(
    "Set RUNTIME_DATABASE_URL, NEON_BOOTSTRAP_ADMIN_USERNAME, and NEON_BOOTSTRAP_ADMIN_PASSWORD.",
  );
}
const db = postgres(url, {
  max: 1,
  idle_timeout: 5,
  connect_timeout: 5,
  max_lifetime: 60,
  prepare: false,
  ssl: "require",
});
try {
  await bootstrapNeonAdmin(db, username, password);
  console.log("Created the initial Neon superadmin.");
} finally {
  await db.end();
}
