#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { assertArtifactContract } from "./release-guard-lib.mjs";

const root = resolve(process.cwd(), "dist/client");
const contract = JSON.parse(readFileSync(resolve(process.cwd(), "release-contract.json"), "utf8"));

function filesUnder(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });
}

export function inspectPublicArtifact(directory = root) {
  const files = filesUnder(directory).filter((file) => /\.(?:html|css|js)$/.test(file));
  const indexPath = join(directory, "index.html");
  if (!existsSync(indexPath)) {
    throw new Error("FAIL CLOSED: dist/client/index.html is missing; the production root is not prerendered");
  }
  const indexHtml = readFileSync(indexPath, "utf8");
  const artifactText = files.map((file) => readFileSync(file, "utf8")).join("\n");
  assertArtifactContract({ indexHtml, artifactText, contract });
  return { files, indexHtml };
}

if (process.argv[1]?.endsWith("check-public-artifact.mjs")) {
  try {
    const result = inspectPublicArtifact();
    console.log(`✅ public artifact contract passed (${result.files.length} files)`);
  } catch (error) {
    console.error(`❌ public artifact contract failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
