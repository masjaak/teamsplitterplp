import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./ProfileForm.tsx", import.meta.url), "utf8");

describe("ProfileForm simplified member identity fields", () => {
  it("requires Nama WhatsApp with verification helper copy", () => {
    expect(source).toContain('Field label="Nama WhatsApp" required');
    expect(source).toContain("Nama WhatsApp wajib diisi.");
    expect(source).toContain(
      "Isi sesuai nama yang dipakai di grup PLP biar admin gampang verifikasi.",
    );
  });

  it("does not render PLP username or MLBB server fields", () => {
    expect(source).not.toContain('Field label="Username PLP"');
    expect(source).not.toContain('Field label="Server MLBB"');
    expect(source).not.toContain("Username PLP wajib diisi.");
    expect(source).not.toContain("Server MLBB wajib diisi.");
  });
});
