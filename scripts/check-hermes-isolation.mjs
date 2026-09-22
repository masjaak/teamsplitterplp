#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const target = resolve(process.cwd(), "src/routes/admin_.hermes.tsx");
const original = readFileSync(target, "utf8");

function run(command, args) {
  const result = spawnSync(command, args, { cwd: process.cwd(), stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed`);
}

try {
  writeFileSync(target, `${original}\n// release guard Hermes-only fixture mutation\n`);
  run("npm", ["run", "build:production"]);
  run("npm", ["run", "check:public-artifact"]);
  run("npm", ["run", "check:public-visual"]);
  console.log("✅ Hermes-only build and desktop/mobile visual isolation passed");
} finally {
  writeFileSync(target, original);
}
