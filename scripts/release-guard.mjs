#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { inspectPublicArtifact } from "./check-public-artifact.mjs";
import {
  assertCleanWorktree,
  assertDeploymentIdentity,
  assertFeatureDependencyContract,
  assertPublicSourceContract,
  assertReleaseScope,
  assertSingleRootRoute,
} from "./release-guard-lib.mjs";

const cwd = process.cwd();
const contract = JSON.parse(readFileSync(resolve(cwd, "release-contract.json"), "utf8"));

function git(...args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

function read(path) {
  return readFileSync(resolve(cwd, path), "utf8");
}

try {
  const projectPath = resolve(cwd, ".vercel/project.json");
  if (!existsSync(projectPath)) throw new Error("FAIL CLOSED: .vercel/project.json is missing");
  const project = JSON.parse(readFileSync(projectPath, "utf8"));
  const remote = git("config", "--get", "remote.origin.url");
  const branch = git("branch", "--show-current");
  const status = git("status", "--porcelain=v1", "--untracked-files=all");
  assertDeploymentIdentity({ cwd, contract, remote, branch, project });
  assertCleanWorktree(status);

  const base = process.env.RELEASE_BASE_SHA || "HEAD^";
  const changedFiles = git("diff", "--name-only", `${base}..HEAD`).split("\n").filter(Boolean);
  const scope = process.env.RELEASE_SCOPE;
  const configChange = changedFiles.includes("vercel.json")
    ? {
        beforeConfig: JSON.parse(git("show", `${base}:vercel.json`)),
        afterConfig: JSON.parse(read("vercel.json")),
      }
    : undefined;
  assertReleaseScope(scope, changedFiles, configChange);

  const routeSource = read(contract.public.route);
  const componentSource = read(contract.public.component);
  const componentSources = (contract.public.componentSources ?? []).map(read);
  const stylesheet = [contract.public.stylesheet, ...(contract.public.stylesheetSources ?? [])]
    .map(read)
    .join("\n");
  const legacyPaths = contract.public.forbiddenPaths.filter((path) =>
    existsSync(resolve(cwd, path)),
  );
  assertPublicSourceContract({
    routeSource,
    componentSource,
    componentSources,
    stylesheet,
    legacyPaths,
  });
  assertSingleRootRoute({
    routeTreeSource: read("src/routeTree.gen.ts"),
    routeFiles: ["src/routes/index.tsx"],
    legacyPaths,
  });

  assertFeatureDependencyContract({
    registry: JSON.parse(read("docs/feature-dependency-registry.json")),
    read: (path) => read(path),
    exists: (path) => existsSync(resolve(cwd, path)),
  });

  inspectPublicArtifact();
  console.log(`✅ release:guard passed (${scope}; ${git("rev-parse", "HEAD")})`);
} catch (error) {
  console.error(
    `❌ release:guard failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}
