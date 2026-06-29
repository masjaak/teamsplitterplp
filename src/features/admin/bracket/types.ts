import type { BrandedTeam } from "@/lib/branded-teams";
import type { Player } from "@/lib/players";
import type { SplitResult } from "@/lib/team-splitter";

export type BracketAdminSectionProps = {
  roomCode: string;
  roomId: string;
  roomTitle: string;
  splitResult: SplitResult | null;
  brandedSelection: BrandedTeam[];
  players: Player[];
  actorLabel: string;
  roomMatchAt?: string;
  roomTz?: string;
};
