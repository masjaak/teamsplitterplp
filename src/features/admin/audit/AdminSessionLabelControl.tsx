import { Lock } from "lucide-react";
import type { AdminSessionLabelControlProps } from "./types";

export function AdminSessionLabelControl({ value }: AdminSessionLabelControlProps) {
  return (
    <div
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--ink-secondary)]"
      title="Identitas admin yang sedang login — tercatat di Riwayat Admin."
    >
      <Lock className="h-3 w-3 text-[var(--ink-muted)]" aria-hidden />
      Admin aktif: <span className="text-[var(--ink)]">{value}</span>
    </div>
  );
}
