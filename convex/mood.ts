// Optional "Mood malam ini" field for the public registration form.
// Pure controlled vocabulary — never affects split / balance / room
// health, only renders on the Player Card and the submitted card.
//
// Server-side validator `isValidMood` accepts:
//   - empty string / null / undefined  (form left blank)
//   - any literal entry from MOODS
// and rejects everything else (including casing/whitespace variants
// that don't exactly match an option). Forwarding the canonical
// option is the form's job.
//
// Adding new moods later: append to MOODS only, never reorder, so
// any persisted display strings stay valid.

export const MOODS = [
  "Santai aja",
  "Ngantuk tapi gas",
  "Cari hiburan",
  "Butuh win",
  "Nunggu aman",
  "Lagi cooldown hidup",
  "War tipis-tipis",
] as const;

export type Mood = (typeof MOODS)[number];

const VALID_SET = new Set<string>(MOODS);

export function isValidMood(input: unknown): boolean {
  if (input === undefined || input === null || input === "") return true;
  if (typeof input !== "string") return false;
  return VALID_SET.has(input);
}
