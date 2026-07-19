export const HISTORY_TIME_ZONE = "Asia/Jakarta";

const historyDateFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: HISTORY_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function formatHistoryDateWib(value?: number | null): string {
  return typeof value === "number" && Number.isFinite(value)
    ? historyDateFormatter.format(new Date(value))
    : "";
}
