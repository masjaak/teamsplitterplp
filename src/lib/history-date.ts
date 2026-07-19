export const HISTORY_TIME_ZONE = "Asia/Jakarta";

const historyDateFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: HISTORY_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const notificationDateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: HISTORY_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatHistoryDateWib(value?: number | null): string {
  return typeof value === "number" && Number.isFinite(value)
    ? historyDateFormatter.format(new Date(value))
    : "";
}

export function formatNotificationDateTimeWib(value?: number | null): string {
  return typeof value === "number" && Number.isFinite(value)
    ? `${notificationDateTimeFormatter.format(new Date(value))} WIB`
    : "Waktu tidak tersedia";
}
