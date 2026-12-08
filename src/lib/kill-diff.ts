export function formatKillDiff(value: number | undefined): string {
  if (value === undefined) return "";
  if (value > 0) return `+${value}`;
  return value < 0 ? `−${-value}` : "0";
}
