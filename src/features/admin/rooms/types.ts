import type { Room } from "@/lib/rooms";

export type RoomStats = {
  total: number;
  valid: number;
  ready: number;
  tentative: number;
  cadangan: number;
  complete: number;
  waiting: number;
};

export type RoomSectionProps = {
  rooms: Room[];
  selectedRoom: Room | null;
  loading: boolean;
  onSelect: (id: string) => void;
  onCreated: (id: string) => void;
  onChanged: () => void;
};
