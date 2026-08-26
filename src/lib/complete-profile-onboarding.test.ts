import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../routes/complete-profile.tsx", import.meta.url), "utf8");

describe("complete-profile eligibility guardrail", () => {
  it("gates the form before the member-link flow and uses self-attestation", () => {
    expect(source).toContain("if (!eligibilityConfirmed)");
    expect(source).toContain("MARITAL_STATUS_OPTIONS.map");
    expect(source).toContain("Saya menyatakan informasi yang saya isi benar");
    expect(source).toContain("onAttestationChange");
  });

  it("keeps social actions optional and post-submit", () => {
    expect(source).toContain("Pendaftaran berhasil dikirim.");
    expect(source).toContain("Opsional—tidak memengaruhi hasil review membership.");
    expect(source).toContain('target="_blank"');
    expect(source).toContain('rel="noopener noreferrer"');
    expect(source).not.toContain("youtubeSubscribed");
    expect(source).not.toContain("Wajib follow sebelum diterima");
  });
});
