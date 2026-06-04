import { MapPinned, Upload } from "lucide-react";

interface EmptyStateProps {
  loading: boolean;
  onFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export function EmptyState({ loading, onFile }: EmptyStateProps) {
  return (
    <div className="soft-card-empty flex min-h-[58vh] flex-col items-center justify-center px-6 py-16 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-[24px] border border-[var(--line)] bg-[var(--surface)]">
        <MapPinned className="h-9 w-9 text-[var(--ink-muted)]" />
      </div>

      <h2 className="mt-7 text-2xl font-semibold tracking-tight text-[var(--ink)] md:text-3xl">
        Upload Member Data
      </h2>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--ink-secondary)]">
        Import your Excel file to visualize member distribution across Indonesia.
      </p>

      <label className="mt-7 inline-flex cursor-pointer items-center gap-2 rounded-[14px] bg-[var(--action)] px-6 py-3 text-sm font-semibold text-white shadow-[0_6px_18px_-8px_rgba(30,36,48,0.45)] transition-colors hover:bg-[var(--action-hover)]">
        <Upload className="h-4 w-4" />
        {loading ? "Processing..." : "Upload Excel File"}
        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={onFile}
          className="hidden"
          disabled={loading}
        />
      </label>
      <p className="mt-3 text-xs text-[var(--ink-muted)]">Required columns: Name, City, Province</p>
    </div>
  );
}
