import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const profileSource = readFileSync(new URL("../routes/profile.tsx", import.meta.url), "utf8");

describe("profile responsive safeguards", () => {
  it("keeps long profile values and stat content inside mobile cards", () => {
    expect(profileSource).toContain("min-w-0 break-words");
    expect(profileSource).toContain("min-w-0 truncate");
  });
});
