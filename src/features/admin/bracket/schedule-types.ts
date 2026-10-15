export type ScheduleMatchView = {
  _id: string;
  stageId: string;
  matchKey: string;
  matchNumber?: number;
  bestOf: number;
  status: string;
  scheduledAt?: number;
  scheduleSource?: "manual" | "auto";
  scheduleRevision?: number;
};

export type SchedulePanelData = {
  tournament: { _id: string; revision: number; status: string };
  room?: { timezoneLabel?: string; matchAt?: string };
  matches: ScheduleMatchView[];
};
