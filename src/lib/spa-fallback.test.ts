import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const viteConfig = readFileSync(resolve(ROOT, "vite.config.ts"), "utf8");
const vercelConfig = JSON.parse(readFileSync(resolve(ROOT, "vercel.json"), "utf8")) as {
  rewrites: Array<{ source: string; destination: string }>;
};

describe("production SPA fallback", () => {
  it("uses TanStack's client-only shell for every Vercel fallback rewrite", () => {
    expect(viteConfig).toContain("spa: {\n      enabled: true");
    expect(viteConfig).not.toContain('outputPath: "/index"');
    expect(vercelConfig.rewrites).toHaveLength(1);
    expect(vercelConfig.rewrites[0]).toEqual({ source: "/(.*)", destination: "/_shell.html" });
  });
});
