export type DuplicateCandidateStatus =
  | "unclaimed"
  | "claimed"
  | "needs_review"
  | "duplicate"
  | "inactive";

export type DuplicateCandidateRow = {
  _id: unknown;
  displayName?: string | null;
  plpUsername?: string | null;
  mlbbNickname?: string | null;
  mlbbId?: string | null;
  email?: string | null;
  phone?: string | null;
  status: DuplicateCandidateStatus;
  matchedClerkUserId?: string | null;
  createdAt?: number | null;
};

export type DuplicateGroupType = "email" | "mlbbId" | "plpUsername" | "phone";
export type DuplicateConfidence = "strong" | "medium";

export type DuplicateGroupCore<Row extends DuplicateCandidateRow = DuplicateCandidateRow> = {
  groupKey: string;
  groupType: DuplicateGroupType;
  confidence: DuplicateConfidence;
  rows: Row[];
  suggestedCanonicalId: string | null;
};

const DUPLICATE_FIELDS: Array<{
  type: DuplicateGroupType;
  confidence: DuplicateConfidence;
  value: (row: DuplicateCandidateRow) => string;
}> = [
  { type: "email", confidence: "strong", value: (row) => normalizeEmail(row.email) },
  { type: "mlbbId", confidence: "strong", value: (row) => normalizeCompact(row.mlbbId) },
  { type: "plpUsername", confidence: "medium", value: (row) => normalizeUsername(row.plpUsername) },
  { type: "phone", confidence: "strong", value: (row) => normalizePhone(row.phone) },
];

function normalizeText(value: string | null | undefined): string {
  return (value ?? "").normalize("NFKC").replace(/\s+/g, " ").trim();
}

export function normalizeEmail(value: string | null | undefined): string {
  return normalizeText(value).toLowerCase();
}

export function normalizeUsername(value: string | null | undefined): string {
  return normalizeText(value).toLowerCase();
}

export function normalizeCompact(value: string | null | undefined): string {
  return normalizeText(value).replace(/\s+/g, "").toLowerCase();
}

export function normalizePhone(value: string | null | undefined): string {
  let digits = String(value ?? "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  return digits;
}

function isUnresolvedDuplicateCandidate(row: DuplicateCandidateRow): boolean {
  return row.status !== "duplicate" && row.status !== "inactive";
}

function suggestCanonicalId<Row extends DuplicateCandidateRow>(rows: Row[]): string | null {
  const claimed = rows.filter((row) => row.status === "claimed" || row.matchedClerkUserId);
  if (claimed.length === 1) return String(claimed[0]._id);
  return null;
}

export function buildUnresolvedDuplicateGroups<Row extends DuplicateCandidateRow>(
  rows: Row[],
): Array<DuplicateGroupCore<Row>> {
  const candidates = rows.filter(isUnresolvedDuplicateCandidate);
  const assigned = new Set<string>();
  const groups: Array<DuplicateGroupCore<Row>> = [];

  for (const field of DUPLICATE_FIELDS) {
    const buckets = new Map<string, Row[]>();
    for (const row of candidates) {
      const id = String(row._id);
      if (assigned.has(id)) continue;
      const keyValue = field.value(row);
      if (!keyValue) continue;
      const bucket = buckets.get(keyValue) ?? [];
      bucket.push(row);
      buckets.set(keyValue, bucket);
    }

    for (const [keyValue, bucket] of buckets) {
      if (bucket.length < 2) continue;
      bucket.forEach((row) => assigned.add(String(row._id)));
      groups.push({
        groupKey: `${field.type}:${keyValue}`,
        groupType: field.type,
        confidence: field.confidence,
        rows: bucket,
        suggestedCanonicalId: suggestCanonicalId(bucket),
      });
    }
  }

  return groups.sort((a, b) => {
    if (a.confidence !== b.confidence) return a.confidence === "strong" ? -1 : 1;
    if (a.rows.length !== b.rows.length) return b.rows.length - a.rows.length;
    return a.groupKey.localeCompare(b.groupKey);
  });
}
