export function TournamentFormatSummary({
  eligibleLabel,
  eligibleCount,
  selectedLabel,
  selectedCount,
  reserveCount,
  invalidCount,
  byeCount,
}: {
  eligibleLabel: string;
  eligibleCount: number;
  selectedLabel: string;
  selectedCount: number;
  reserveCount: number;
  invalidCount: number;
  byeCount: number | string;
}) {
  return (
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {[
        [eligibleLabel, eligibleCount],
        [selectedLabel, selectedCount],
        ["Reserve", reserveCount],
        ["Invalid", invalidCount],
        ["BYE", byeCount],
      ].map(([title, value]) => (
        <div
          key={title}
          className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"
        >
          <p className="text-xs text-[var(--ink-muted)]">{title}</p>
          <p className="mt-2 text-2xl font-bold">{value}</p>
        </div>
      ))}
    </section>
  );
}
