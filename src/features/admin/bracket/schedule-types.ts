export type ScheduleMatchView = {
  _id: string;
  stageId: string;
  matchKey: string;
  matchNumber?: number;
  group?: string;
  participantAId?: string;
  participantBId?: string;
  isBroadcast?: boolean;
  bestOf: number;
  status: string;
  scheduledAt?: number;
  scheduleSource?: "manual" | "auto";
  scheduleRevision?: number;
};

export type SchedulePanelData = {
  tournament: { _id: string; revision: number; status: string };
  room?: { timezoneLabel?: string; matchAt?: string };
  stages?: Array<{ _id: string; schedulePlanningConfig?: string }>;
  participants?: Array<{ _id: string; displayName: string }>;
  matches: ScheduleMatchView[];
};
