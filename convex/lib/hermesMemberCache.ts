import { normalizePlpPhone } from "./phoneIdentity";
import { memberProjection } from "./hermesMemberProjection";

export async function exportMemberCacheSnapshot(ctx: any): Promise<unknown> {
  const rows = await ctx.db
    .query("profiles")
    .withIndex("by_whatsappPhoneNormalized")
    .collect();
  const byPhone = new Map<string, ReturnType<typeof memberProjection>[]>();
  for (const row of rows) {
    const phoneNormalized = normalizePlpPhone(row.whatsappPhoneNormalized);
    if (!phoneNormalized) continue;
    const members = byPhone.get(phoneNormalized) ?? [];
    members.push(memberProjection(row, phoneNormalized));
    byPhone.set(phoneNormalized, members);
  }
  return {
    complete: true,
    generatedAt: Date.now(),
    members: [...byPhone].map(([phoneNormalized, matches]) => ({
      phoneNormalized,
      lookup: {
        found: true,
        duplicate: matches.length !== 1,
        phoneNormalized,
        member: matches[0],
      },
    })),
  };
}
