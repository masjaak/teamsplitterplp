import { CountUp } from "./CountUp";

interface CoverageHeroProps {
  totalMembers: number;
  totalCities: number;
  totalProvinces: number;
  uploadedAt: Date | null;
}

function fmtDate(d: Date) {
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}
function fmtTime(d: Date) {
  return d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

export function CoverageHero({
  totalMembers,
  totalCities,
  totalProvinces,
  uploadedAt,
}: CoverageHeroProps) {
  const items = [
    { value: totalMembers, label: "Members" },
    { value: totalCities, label: "Cities" },
    { value: totalProvinces, label: "Provinces" },
  ];

  return (
    <section className="soft-card-lg text-center">
      <p className="eyebrow">Indonesia Coverage</p>

      <div className="mx-auto mt-6 flex max-w-2xl items-stretch justify-center divide-x divide-[var(--line)]">
        {items.map((it) => (
          <div key={it.label} className="flex-1 px-4">
            <p className="text-4xl font-semibold tracking-tight text-[var(--ink)] md:text-5xl">
              <CountUp value={it.value} />
            </p>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">{it.label}</p>
          </div>
        ))}
      </div>

      <p className="mt-6 text-sm text-[var(--ink-secondary)]">
        Representing community members across Indonesia
      </p>

      {uploadedAt && (
        <p className="mt-4 text-xs text-[var(--ink-muted)]">
          Last updated · {fmtDate(uploadedAt)} • {fmtTime(uploadedAt)} WIB
        </p>
      )}
    </section>
  );
}
