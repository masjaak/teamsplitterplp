import type { Room } from "@/lib/rooms";

export type ManualAddTab = "database" | "profile" | "manual";

export type ManualPlayerFormState = {
  displayName: string;
  nickname: string;
  mlbbId: string;
  rank: string;
  rankStars: string;
  mainRole: string;
  secondaryRole: string;
};

export type ManualPlayerDialogProps = {
  room: Room;
  validCount: number;
  onClose: () => void;
  onAdded: () => void;
};
