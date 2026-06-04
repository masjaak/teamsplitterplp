import { motion } from "framer-motion";
import { MapPinned, Upload } from "lucide-react";

interface EmptyStateProps {
  loading: boolean;
  onFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export function EmptyState({ loading, onFile }: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex min-h-[60vh] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-6 text-center"
    >
      <div className="relative mb-6">
        <div className="absolute inset-0 animate-pulse rounded-full bg-emerald-500/20 blur-2xl" />
        <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-white/10 bg-white/5">
          <MapPinned className="h-10 w-10 text-emerald-400" />
        </div>
      </div>

      <h2 className="text-2xl font-semibold text-white">Upload Member Data</h2>
      <p className="mt-2 max-w-sm text-sm text-gray-400">
        Import your Excel file to visualize member distribution across Indonesia.
      </p>

      <label className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-emerald-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-emerald-500">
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
      <p className="mt-3 text-xs text-gray-600">Required columns: Name, City, Province</p>
    </motion.div>
  );
}
