import { ConvexError } from "convex/values";

export const MAX_LINE_COUNT = 20;

export const MAX_TOTAL_QUANTITY = 50;

const MAX_QUANTITY_PER_VARIANT = 10;

const MIN_QUANTITY = 1;

const CONTACT_NAME_MAX = 120;

export const CONTACT_NOTE_MAX = 500;

const PHONE_MAX = 20;

const CATEGORY_LABELS: Record<string, string> = {
  apparel: "Apparel",
  sticker: "Sticker",
  patch: "Patch",
  accessory: "Accessory",
  other: "Other",
};

export function assertValidQuantity(q: number): void {
  if (!Number.isInteger(q) || q < MIN_QUANTITY || q > MAX_QUANTITY_PER_VARIANT) {
    throw new ConvexError(`Jumlah barang tidak valid. Minimum ${MIN_QUANTITY}, maksimum ${MAX_QUANTITY_PER_VARIANT} per varian.`);
  }
}

export function cleanText(value: string | undefined | null, maxLength: number): string {
  if (!value) return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function normalizePhone(raw: string): string {
  let digits = raw.replace(/[^0-9]/g, "");
  if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (digits.startsWith("+")) {
    digits = digits.slice(1);
  } else if (digits.startsWith("62") && digits.length > 2) {
  } else if (digits.length >= 10 && digits.length <= 13) {
    digits = "62" + digits;
  }
  return digits;
}

export function assertValidPhone(raw: string): string {
  const cleaned = cleanText(raw, PHONE_MAX);
  if (!cleaned) throw new ConvexError("Nomor telepon wajib diisi.");
  const normalized = normalizePhone(cleaned);
  if (normalized.length < 10 || normalized.length > 15) {
    throw new ConvexError("Format nomor telepon tidak valid.");
  }
  if (!/^62[0-9]+$/.test(normalized)) {
    throw new ConvexError("Format nomor telepon tidak valid.");
  }
  return normalized;
}

export function assertValidName(raw: string): string {
  const cleaned = cleanText(raw, CONTACT_NAME_MAX);
  if (!cleaned) throw new ConvexError("Nama kontak wajib diisi.");
  if (/<[^>]*>/i.test(cleaned)) throw new ConvexError("Nama kontak mengandung karakter tidak valid.");
  if (cleaned.length < 2) throw new ConvexError("Nama kontak terlalu pendek.");
  return cleaned;
}

export function generateOrderNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `PLP-${y}${m}${d}-${rand}`;
}
