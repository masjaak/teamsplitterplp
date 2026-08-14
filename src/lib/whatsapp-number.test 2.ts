import { describe, expect, it } from "vitest";
import { validateWhatsappNumber } from "./whatsapp-number";

const transitions = [
  ["081234567890", { ok: true, value: "081234567890" }],
  ["6281234567890", { ok: true, value: "6281234567890" }],
  ["+62 812-3456-7890", { ok: true, value: "6281234567890" }],
  ["  +62 (812) 3456-7890  ", { ok: true, value: "6281234567890" }],
  ["Reza Pahlevi", { ok: false, error: "Masukkan nomor WhatsApp berupa angka." }],
  ["@username", { ok: false, error: "Masukkan nomor WhatsApp berupa angka." }],
  ["0812abc789", { ok: false, error: "Masukkan nomor WhatsApp berupa angka." }],
  ["0812345", { ok: false, error: "Nomor WhatsApp tidak valid." }],
  ["0812345678901234", { ok: false, error: "Nomor WhatsApp tidak valid." }],
  ["1012345678", { ok: false, error: "Gunakan format 08xxxxxxxxxx atau 62xxxxxxxxxx." }],
] as const;

describe("WhatsApp number validation transitions", () => {
  it.each(transitions)("transitions raw %s to its deterministic terminal state", (raw, expected) => {
    expect(validateWhatsappNumber(raw)).toEqual(expected);
  });

  it("preserves a leading zero and stores the result as a string", () => {
    const result = validateWhatsappNumber("081234567890");

    expect(result).toEqual({ ok: true, value: "081234567890" });
    if (result.ok) expect(typeof result.value).toBe("string");
  });
});
