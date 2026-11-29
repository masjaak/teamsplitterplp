/**
 * Group map after moving one participant. If the move would leave the source group
 * with fewer than 2 participants, a member of the target group swaps back.
 */
export function moveToGroup(
  groups: Array<{ name: string; participantIds: string[] }>,
  participants: Array<{ _id: string }>,
  participantId: string,
  group: string,
): Map<string, string> {
  const groupByParticipant = new Map<string, string>(
    groups.flatMap((candidate) =>
      candidate.participantIds.map((id) => [String(id), candidate.name] as const),
    ),
  );
  const currentGroup = groupByParticipant.get(participantId);
  groupByParticipant.set(participantId, group);
  if (!currentGroup || currentGroup === group) return groupByParticipant;
  const remaining = participants.filter(
    (participant) => groupByParticipant.get(participant._id) === currentGroup,
  );
  if (remaining.length < 2) {
    const swap = participants.find(
      (participant) =>
        participant._id !== participantId && groupByParticipant.get(participant._id) === group,
    );
    if (swap) groupByParticipant.set(swap._id, currentGroup);
  }
  return groupByParticipant;
}
