import type { Id } from "./_generated/dataModel";

export type RoomId = Id<"rooms">;
export type RoomStorageId = Id<"_storage">;

export type CreateRoomArgs = {
  adminToken: string;
  title?: string;
  matchTime?: string;
  registrationDeadline?: string;
  maxPlayers?: number;
  closedMessage?: string;
  customRoomCode?: string;
  matchAt?: string;
  registrationDeadlineAt?: string;
  registrationStartsAt?: string;
  timezoneLabel?: string;
  teamJoinEnabled?: boolean;
};

export type UpdateRoomArgs = {
  adminToken: string;
  id: RoomId;
  patch: {
    title?: string;
    matchTime?: string;
    registrationDeadline?: string;
    maxPlayers?: number;
    closedMessage?: string;
    status?: string;
    matchAt?: string;
    registrationDeadlineAt?: string;
    registrationStartsAt?: string;
    timezoneLabel?: string;
    teamJoinEnabled?: boolean;
  };
};

export type AdminRoomArgs = { adminToken: string; id: RoomId };
export type AdminRoomCodeArgs = { adminToken: string; roomCode: string };
export type AdminTokenArgs = { adminToken: string };
export type SetRoomOgImageArgs = AdminRoomCodeArgs & { storageId: RoomStorageId };
export type SetRoomWinnerPhotoArgs = AdminRoomCodeArgs & {
  slot: "landscape" | "portrait";
  storageId: RoomStorageId;
};
export type ClearRoomWinnerPhotoArgs = AdminRoomCodeArgs & { slot: "landscape" | "portrait" };
