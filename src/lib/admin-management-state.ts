export type AdminListState = "loading" | "success" | "empty" | "error";

export function resolveAdminListState(input: {
  rows: readonly unknown[] | null;
  error: boolean;
}): AdminListState {
  if (input.error) return "error";
  if (input.rows === null) return "loading";
  return input.rows.length === 0 ? "empty" : "success";
}
