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
