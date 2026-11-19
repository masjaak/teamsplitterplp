import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const config = JSON.parse(readFileSync("vercel.json", "utf8"));
const policy = config.headers[0].headers.find(
  (header: { key: string }) => header.key === "Content-Security-Policy",
).value as string;
const connectSources = policy
  .split(";")
  .find((part) => part.trim().startsWith("connect-src "))!
  .trim()
  .split(/\s+/)
  .slice(1);

describe("Supabase migration browser policy", () => {
  it("allows REST, Edge Functions and realtime only on the two exact PLP projects", () => {
    for (const project of ["rlbyswuwtbhssbicgeao", "suvtgnqkjbafvaqcnpes"]) {
      expect(connectSources).toContain(`https://${project}.supabase.co`);
      expect(connectSources).toContain(`wss://${project}.supabase.co`);
    }
    expect(connectSources).not.toContain("https://*.supabase.co");
    expect(connectSources).not.toContain("wss://*.supabase.co");
    expect(connectSources).not.toContain("*");
  });
});
