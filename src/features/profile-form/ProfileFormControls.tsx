export function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <dt className="text-xs font-semibold text-[var(--ink-muted)]">{label}</dt>
      <dd className="text-right text-[var(--ink)]">{value}</dd>
    </div>
  );
}

export function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
        {required && <span className="ml-1 text-destructive">*</span>}
      </p>
      {children}
    </div>
  );
}

export function RadioCard({
  checked,
  onSelect,
  title,
  desc,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  desc: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={
        "rounded-2xl border p-4 text-left transition-colors " +
        (checked
          ? "border-[var(--ink)] bg-[var(--surface-frame)]"
          : "border-[var(--line)] hover:border-[var(--line-strong)]")
      }
      aria-pressed={checked}
    >
      <div className="flex items-start gap-3">
        <span
          className={
            "mt-0.5 inline-block h-4 w-4 shrink-0 rounded-full border-2 " +
            (checked
              ? "border-[var(--ink)] bg-[var(--ink)]"
              : "border-[var(--line-strong)] bg-transparent")
          }
        />
        <div>
          <p className="text-sm font-semibold text-[var(--ink)]">{title}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">{desc}</p>
        </div>
      </div>
    </button>
  );
}
