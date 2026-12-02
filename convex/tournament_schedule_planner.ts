import { TZ_OFFSET_MINUTES } from "./roomTime";

export type SchedulePlanMatch = {
  id: string;
  key: string;
  round: number;
  matchNumber: number;
  group?: string;
  status: string;
  bestOf: number;
  participantAId?: string;
  participantBId?: string;
  nextMatchKey?: string;
  loserNextMatchKey?: string;
  scheduledAt?: number;
  scheduleSource?: "manual" | "auto";
  scheduleRevision?: number;
  revision?: number;
};

export type SchedulePlanConfig = {
  startDate: string;
  timezone: "WIB" | "WITA" | "WIT";
  dailyStart: string;
  dailyEnd: string;
  slotIntervalMinutes: number;
  bo1Minutes: number;
  bo3Minutes: number;
  bo5Minutes: number;
  parallelCapacity: number;
  restBufferMinutes: number;
  allowedWeekdays?: number[];
  replaceMatchIds?: string[];
  roundsOnSeparateDays?: boolean;
};

export type SchedulePlanRow = {
  matchId: string;
  matchKey: string;
  scheduledAt?: number;
  previousScheduledAt?: number;
  source: "auto" | "preserved" | "excluded";
  conditional: boolean;
  scheduleRevision: number;
};

const MINUTE = 60_000;
const DAY = 86_400_000;
type Occupied = {
  id: string;
  start: number;
  end: number;
  possiblePlayers: Set<string>;
  knownPlayers: Set<string>;
};

function clockMinutes(value: string) {
  if (!/^\d{2}:\d{2}$/.test(value)) throw new Error("Daily time must use HH:MM.");
  const [hours, minutes] = value.split(":").map(Number);
  if (hours > 23 || minutes > 59) throw new Error("Daily time is invalid.");
  return hours * 60 + minutes;
}

function intersects(a: Set<string>, b: Set<string>) {
  return [...a].some((id) => b.has(id));
}

function peakCapacity(intervals: Occupied[], start: number, end: number) {
  const events: Array<[number, number]> = [
    [start, 1],
    [end, -1],
  ];
  for (const interval of intervals) {
    if (interval.start >= end || interval.end <= start) continue;
    events.push([Math.max(start, interval.start), 1], [Math.min(end, interval.end), -1]);
  }
  let active = 0;
  let peak = 0;
  for (const [, delta] of events.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    active += delta;
    peak = Math.max(peak, active);
  }
  return peak;
}

/** Plans existing match records only. Preserved slots are never moved implicitly. */
export function planTournamentSchedule(matches: SchedulePlanMatch[], config: SchedulePlanConfig) {
  if (!matches.length || matches.length > 4096)
    throw new Error("Schedule supports 1–4096 existing matches.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(config.startDate))
    throw new Error("Start date must use YYYY-MM-DD.");
  const localMidnight = Date.parse(`${config.startDate}T00:00:00Z`);
  if (
    !Number.isFinite(localMidnight) ||
    new Date(localMidnight).toISOString().slice(0, 10) !== config.startDate
  ) {
    throw new Error("Start date is invalid.");
  }
  const startMinute = clockMinutes(config.dailyStart);
  let endMinute = clockMinutes(config.dailyEnd);
  if (endMinute <= startMinute) endMinute += 1440;
  const windowMinutes = endMinute - startMinute;
  for (const [name, value] of Object.entries({
    interval: config.slotIntervalMinutes,
    BO1: config.bo1Minutes,
    BO3: config.bo3Minutes,
    BO5: config.bo5Minutes,
    capacity: config.parallelCapacity,
  })) {
    if (!Number.isInteger(value) || value < 1 || value > 1440)
      throw new Error(`${name} must be a positive bounded integer.`);
  }
  if (config.parallelCapacity > 40) throw new Error("Parallel capacity cannot exceed 40.");
  if (
    !Number.isInteger(config.restBufferMinutes) ||
    config.restBufferMinutes < 0 ||
    config.restBufferMinutes > 1440
  ) {
    throw new Error("Rest buffer is invalid.");
  }
  const weekdays = config.allowedWeekdays ?? [0, 1, 2, 3, 4, 5, 6];
  if (!weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw new Error("Allowed weekdays are invalid.");
  }
  const offset = TZ_OFFSET_MINUTES[config.timezone];
  if (offset === undefined) throw new Error("Event timezone is invalid.");
  const duration = (match: SchedulePlanMatch) =>
    (match.bestOf === 5
      ? config.bo5Minutes
      : match.bestOf === 3
        ? config.bo3Minutes
        : config.bo1Minutes) * MINUTE;
  const byKey = new Map(matches.map((match) => [match.key, match]));
  if (
    byKey.size !== matches.length ||
    new Set(matches.map((match) => match.id)).size !== matches.length
  ) {
    throw new Error("Match IDs and graph keys must be unique.");
  }
  const incoming = new Map(matches.map((match) => [match.key, new Set<string>()]));
  for (const match of matches) {
    for (const target of new Set([match.nextMatchKey, match.loserNextMatchKey].filter(Boolean))) {
      if (!target || !incoming.has(target)) throw new Error(`Missing dependency target ${target}.`);
      incoming.get(target)!.add(match.key);
    }
  }
  // Within a round, fixture #n of every group is placed before fixture #n+1 so that groups share
  // sessions (A1+B1, A2+B2). Ungrouped matches keep the plain matchNumber order.
  const rank = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const match of [...matches].sort((a, b) => a.matchNumber - b.matchNumber)) {
    const bucket = `${match.round}|${match.group ?? ""}`;
    rank.set(match.key, seen.get(bucket) ?? 0);
    seen.set(bucket, (seen.get(bucket) ?? 0) + 1);
  }
  const compare = (a: SchedulePlanMatch, b: SchedulePlanMatch) =>
    a.round - b.round ||
    (a.group === undefined && b.group === undefined ? 0 : rank.get(a.key)! - rank.get(b.key)!) ||
    a.matchNumber - b.matchNumber ||
    a.key.localeCompare(b.key);
  const pending = new Map([...incoming].map(([key, values]) => [key, new Set(values)]));
  const ready = matches.filter((match) => pending.get(match.key)!.size === 0).sort(compare);
  const ordered: SchedulePlanMatch[] = [];
  while (ready.length) {
    const source = ready.shift()!;
    ordered.push(source);
    for (const [key, dependencies] of pending) {
      if (!dependencies.delete(source.key) || dependencies.size) continue;
      ready.push(byKey.get(key)!);
      ready.sort(compare);
    }
  }
  if (ordered.length !== matches.length) throw new Error("Match dependency graph has a cycle.");

  const possibleByKey = new Map<string, Set<string>>();
  for (const match of ordered) {
    const possible = new Set(
      [match.participantAId, match.participantBId].filter(Boolean) as string[],
    );
    for (const source of incoming.get(match.key)!) {
      for (const playerId of possibleByKey.get(source) ?? []) possible.add(playerId);
    }
    possibleByKey.set(match.key, possible);
  }
  const replaceIds = new Set(config.replaceMatchIds ?? []);
  if ([...replaceIds].some((id) => !matches.some((match) => match.id === id)))
    throw new Error("Replacement contains an unknown match ID.");
  const playable = (match: SchedulePlanMatch) =>
    ["scheduled", "conditional"].includes(match.status);
  const preserve = (match: SchedulePlanMatch) =>
    playable(match) &&
    !replaceIds.has(match.id) &&
    (match.scheduledAt !== undefined || match.scheduleSource === "manual");
  const occupation = (match: SchedulePlanMatch, at: number): Occupied => ({
    id: match.id,
    start: at,
    end: at + duration(match),
    possiblePlayers: possibleByKey.get(match.key)!,
    knownPlayers: new Set([match.participantAId, match.participantBId].filter(Boolean) as string[]),
  });
  const occupied = matches
    .filter((match) => preserve(match) && match.scheduledAt !== undefined)
    .map((match) => occupation(match, match.scheduledAt!));
  const conflicts: string[] = [];
  const warnings: string[] = [];
  const rows: SchedulePlanRow[] = [];
  const completionByKey = new Map<string, number | undefined>();
  const baseStart = localMidnight - offset * MINUTE + startMinute * MINUTE;
  const rest = config.restBufferMinutes * MINUTE;

  for (const match of ordered) {
    const dependencies = [...incoming.get(match.key)!];
    const dependencyEnds = dependencies.map((key) => completionByKey.get(key));
    const unresolvedDependency = dependencies.some(
      (key, index) => dependencyEnds[index] === undefined && byKey.get(key)!.status !== "bye",
    );
    const roundStart =
      baseStart + (config.roundsOnSeparateDays ? Math.max(0, match.round - 1) * DAY : 0);
    const dependencyEarliest = Math.max(
      Number.NEGATIVE_INFINITY,
      ...dependencyEnds
        .filter((value): value is number => value !== undefined)
        .map((end) => end + rest),
    );
    const earliest = Math.max(roundStart, dependencyEarliest);
    let at = match.scheduledAt;
    const source: SchedulePlanRow["source"] = playable(match)
      ? preserve(match)
        ? "preserved"
        : "auto"
      : "excluded";
    if (source === "auto") {
      if (unresolvedDependency) {
        conflicts.push(`${match.key}: dependency has no schedule.`);
        at = undefined;
      } else if (duration(match) / MINUTE > windowMinutes) {
        conflicts.push(`${match.key}: expected duration exceeds the daily playing window.`);
        at = undefined;
      } else {
        at = undefined;
        for (let day = 0; day < 366 && at === undefined; day++) {
          const localDay = localMidnight + day * DAY;
          if (!weekdays.includes(new Date(localDay).getUTCDay())) continue;
          const windowStart = localDay - offset * MINUTE + startMinute * MINUTE;
          const windowEnd = localDay - offset * MINUTE + endMinute * MINUTE;
          const firstSlot = Math.max(
            0,
            Math.ceil((earliest - windowStart) / (config.slotIntervalMinutes * MINUTE)),
          );
          for (let slot = firstSlot; slot * config.slotIntervalMinutes < windowMinutes; slot++) {
            const candidate = windowStart + slot * config.slotIntervalMinutes * MINUTE;
            const end = candidate + duration(match);
            if (end > windowEnd) break;
            if (peakCapacity(occupied, candidate, end) > config.parallelCapacity) continue;
            const players = possibleByKey.get(match.key)!;
            if (
              occupied.some(
                (other) =>
                  intersects(players, other.possiblePlayers) &&
                  candidate < other.end + rest &&
                  end + rest > other.start,
              )
            )
              continue;
            at = candidate;
            occupied.push(occupation(match, at));
            break;
          }
        }
        if (at === undefined)
          conflicts.push(`${match.key}: no valid slot within the one-year planning horizon.`);
      }
    }
    if (
      source === "preserved" &&
      at !== undefined &&
      dependencies.length &&
      (unresolvedDependency || at < dependencyEarliest)
    ) {
      conflicts.push(`${match.key}: preserved slot violates dependency duration/rest.`);
    }
    if (source === "excluded" && match.status === "bye") {
      const resolvedEnds = dependencyEnds.filter((value): value is number => value !== undefined);
      completionByKey.set(
        match.key,
        resolvedEnds.length ? Math.max(...resolvedEnds) : baseStart - rest,
      );
    } else {
      completionByKey.set(match.key, at === undefined ? undefined : at + duration(match));
    }
    if (playable(match) && (!match.participantAId || !match.participantBId))
      warnings.push(`${match.key}: opponents are TBD; entrant conflicts remain conditional.`);
    if (match.status === "conditional")
      warnings.push(`${match.key}: conditional reset slot; playable only after activation.`);
    rows.push({
      matchId: match.id,
      matchKey: match.key,
      scheduledAt: at,
      previousScheduledAt: match.scheduledAt,
      source,
      conditional: match.status === "conditional",
      scheduleRevision: match.scheduleRevision ?? 0,
    });
  }

  for (let index = 0; index < occupied.length; index++) {
    const current = occupied[index];
    if (
      peakCapacity(
        occupied.filter((interval) => interval.id !== current.id),
        current.start,
        current.end,
      ) > config.parallelCapacity
    ) {
      conflicts.push(`${current.id}: preserved schedules exceed parallel capacity.`);
    }
    for (const other of occupied.slice(index + 1)) {
      if (current.start >= other.end + rest || other.start >= current.end + rest) continue;
      if (intersects(current.knownPlayers, other.knownPlayers))
        conflicts.push(
          `${current.id}/${other.id}: known participant overlap or insufficient rest.`,
        );
      else if (intersects(current.possiblePlayers, other.possiblePlayers))
        warnings.push(`${current.id}/${other.id}: possible TBD participant conflict.`);
    }
  }
  return {
    rows,
    conflicts: [...new Set(conflicts)],
    warnings: [...new Set(warnings)],
    changeCount: rows.filter(
      (row) => row.source === "auto" && row.scheduledAt !== row.previousScheduledAt,
    ).length,
    fingerprint: JSON.stringify({
      config,
      matches: [...matches].sort((a, b) => a.key.localeCompare(b.key)),
    }),
  };
}
