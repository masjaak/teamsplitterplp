// Pins the public-SEO contract: sitemap lists only public routes and
// never private/app/admin routes; robots disallows the private areas.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "..", "..");
const sitemap = readFileSync(resolve(root, "public/sitemap.xml"), "utf-8");
const robots = readFileSync(resolve(root, "public/robots.txt"), "utf-8");

const PUBLIC_ROUTES = ["/", "/about", "/upcoming-event", "/distribution-map", "/turnamen", "/faq"];
const PRIVATE_ROUTES = [
  "/admin",
  "/dashboard",
  "/auth",
  "/home",
  "/members",
  "/map",
  "/profile",
  "/history",
  "/complete-profile",
  "/sign-in",
  "/sign-up",
  "/internal",
  "/member",
];

describe("sitemap.xml", () => {
  it("includes every public route", () => {
    for (const r of PUBLIC_ROUTES) {
      const loc =
        r === "/" ? "https://www.pakloginpak.web.id/" : `https://www.pakloginpak.web.id${r}`;
      expect(sitemap).toContain(`<loc>${loc}</loc>`);
    }
  });

  it("never lists private/app/admin routes", () => {
    for (const r of PRIVATE_ROUTES) {
      expect(sitemap).not.toContain(`<loc>https://www.pakloginpak.web.id${r}</loc>`);
    }
  });
});

describe("robots.txt", () => {
  it("disallows private/app/admin areas and references the sitemap", () => {
    for (const r of PRIVATE_ROUTES) {
      expect(robots).toContain(`Disallow: ${r}`);
    }
    expect(robots).toContain("Sitemap: https://www.pakloginpak.web.id/sitemap.xml");
  });
});
