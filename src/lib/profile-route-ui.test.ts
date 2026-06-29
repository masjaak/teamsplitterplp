import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const profileSrc = readFileSync(resolve(ROOT, "src/routes/profile.tsx"), "utf-8");

describe("/profile route UI", () => {
  it("does not render standalone back navigation because profile is a bottom-nav tab", () => {
    expect(profileSrc).not.toContain("<ArrowLeft");
    expect(profileSrc).not.toContain('<ArrowLeft className="h-4 w-4" /> Kembali');
  });

  it("keeps the core profile fields and edit action visible", () => {
    expect(profileSrc).toContain('<Row label="ID MLBB" value={display.mlbbId} />');
    expect(profileSrc).toContain("Edit profil");
  });
});
