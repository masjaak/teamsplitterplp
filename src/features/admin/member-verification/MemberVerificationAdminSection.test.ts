import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(resolve(__dirname, "MemberVerificationAdminSection.tsx"), "utf-8");

describe("MemberVerificationAdminSection", () => {
  it("does not render a separate Needs Completion tab or stat card", () => {
    expect(src).not.toContain('id: "completion"');
    expect(src).not.toContain('label: "Needs Completion"');
    expect(src).not.toContain('<Stat label="Needs Completion"');
    expect(src).toContain('label: "Needs Update"');
  });

  it("keeps searches in the selected bucket and describes the supported identity fields", () => {
    expect(src).not.toContain("firstSectionWithResults");
    expect(src).toContain("Cari nama, nickname, ID MLBB, Discord, atau WhatsApp...");
  });
});
