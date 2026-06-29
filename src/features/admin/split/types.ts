import type { BrandedTeam } from "@/lib/branded-teams";
import type { CoreRole, Player } from "@/lib/players";
import type { SplitResult } from "@/lib/team-splitter";

export type SplitSlotAssignHandler = (
  player: Player,
  teamName: string,
  role: CoreRole,
  knownTeamNames: string[],
) => Promise<void>;

export type SplitResultSectionProps = {
  result: SplitResult | null;
  brandedSelection: BrandedTeam[];
  players: Player[];
  onAddManualPlayer: () => void;
  onSplit: () => void;
  onReshuffle: () => void;
  onReset: () => void;
  onCopyWhatsApp: () => void;
  onExportCsv: () => void;
  onAssignSlot: SplitSlotAssignHandler;
  onReservePlayer: (player: Player) => Promise<void>;
};
