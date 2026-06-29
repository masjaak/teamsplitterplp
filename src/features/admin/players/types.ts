import type { Room } from "@/lib/rooms";
import type { Player } from "@/lib/players";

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

export type PlayerRosterFilterTab = "all" | "Ready" | "Tentative" | "Cadangan" | "Invalid";

export type PlayerRosterSectionProps = {
  players: Player[];
  loading: boolean;
  refreshing: boolean;
  playersLoadError: string | null;
  incompleteTeams: string[];
  roomCode: string;
  onRefresh: () => Promise<void>;
  onToggleValid: (player: Player) => void;
  onDelete: (player: Player) => void;
  onChangeStatus: (player: Player, nextStatus: string) => void;
  onPromote: (player: Player, teamName: string) => void;
  onSubstituteConfirm: (
    outgoing: Player,
    incoming: Player,
    outgoingStatus: "Batal" | "No-show",
  ) => Promise<boolean>;
  onPlayerEdited: (player: Player) => void;
};
