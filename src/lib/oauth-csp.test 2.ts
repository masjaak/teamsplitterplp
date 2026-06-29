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

describe("OAuth CSP allowlist", () => {
  it("allows Google and Discord OAuth frame origins used by Clerk social login", () => {
    const frameSrc = directive("frame-src");

    expect(frameSrc).toContain("https://accounts.google.com");
    expect(frameSrc).toContain("https://discord.com");
  });
});
