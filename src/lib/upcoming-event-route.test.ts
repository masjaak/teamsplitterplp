import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const routePath = resolve(ROOT, "src/routes/upcoming-event.tsx");
const routeSrc = readFileSync(routePath, "utf-8");
const authViewSrc = readFileSync(resolve(ROOT, "src/lib/auth-view.ts"), "utf-8");
const navSrc = readFileSync(resolve(ROOT, "src/features/landing/publicNav.ts"), "utf-8");
const sitemap = readFileSync(resolve(ROOT, "public/sitemap.xml"), "utf-8");

describe("/upcoming-event route", () => {
  it("route file exists and is registered in the route tree", () => {
    expect(existsSync(routePath)).toBe(true);
    const tree = readFileSync(resolve(ROOT, "src/routeTree.gen.ts"), "utf-8");
    expect(tree).toContain("upcoming-event");
  });

  it("is treated as a public marketing route without Clerk gate", () => {
    expect(authViewSrc).toContain('"/upcoming-event"');
  });

  it("exposes the expected metadata copy", () => {
    expect(routeSrc).toContain("Upcoming Event Pak Login Pak — Charity Match & Perang Bintang");
    expect(routeSrc).toContain("Charity Match bersama Tim ANOMALI");
    expect(routeSrc).toContain("Season 1 dan Season 2");
  });

  it("stays out of the public marketing nav while remaining crawlable", () => {
    expect(navSrc).not.toContain('label: "Upcoming Event"');
    expect(navSrc).not.toContain('to: "/upcoming-event"');
    expect(sitemap).toContain("<loc>https://www.pakloginpak.web.id/upcoming-event</loc>");
  });
});
