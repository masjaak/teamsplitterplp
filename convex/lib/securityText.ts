export type TextSafetyResult = {
  suspicious: boolean;
  reason?: string;
};

export const TEXT_LIMITS = {
  username: 24,
  displayName: 40,
  roleLabel: 40,
  reviewText: 240,
  adminNote: 500,
} as const;

// eslint-disable-next-line no-control-regex -- sanitizer intentionally strips non-printing input.
const CONTROL_CHARS_EXCEPT_NEWLINE = /[\u0000-\u0009\u000B-\u001F\u007F]/g;
const USERNAME_RE = /^[a-zA-Z0-9._-]{2,24}$/;

const SUSPICIOUS_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /<\s*\/?\s*script\b/i, reason: "script tag" },
  { re: /<\s*\/?\s*(iframe|svg|img|object|embed|link|meta)\b/i, reason: "html tag" },
  { re: /\b(?:javascript|vbscript)\s*:/i, reason: "script url" },
  { re: /\bdata\s*:\s*text\/html/i, reason: "html data url" },
  { re: /\bon(?:error|load|click|mouseover)\s*=/i, reason: "event handler" },
  { re: /\b(?:src|href)\s*=\s*\/\//i, reason: "protocol-relative url" },
  { re: /<\s*\/\s*[a-z][^>]*>/i, reason: "closing html tag" },
  { re: /<\s*[a-z][a-z0-9-]*(?:\s+[^>]*)?>/i, reason: "html tag" },
  { re: /%3c\s*\/?\s*script/i, reason: "encoded script tag" },
  { re: /&lt;\s*\/?\s*script/i, reason: "encoded script tag" },
  { re: /\\u0*03c\s*\/?\s*script/i, reason: "encoded script tag" },
];

export function normalizePlainText(value: unknown, maxLength: number): string {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(CONTROL_CHARS_EXCEPT_NEWLINE, "")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maxLength);
}

export function detectSuspiciousUserText(value: unknown): TextSafetyResult {
  const raw = String(value ?? "");
  const normalized = raw.normalize("NFKC");
  for (const { re, reason } of SUSPICIOUS_PATTERNS) {
    if (re.test(raw) || re.test(normalized)) return { suspicious: true, reason };
  }
  return { suspicious: false };
}

export function validateUsername(
  value: unknown,
): { ok: true; value: string } | { ok: false; error: string } {
  const username = normalizePlainText(value, TEXT_LIMITS.username);
  if (!USERNAME_RE.test(username)) {
    return {
      ok: false,
      error:
        "Username hanya boleh huruf, angka, underscore, titik, dan dash; panjang 2-24 karakter.",
    };
  }
  return { ok: true, value: username };
}

export function safeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const raw = String(value);
  const trimmedStart = raw.trimStart();
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) || /^[=+\-@]/.test(trimmedStart) ? `'${raw}` : raw;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

export function getInitialsSafe(value: unknown): string {
  const text = normalizePlainText(value, TEXT_LIMITS.displayName);
  const parts = text.split(/\s+/).filter(Boolean);
  const initials = parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : text.slice(0, 2);
  return (initials || "PL").toUpperCase();
}
