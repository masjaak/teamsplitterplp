// Pure helpers for wiring the admin member-database filters to the
// Radix-backed <SoftSelect>. Radix Select forbids an item value of ""
// (runtime error), so the "Semua status" / "Semua import" options use a
// non-empty sentinel and convert back at the edges. Kept pure + tested
// so the JSX wiring stays thin.

export const ALL_FILTER_VALUE = "__all__";

/** Filter state ("" / null = no filter) → a non-empty SoftSelect value. */
export function toSelectFilterValue(raw: string | null | undefined): string {
  return raw && raw.trim() ? raw : ALL_FILTER_VALUE;
}

/** SoftSelect value → status filter ("" means "all"). */
export function fromSelectStatusValue(v: string): string {
  return v === ALL_FILTER_VALUE ? "" : v;
}

/** SoftSelect value → import filter (null means "all"). */
export function fromSelectImportValue(v: string): string | null {
  return v === ALL_FILTER_VALUE ? null : v;
}
