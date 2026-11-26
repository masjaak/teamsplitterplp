import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sw = readFileSync("public/sw.js", "utf8");

describe("service worker hashed-asset cache", () => {
  it("never stores an HTML response under a hashed asset URL", () => {
    const cacheFirst = sw.slice(sw.indexOf("async function cacheFirst"), sw.indexOf("async function navigationNetworkOnly"));
    expect(cacheFirst).toContain("!isHtmlResponse(fresh)");
  });
  it("uses a new cache version so caches poisoned by HTML-as-JS are purged on activate", () => {
    expect(sw).toContain('CACHE_VERSION = "v2026-11-27-asset-html-guard"');
    expect(sw).toMatch(/k\.startsWith\("plp-"\) && k !== CACHE_NAME/);
  });
});
