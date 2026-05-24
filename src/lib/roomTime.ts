// Re-export pure roomTime helpers from convex/ so the UI can use the same
// datetime + state-machine logic as the server. Single source of truth.
export {
  TZ_OFFSET,
  TZ_OFFSET_MINUTES,
  tzOffsetForLabel,
  nextDefaultSchedule,
  formatRoomSchedule,
  formatTimeInTz,
  getRoomEffectiveStatus,
  type TzLabel,
  type RoomLike,
  type EffectiveReason,
  type EffectiveStatus,
} from "../../convex/roomTime";
