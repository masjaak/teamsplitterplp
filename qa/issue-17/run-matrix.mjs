import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const url = process.argv[2] ?? "http://127.0.0.1:5189/";
const root = resolve(process.argv[3] ?? "qa/issue-17/matrix");
const authFile = process.argv[4];
const results = [];
mkdirSync(root, { recursive: true });
for (const engine of ["chromium", "webkit", "firefox"]) {
  for (const scenario of ["cold", "warm", "delayed", "slow", "short", "mobile", "reduced", "motion-toggle", "failure"]) {
    const directory = resolve(root, `${engine}-${scenario}`);
    const result = spawnSync(process.execPath, ["qa/issue-17/motion-audit.mjs", url, engine, scenario, directory, "--verify"], {
      cwd: process.cwd(), encoding: "utf8", timeout: 150_000, maxBuffer: 10 * 1024 * 1024,
      env: authFile ? { ...process.env, PLP_QA_PREVIEW_AUTH_FILE: authFile } : process.env,
    });
    writeFileSync(`${root}/${engine}-${scenario}.log`, result.stdout + result.stderr);
    const auditPath = resolve(directory, "audit.json");
    const limitations = existsSync(auditPath) ? JSON.parse(readFileSync(auditPath)).platformLimitations : [];
    results.push({ engine, scenario, status: result.status, error: result.error?.message, platformLimitations: limitations });
    writeFileSync(`${root}/results.json`, JSON.stringify(results, null, 2));
    console.log(`${result.status === 0 ? "PASS" : "FAIL"} ${engine} ${scenario}`);
    assert.equal(result.status, 0, `${engine} ${scenario}: see ${directory}.log`);
  }
}
