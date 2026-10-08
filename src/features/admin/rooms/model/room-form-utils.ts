import { tzOffsetForLabel, type TzLabel } from "@/lib/roomTime";

function isoToLocalDatetime(iso: string | undefined): string {
  if (!iso) return "";
  return iso.length >= 16 ? iso.slice(0, 16) : "";
}

function localDatetimeToIso(local: string, tzLabel: TzLabel): string {
  if (!local) return "";
  return `${local}:00${tzOffsetForLabel(tzLabel)}`;
}

function localTimeOnly(local: string): string {
  if (local.length < 16) return "";
  const hh = local.slice(11, 13);
  const mm = local.slice(14, 16);
  return `${hh}.${mm}`;
}

export { isoToLocalDatetime, localDatetimeToIso, localTimeOnly };
