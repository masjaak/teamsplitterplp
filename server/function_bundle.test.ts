import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Vercel compiles each function file to .js on its own; a kept ".ts" specifier crashes the
// deployed function with ERR_MODULE_NOT_FOUND (production incident 2026-12-06).
describe("Vercel function bundle", () => {
  const { config } = ts.readConfigFile("tsconfig.json", ts.sys.readFile);
  const { options } = ts.convertCompilerOptionsFromJson(config.compilerOptions, ".");

  for (const file of [
    "api/plp-runtime.ts",
    "api/plp-scheduler.ts",
    "server/neon_runtime.ts",
    "supabase/runtime/request_handler.ts",
  ]) {
    it(`emits .js relative imports for ${file}`, () => {
      const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
        compilerOptions: { ...options, noEmit: false },
        fileName: file,
      });
      const relative = [...outputText.matchAll(/from\s+["'](\.{1,2}\/[^"']+)["']/g)].map((m) => m[1]);
      expect(relative.length).toBeGreaterThan(0);
      expect(relative.filter((specifier) => specifier.endsWith(".ts"))).toEqual([]);
    });
  }
});

describe("Neon runtime bundle", () => {
  it("is built by the production build and loads in Node without extensionless imports", async () => {
    const { execFileSync } = await import("node:child_process");
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(pkg.scripts.build).toMatch(/^node scripts\/runtime\/build-neon\.mjs && /);
    expect(readFileSync("api/plp-runtime.ts", "utf8")).toContain('import("../server/neon_runtime.bundle.mjs")');
    execFileSync(process.execPath, ["scripts/runtime/build-neon.mjs"], { stdio: "pipe" });
    const bundle = await import(/* @vite-ignore */ `${process.cwd()}/server/neon_runtime.bundle.mjs?${Date.now()}`);
    expect(typeof bundle.getNeonRuntime).toBe("function");
  }, 120_000);
});
