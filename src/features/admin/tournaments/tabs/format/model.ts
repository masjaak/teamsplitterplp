import type { TournamentData } from "../../model/types";

export type TournamentGroupPreview = {
  name: string;
  participantIds: string[];
};

export function move<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function participantName(
  data: Pick<TournamentData, "participants">,
  participantId?: string,
) {
  return (
    data.participants.find((participant) => participant._id === participantId)?.displayName ??
    "TBD / BYE"
  );
}

export function groupName(index: number): string {
  let value = index + 1;
  let result = "";
  while (value > 0) {
    value -= 1;
    result = String.fromCharCode(65 + (value % 26)) + result;
    value = Math.floor(value / 26);
  }
  return result;
}

export function roundRobinGroupSizes(selectedCount: number, groupCount: number): number[] {
  const safeGroupCount = Math.max(1, groupCount);
  return Array.from(
    { length: safeGroupCount },
    (_, index) =>
      Math.floor(selectedCount / safeGroupCount) + (index < selectedCount % safeGroupCount ? 1 : 0),
  );
}

export function roundRobinSummary(selectedCount: number, groupCount: number) {
  const groupSizes = roundRobinGroupSizes(selectedCount, groupCount);
  const matchCount = groupSizes.reduce(
    (total, groupSize) => total + (groupSize * (groupSize - 1)) / 2,
    0,
  );
  return { groupSizes, matchCount };
}
