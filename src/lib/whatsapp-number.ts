export type WhatsappNumberValidation =
  | { ok: true; value: string }
  | { ok: false; error: string };

export function validateWhatsappNumber(input: string): WhatsappNumberValidation {
  const value = input.trim().replace(/^\+/, "").replace(/[\s()-]/g, "");
  if (!/^\d+$/.test(value)) {
    return { ok: false, error: "Masukkan nomor WhatsApp berupa angka." };
  }
  if (value.length < 10 || value.length > 15) {
    return { ok: false, error: "Nomor WhatsApp tidak valid." };
  }
  if (!/^(08|62)/.test(value)) {
    return { ok: false, error: "Gunakan format 08xxxxxxxxxx atau 62xxxxxxxxxx." };
  }
  return { ok: true, value };
}
