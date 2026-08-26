import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./ProfileForm.tsx", import.meta.url), "utf8");

describe("ProfileForm simplified member identity fields", () => {
  it("collects and validates a numeric WhatsApp number", () => {
    expect(source).toContain('Field label="Nomor WhatsApp Grup" required');
    expect(source).toContain('placeholder="Contoh: 081234567890"');
    expect(source).toContain('type="tel"');
    expect(source).toContain('inputMode="numeric"');
    expect(source.replace(/\s+/g, " ")).toContain(
      "Masukkan nomor WhatsApp aktif yang digunakan untuk bergabung di grup PLP agar admin mudah melakukan verifikasi.",
    );
    expect(source).toContain("validateWhatsappNumber(whatsappName)");
    expect(source).toContain("whatsappName: whatsappResult.value");
  });

  it("leaves the other onboarding identity fields unchanged", () => {
    expect(source).toContain('Field label="Discord username (opsional)"');
    expect(source).toContain('Field label="Nickname MLBB" required');
    expect(source).toContain('Field label="ID MLBB" required');
    expect(source).toContain('Field label="Server ID" required');
    expect(source).toContain("mlbbId: mlbbId.trim()");
    expect(source).toContain("mlbbServerId: mlbbServerId.trim()");
    expect(source).not.toContain('Field label="Username PLP"');
    expect(source).not.toContain("Username PLP wajib diisi.");
  });

  it("supports a short staged onboarding flow with accessible optional context", () => {
    expect(source).toContain(
      '"Cek Kelayakan", "Tentang Bapak", "Kenalan dengan PLP", "Review & Submit"',
    );
    expect(source).toContain('type="radio"');
    expect(source).toContain('name="hasChildren"');
    expect(source).toContain("DISCOVERY_SOURCE_OPTIONS");
    expect(source).toContain("<SoftSelect");
    expect(source).not.toContain("<select");
    expect(source).not.toContain("<option");
    expect(source).toContain("Pernyataan");
    expect(source).toContain("Saya setuju menerima notifikasi penting dari Pak Login Pak");
    expect(source).toContain("disabled={actionDisabled}");
    expect(source).toContain("getMissingOnboardingConsentMessages");
  });
});
