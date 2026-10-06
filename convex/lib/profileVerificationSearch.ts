import type { ProfileDoc } from "./profileModel";

type VerificationSearchField =
  | "mlbbId"
  | "displayName"
  | "mlbbNickname"
  | "whatsappName"
  | "discordUsername"
  | "currentUsername"
  | "legacyUsername";

type VerificationSearchKind = "exact" | "prefix" | "token" | "substring";


type VerificationSearchIdentity = {
  currentUsername?: string | null;
  legacyUsername?: string | null;
};


export function normalizeVerificationSearchValue(value: string) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ").replace(/^@/, "");
}


function normalizeMlbbId(value: string) {
  return value
    .normalize("NFKC")
    .trim()
    .replace(/[\s\-()]/g, "");
}


export function findMemberVerificationSearchMatch(
  row: ProfileDoc,
  input: string,
  identity: VerificationSearchIdentity = {},
): { field: VerificationSearchField; kind: VerificationSearchKind; score: number } | null {
  const search = normalizeVerificationSearchValue(input);
  if (!search) return null;
  const normalizedMlbbId = normalizeMlbbId(input);
  const fields: Array<[VerificationSearchField, string | undefined, number, boolean?]> = [
    ["mlbbId", row.mobileLegendId, 0, true],
    ["displayName", row.displayName, 1],
    ["mlbbNickname", row.ingameNicknameDisplay ?? row.ingameNickname, 2],
    ["whatsappName", row.whatsappName, 3],
    ["discordUsername", row.discordUsername, 4],
    ["currentUsername", identity.currentUsername ?? undefined, 5],
    ["legacyUsername", identity.legacyUsername ?? row.plpUsername, 6],
  ];
  let best: { field: VerificationSearchField; kind: VerificationSearchKind; score: number } | null =
    null;
  for (const [field, value, priority, compact] of fields) {
    if (!value) continue;
    const candidate = compact ? normalizeMlbbId(value) : normalizeVerificationSearchValue(value);
    const needle = compact ? normalizedMlbbId : search;
    const candidateTokens = candidate.split(" ");
    const needleTokens = needle.split(" ");
    const kind =
      candidate === needle
        ? "exact"
        : candidate.startsWith(needle)
          ? "prefix"
          : !compact && needleTokens.every((token) => candidateTokens.includes(token))
            ? "token"
            : candidate.includes(needle)
              ? "substring"
              : null;
    if (!kind) continue;
    const score = ({ exact: 0, prefix: 100, token: 200, substring: 300 } as const)[kind] + priority;
    if (!best || score < best.score) best = { field, kind, score };
  }
  return best;
}


export function matchesVerificationSearch(row: ProfileDoc, search: string): boolean {
  return !search || findMemberVerificationSearchMatch(row, search) !== null;
}


export function matchesProfileUpdateSearch(row: ProfileDoc, search: string): boolean {
  return matchesVerificationSearch(row, search);
}
