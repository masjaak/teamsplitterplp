/** Canonical PLP phone identity: 0812..., 62812..., and +62812... -> 62812.... */
export function normalizePlpPhone(value: unknown): string | null {
  const input = String(value ?? "").trim();
  if (!/^(?:\+|\(\+)?[\d\s()./-]+$/.test(input)) return null;
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  if (!/^62\d{8,13}$/.test(digits)) return null;
  return digits;
}

/** Stored index value: canonical 628... phone or "" for unparseable/empty legacy values. */
export function toIndexedPhoneField(value: unknown): string {
  return normalizePlpPhone(value) ?? "";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function findMembersByPhone(ctx: any, phoneNormalized: string, maxUnindexedScan = 5_000) {
  const indexed = await ctx.db
    .query("profiles")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .withIndex("by_whatsappPhoneNormalized", (q: any) =>
      q.eq("whatsappPhoneNormalized", phoneNormalized),
    )
    .collect();
  // Defensive fallback only for legacy rows not yet backfilled (0 rows once backfilled).
  const unindexed = await ctx.db
    .query("profiles")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .withIndex("by_whatsappPhoneNormalized", (q: any) =>
      q.eq("whatsappPhoneNormalized", undefined),
    )
    .take(maxUnindexedScan);
  const seen = new Set<string>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const matches: any[] = [];
  for (const row of [...indexed, ...unindexed]) {
    const id = String(row._id);
    if (seen.has(id)) continue;
    seen.add(id);
    if (normalizePlpPhone(row.whatsappName) === phoneNormalized) {
      matches.push(row);
    }
  }
  return matches;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function backfillPhoneIndexBatch(ctx: any, limit?: number) {
  const batchLimit = Math.max(1, Math.min(limit ?? 200, 500));
  const rows = await ctx.db
    .query("profiles")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .withIndex("by_whatsappPhoneNormalized", (q: any) =>
      q.eq("whatsappPhoneNormalized", undefined),
    )
    .take(batchLimit + 1);
  const batch = rows.slice(0, batchLimit);
  for (const row of batch) {
    await ctx.db.patch(row._id, {
      whatsappPhoneNormalized: toIndexedPhoneField(row.whatsappName),
    });
  }
  return { processed: batch.length, updated: batch.length, done: rows.length <= batchLimit };
}
