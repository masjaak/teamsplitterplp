import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const vercelConfig = JSON.parse(readFileSync(resolve(ROOT, "vercel.json"), "utf8")) as {
  redirects?: Array<{
    source: string;
    destination: string;
    permanent: boolean;
    has: Array<{ type: string; value: string }>;
  }>;
};
const redirect = vercelConfig.redirects?.[0];

function applyCanonicalRedirect(host: string, pathname: string, search = "") {
  if (!redirect?.has.some((condition) => condition.type === "host" && condition.value === host)) {
    return null;
  }
  return `${redirect.destination.replace(":path*", pathname.slice(1))}${search}`;
}

describe("canonical production host", () => {
  it("redirects www at the edge before the SPA rewrite", () => {
    expect(redirect).toEqual({
      source: "/:path*",
      has: [{ type: "host", value: "www.pakloginpak.web.id" }],
      destination: "https://pakloginpak.web.id/:path*",
      permanent: true,
    });
  });

  it.each([
    ["/", "https://pakloginpak.web.id/"],
    ["/sign-in", "https://pakloginpak.web.id/sign-in"],
    ["/sign-up", "https://pakloginpak.web.id/sign-up"],
    ["/profile", "https://pakloginpak.web.id/profile"],
  ])("preserves path %s", (pathname, expected) => {
    expect(applyCanonicalRedirect("www.pakloginpak.web.id", pathname)).toBe(expected);
  });

  it("preserves the query string", () => {
    expect(
      applyCanonicalRedirect(
        "www.pakloginpak.web.id",
        "/sign-in",
        "?redirectTo=/home&source=test",
      ),
    ).toBe("https://pakloginpak.web.id/sign-in?redirectTo=/home&source=test");
  });

  it("does not redirect apex or loop", () => {
    expect(applyCanonicalRedirect("pakloginpak.web.id", "/sign-in")).toBeNull();
    expect(applyCanonicalRedirect("pakloginpak.web.id", "/")).toBeNull();
  });

  it("does not defer canonicalization to Clerk application code", () => {
    const rootSource = readFileSync(resolve(ROOT, "src/routes/__root.tsx"), "utf8");
    expect(redirect?.has[0]?.type).toBe("host");
    expect(rootSource).not.toContain("window.location.hostname");
    expect(rootSource).not.toContain("www.pakloginpak.web.id");
  });
});
