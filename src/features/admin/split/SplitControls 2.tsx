import { UserPlus } from "lucide-react";
import type { Player } from "@/lib/players";
import type { SplitResult } from "@/lib/team-splitter";

export function SplitControls({
  players,
  result,
  onAddManualPlayer,
  onSplit,
  onReshuffle,
  onReset,
  onCopyWhatsApp,
  onExportCsv,
}: {
  players: Player[];
  result: SplitResult | null;
  onAddManualPlayer: () => void;
  onSplit: () => void;
  onReshuffle: () => void;
  onReset: () => void;
  onCopyWhatsApp: () => void;
  onExportCsv: () => void;
}) {
  const registeredTeamCount = new Set(
    players.map((p) => (p.registered_team_name ?? "").trim()).filter(Boolean),
  ).size;

  return (
    <section className="mb-6 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={onAddManualPlayer}
        className="btn-secondary inline-flex items-center gap-2"
      >
        <UserPlus className="h-4 w-4" aria-hidden />
        Tambah Player Manual
      </button>
      <button onClick={onSplit} className="btn-primary">
        Split Team
      </button>
      <button onClick={onReshuffle} className="btn-secondary" disabled={!result}>
        Acak Ulang
      </button>
      <button onClick={onReset} className="btn-secondary" disabled={!result}>
        Reset Teams
      </button>
      <button onClick={onCopyWhatsApp} className="btn-secondary" disabled={!result}>
        Copy ke WhatsApp
      </button>
      <button onClick={onExportCsv} className="btn-secondary">
        Export Player List
      </button>
      {registeredTeamCount > 0 && (
        <span className="ml-1 inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900">
          🔒 {registeredTeamCount} tim terdaftar otomatis dijaga utuh saat split
        </span>
      )}
    </section>
  );
}
