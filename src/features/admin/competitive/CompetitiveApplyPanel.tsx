import type {
  BalancedCompetitiveTeamGeneration,
  CompetitiveApplyPreview,
} from "@/features/admin/competitive/types";

export function CompetitiveApplyPanel({
  generation,
  applyPreview,
  disabled,
  saving,
  applying,
  onApply,
}: {
  generation: BalancedCompetitiveTeamGeneration;
  applyPreview: CompetitiveApplyPreview | undefined;
  disabled: boolean;
  saving: boolean;
  applying: boolean;
  onApply: () => void;
}) {
  return (
    <div className="rounded-[12px] border border-amber-300/70 bg-amber-50/80 p-4">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div>
          <h3 className="text-sm font-semibold text-amber-950">
            Terapkan ke Hasil Split Team utama
          </h3>
          <p className="mt-1 text-sm text-amber-900">
            Ganti Hasil Split Team utama dengan Team Kompetitif yang aktif.
          </p>
          <p className="mt-1 text-xs text-amber-800">
            {applyPreview
              ? `${applyPreview.appliedPlayerCount} player siap diterapkan dari ${applyPreview.teamCount} team.${
                  applyPreview.existingAssignments > 0
                    ? ` ${applyPreview.existingAssignments} assignment lama akan diganti.`
                    : ""
                }`
              : "Memeriksa status apply..."}
          </p>
        </div>
        <button
          type="button"
          onClick={onApply}
          disabled={disabled || saving || applying || !generation}
          className="inline-flex min-h-10 w-full items-center justify-center whitespace-normal rounded-[10px] bg-amber-600 px-4 py-2 text-center text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50 md:w-auto md:justify-self-end"
        >
          {applying ? "Menerapkan..." : "Terapkan ke Hasil Split Team"}
        </button>
      </div>
    </div>
  );
}
