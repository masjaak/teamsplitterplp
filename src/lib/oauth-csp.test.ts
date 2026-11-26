import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const vercelConfig = JSON.parse(readFileSync(resolve(ROOT, "vercel.json"), "utf-8")) as {
  headers: Array<{ headers: Array<{ key: string; value: string }> }>;
};

const csp =
  vercelConfig.headers[0]?.headers.find((header) => header.key === "Content-Security-Policy")
    ?.value ?? "";

function directive(name: string): string {
  return (
    csp
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(name + " ")) ?? ""
  );
}

describe("public Content Security Policy", () => {
  it("allows the Clerk production custom domain to load auth scripts", () => {
    const scriptSrc = directive("script-src");
    const styleSrc = directive("style-src");
    const fontSrc = directive("font-src");
    const connectSrc = directive("connect-src");
    const frameSrc = directive("frame-src");
    const formAction = directive("form-action");

    expect(scriptSrc).toContain("https://clerk.pakloginpak.web.id");
    expect(styleSrc).toContain("https://clerk.pakloginpak.web.id");
    expect(fontSrc).toContain("https://clerk.pakloginpak.web.id");
    expect(connectSrc).toContain("https://clerk.pakloginpak.web.id");
    expect(connectSrc).toContain("wss://clerk.pakloginpak.web.id");
    expect(frameSrc).toContain("https://clerk.pakloginpak.web.id");
    expect(formAction).toContain("https://clerk.pakloginpak.web.id");
  });

  it("allows Google and Discord OAuth frame origins used by Clerk social login", () => {
    const frameSrc = directive("frame-src");

    expect(frameSrc).toContain("https://accounts.google.com");
    expect(frameSrc).toContain("https://discord.com");
  });

  it("allows the province GeoJSON used by the Distribution Map heatmap", () => {
    expect(directive("connect-src")).toContain("https://cdn.jsdelivr.net");
  });

  it("allows the blob-backed GLTF textures used by the public Hall", () => {
    expect(directive("connect-src")).toContain("blob:");
  });
});
