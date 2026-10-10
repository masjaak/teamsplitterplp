import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const config = JSON.parse(readFileSync("vercel.json", "utf8"));
const csp = config.headers[0].headers.find(
  (h: { key: string }) => h.key === "Content-Security-Policy",
).value as string;
const directives = new Map(
  csp.split(";").map((part) => {
    const [name, ...sources] = part.trim().split(/\s+/);
    return [name, sources];
  }),
);

describe("production Cloudflare Analytics CSP", () => {
  it("allows the observed injected script and its exact beacon origin", () => {
    expect(directives.get("script-src")).toContain("https://static.cloudflareinsights.com");
    expect(directives.get("connect-src")).toContain("https://cloudflareinsights.com");
  });
  it("retains security and authentication restrictions", () => {
    expect(directives.get("default-src")).toEqual(["'self'"]);
    expect(directives.get("object-src")).toEqual(["'none'"]);
    expect(directives.get("frame-ancestors")).toEqual(["'none'"]);
    expect(directives.get("script-src")).toContain("https://clerk.pakloginpak.web.id");
    expect(directives.get("connect-src")).toContain("https://*.convex.cloud");
    expect(csp).not.toMatch(/https:\/\/\*\.cloudflareinsights\.com/);
  });
});
