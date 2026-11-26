import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const viteConfig = readFileSync(resolve(ROOT, "vite.config.ts"), "utf8");
const startConfig = readFileSync(resolve(ROOT, "src/start.ts"), "utf8");
const clientPath = resolve(ROOT, "src/client.tsx");
const clientEntry = existsSync(clientPath) ? readFileSync(clientPath, "utf8") : "";
const shellRoutePath = resolve(ROOT, "src/routes/spa-shell.tsx");
const vercelConfig = JSON.parse(readFileSync(resolve(ROOT, "vercel.json"), "utf8")) as {
  rewrites: Array<{ source: string; destination: string }>;
};

describe("production SPA fallback", () => {
  it("uses TanStack's client-only shell for every Vercel fallback rewrite", () => {
    expect(viteConfig).toContain("spa: {\n      enabled: true");
    expect(viteConfig).toContain('maskPath: "/spa-shell"');
    expect(viteConfig).toContain('outputPath: "/index.html"');
    expect(existsSync(shellRoutePath)).toBe(true);
    expect(vercelConfig.rewrites).toContainEqual({ source: "/", destination: "/index.html" });
    // Missing hashed assets must 404, never fall back to HTML (stale chunks would load the shell as JS).
    expect(vercelConfig.rewrites).toContainEqual({ source: "/((?!assets/).*)", destination: "/_shell.html" });
    expect(vercelConfig.rewrites).not.toContainEqual({ source: "/(.*)", destination: "/_shell.html" });
  });

  it("keeps TanStack's standard SPA hydration for the masked shell", () => {
    expect(startConfig).not.toContain("defaultSsr: false");
    expect(clientEntry).toBe("");
  });
});
