import type { TournamentData } from "../model/types";

export function getNextLifecycleAction(data: TournamentData) {
  const status = data.tournament.status;
  if (status === "registration_closed") {
    const selectedParticipants = data.participants.filter(
      (participant) => participant.status === "selected",
    ).length;
    const firstStage = data.stages[0];
    if (
      selectedParticipants < 2 ||
      !["ready", "published"].includes(firstStage?.status ?? "") ||
      (data.tournament.registrationPolicy === "solo_v2" &&
        data.tournament.rosterStatus !== "locked")
    ) {
      return null;
    }
    return { event: "mark_ready", label: "Tandai Ready", success: "Tournament siap dimulai." };
  }
  if (status === "ready") {
    return { event: "start", label: "Mulai Tournament", success: "Tournament dimulai." };
  }
  if (
    status === "ongoing" &&
    data.stages.length > 0 &&
    data.stages.every((stage) => ["completed", "locked"].includes(stage.status))
  ) {
    return { event: "complete", label: "Selesaikan Tournament", success: "Tournament selesai." };
  }
  return null;
}
