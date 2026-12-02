import { TZ_OFFSET_MINUTES } from "./roomTime";
import type { SchedulePlanMatch, SchedulePlanConfig } from "./tournament_schedule_planner";

export function manualScheduleConflicts(
  matches: SchedulePlanMatch[],
  targetId: string,
  scheduledAt: number | null,
  settings?: Pick<
    SchedulePlanConfig,
    "bo1Minutes" | "bo3Minutes" | "bo5Minutes" | "parallelCapacity" | "restBufferMinutes"
  > &
    Partial<Pick<SchedulePlanConfig, "timezone" | "allowedWeekdays">>,
) {
  const config = settings ?? {
    bo1Minutes: 60,
    bo3Minutes: 120,
    bo5Minutes: 180,
    parallelCapacity: 1,
    restBufferMinutes: 30,
  };
  const target = matches.find((match) => match.id === targetId);
  if (!target) throw new Error("Match not found.");
  if (scheduledAt === null)
    return {
      conflicts: [] as string[],
      warnings: ["Waktu match akan dikosongkan dan tetap manual sampai diubah secara eksplisit."],
    };
  const duration = (match: SchedulePlanMatch) =>
    (match.bestOf === 5
      ? config.bo5Minutes
      : match.bestOf === 3
        ? config.bo3Minutes
        : config.bo1Minutes) * 60_000;
  const rest = config.restBufferMinutes * 60_000;
  const targetEnd = scheduledAt + duration(target);
  const conflicts: string[] = [];
  const warnings: string[] = [];
  const weekday = new Date(
    scheduledAt + TZ_OFFSET_MINUTES[settings?.timezone ?? "WIB"] * 60_000,
  ).getUTCDay();
  if (settings?.allowedWeekdays && !settings.allowedWeekdays.includes(weekday)) {
    conflicts.push(
      `${target.key}: hari yang dipilih tidak diizinkan konfigurasi stage (${settings.timezone ?? "WIB"}). Pilih hari yang diizinkan.`,
    );
  }
  const occupyingKeys: string[] = [];
  const playerIds = [target.participantAId, target.participantBId].filter(Boolean);
  const events: Array<[number, number]> = [
    [scheduledAt, 1],
    [targetEnd, -1],
  ];
  for (const other of matches) {
    if (
      other.id === target.id ||
      other.scheduledAt === undefined ||
      other.status === "not_required" ||
      other.status === "bye"
    )
      continue;
    const otherEnd = other.scheduledAt + duration(other);
    const feedsTarget = other.nextMatchKey === target.key || other.loserNextMatchKey === target.key;
    const targetFeedsOther =
      target.nextMatchKey === other.key || target.loserNextMatchKey === other.key;
    if (feedsTarget && scheduledAt < otherEnd + rest)
      conflicts.push(`${target.key}: harus setelah ${other.key} selesai dan istirahat minimum.`);
    if (targetFeedsOther && other.scheduledAt < targetEnd + rest)
      conflicts.push(
        `${target.key}: waktu baru melampaui jadwal ${other.key}; perbaiki match tersebut melalui preview terpisah.`,
      );
    if (!["scheduled", "conditional"].includes(other.status)) continue;
    if (
      scheduledAt < otherEnd + rest &&
      targetEnd + rest > other.scheduledAt &&
      playerIds.some((id) => id === other.participantAId || id === other.participantBId)
    ) {
      conflicts.push(
        `${target.key}/${other.key}: peserta bertanding bersamaan atau kurang istirahat.`,
      );
    }
    if (scheduledAt < otherEnd && targetEnd > other.scheduledAt) {
      occupyingKeys.push(other.key);
      events.push(
        [Math.max(scheduledAt, other.scheduledAt), 1],
        [Math.min(targetEnd, otherEnd), -1],
      );
    }
  }
  let active = 0;
  let peak = 0;
  for (const [, delta] of events.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    active += delta;
    peak = Math.max(peak, active);
  }
  if (peak > config.parallelCapacity)
    conflicts.push(
      `${target.key}: kapasitas match paralel terlampaui (${occupyingKeys.join(", ")}). Pilih waktu lain atau ubah match tersebut melalui preview terpisah.`,
    );
  if (playerIds.length < 2)
    warnings.push("Lawan masih TBD; konflik peserta belum dapat diverifikasi seluruhnya.");
  return { conflicts: [...new Set(conflicts)], warnings };
}
