import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const manifest = JSON.parse(read("public/manifest.webmanifest"));
const css = read("src/styles/member/auth-onboarding.css");
const loader = read("src/components/PlpLoadingScreen.tsx");

describe("PLP PWA branding", () => {
  it("hands the native splash to an identical yellow in-app splash", () => {
    expect(manifest.background_color).toBe("#FFDE50");
    expect(css).toMatch(/\.plp-m-splash \{[^}]*background: #ffde50/i);
  });

  it("references only the v4 icons generated from the original logo", () => {
    const srcs = manifest.icons.map((i: { src: string }) => i.src);
    expect(srcs.every((s: string) => s.endsWith("-v4.png"))).toBe(true);
    expect(
      manifest.icons.filter((i: { purpose?: string }) => i.purpose === "maskable"),
    ).toHaveLength(2);
    expect(read("public/favicon.svg")).not.toContain("#1F3A5F"); // old navy text favicon
    expect(read("public/sw.js")).not.toMatch(/-v3\.png/);
  });

  it("keeps the boot splash logo-only and the loader calm and motion-safe", () => {
    const splash = loader.slice(loader.indexOf("export function PlpSplash"));
    expect(splash.slice(0, splash.indexOf("\n}\n"))).not.toMatch(/<h1|<p|animation/);
    expect(css).toMatch(
      /prefers-reduced-motion: reduce\)[\s\S]*plp-m-loading-dots > span \{\s*animation: none/,
    );
  });
});
