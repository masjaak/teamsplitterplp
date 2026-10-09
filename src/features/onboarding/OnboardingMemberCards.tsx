import type { SafeRow } from "./types";

export function RowPreview({ row }: { row: SafeRow }) {
  return (
    <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-sm">
      <Field label="Nickname MLBB" value={row.mlbbNickname ?? row.plpUsername} />
      <Field label="Role" value={row.role} />
      <Field label="Rank" value={row.rank} />
      <Field label="ID MLBB" value={row.mlbbId} />
      {row.emailMasked && <Field label="Email" value={row.emailMasked} />}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <span className="text-xs text-[var(--ink-muted)]">{label}</span>
      <span className="text-[var(--ink)]">{value}</span>
    </div>
  );
}

export function InfoCard({ icon, title, body }: { icon?: React.ReactNode; title: string; body: string }) {
  return (
    <div className="soft-card p-5">
      <div className="flex items-center gap-2">
        {icon}
        <h2 className="text-base font-bold text-[var(--ink)]">{title}</h2>
      </div>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">{body}</p>
    </div>
  );
}
