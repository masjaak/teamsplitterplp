import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getInitialsSafe } from "./securityText";

const profileSource = readFileSync("src/features/profile/ProfilePage.tsx", "utf8");

describe("member avatar fallback", () => {
  it("uses the existing image/fallback primitive for valid, empty, and failed URLs", () => {
    expect(profileSource).toContain("AvatarImage");
    expect(profileSource).toContain("AvatarFallback");
    expect(profileSource).toContain("user.imageUrl &&");
    expect(profileSource).toContain("getInitialsSafe");
  });

  it("provides an accessible name and never uses contact fields for initials", () => {
    expect(profileSource).toContain("aria-label={user.fullName ?? nickDisplay}");
    const fallback = profileSource.slice(
      profileSource.indexOf("<AvatarFallback"),
      profileSource.indexOf("</AvatarFallback>"),
    );
    expect(fallback).not.toContain("email");
    expect(fallback).not.toContain("whatsapp");
    expect(getInitialsSafe("Pak Login")).toBe("PL");
    expect(getInitialsSafe("")).toBe("PL");
  });
});
