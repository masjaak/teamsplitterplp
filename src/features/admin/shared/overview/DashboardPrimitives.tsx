import type { ComponentType } from "react";

type Tone = "ink" | "emerald" | "amber";

const TONE_STYLES: Record<Tone, { bg: string; text: string; stroke: string; fill: string }> = {
  ink: { bg: "bg-[var(--ink)]/8", text: "text-[var(--ink)]", stroke: "#0f2742", fill: "#0f2742" },
  emerald: {
    bg: "bg-emerald-500/15",
    text: "text-emerald-700",
    stroke: "#047857",
    fill: "#047857",
  },
  amber: {
    bg: "bg-amber-500/15",
    text: "text-amber-700",
    stroke: "#b45309",
    fill: "#b45309",
  },
};

export function Widget({
  icon: Icon,
  label,
  value,
  sub,
  trend,
  tone,
}: {
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
  value: number;
  sub: string;
  trend?: number[];
  tone: Tone;
}) {
  const style = TONE_STYLES[tone];
  return (
    <div className="soft-card flex h-full min-h-[172px] flex-col p-4">
      <div className="flex items-center gap-2">
        <div
          className={
            "inline-flex h-7 w-7 items-center justify-center rounded-lg " +
            style.bg +
            " " +
            style.text
          }
        >
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </div>
        <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
          {label}
        </p>
      </div>
      <p className="mt-2 text-2xl font-bold leading-none text-[var(--ink)]">{value}</p>
      <p className="mt-1.5 min-h-8 text-[11px] leading-snug text-[var(--ink-muted)]">{sub}</p>
      <Sparkline values={trend ?? []} tone={tone} />
    </div>
  );
}

function Sparkline({ values, tone }: { values: number[]; tone: Tone }) {
  const cleanValues = values.length > 0 ? values : [0, 0, 0, 0, 0, 0, 0];
  const hasSignal = cleanValues.some((value) => value > 0);
  const max = Math.max(...cleanValues, 1);
  const min = Math.min(...cleanValues);
  const range = Math.max(max - min, 1);
  const width = 160;
  const height = 52;
  const step = cleanValues.length > 1 ? width / (cleanValues.length - 1) : width;
  const points = cleanValues.map((value, index) => ({
    x: index * step,
    y: hasSignal ? height - 8 - ((value - min) / range) * (height - 18) : height / 2,
  }));
  const linePath = buildSmoothPath(points);
  const areaPath = `${linePath} L ${width},${height - 4} L 0,${height - 4} Z`;
  const style = TONE_STYLES[tone];

  return (
    <div className="mt-auto pt-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[52px] w-full text-[var(--ink-muted)]"
        role="img"
        aria-label={hasSignal ? "Trend 7 hari" : "Belum ada data 7 hari"}
        preserveAspectRatio="none"
      >
        <path d={areaPath} fill={style.fill} opacity={hasSignal ? "0.08" : "0"} />
        <path
          d={linePath}
          fill="none"
          stroke={style.stroke}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={hasSignal ? undefined : "5 6"}
          opacity={hasSignal ? "0.92" : "0.35"}
        />
      </svg>
      {!hasSignal ? (
        <p className="mt-1 text-[10px] font-semibold text-[var(--ink-muted)]">
          Belum ada data 7 hari.
        </p>
      ) : null}
    </div>
  );
}

export function MultiLineChart({ series }: { series: Array<{ values: number[]; color: string }> }) {
  const width = 640;
  const height = 220;
  const cleanSeries = series.map((item) => ({
    ...item,
    values: item.values.length > 0 ? item.values : [0, 0, 0, 0, 0, 0, 0],
  }));
  const allValues = cleanSeries.flatMap((item) => item.values);
  const hasSignal = allValues.some((value) => value > 0);
  const max = Math.max(...allValues, 1);
  const min = Math.min(...allValues);
  const range = Math.max(max - min, 1);

  return (
    <div className="mt-5">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[220px] w-full"
        role="img"
        aria-label={hasSignal ? "Activity overview 7 hari" : "Belum ada activity 7 hari"}
        preserveAspectRatio="none"
      >
        <path d={`M 0 ${height - 26} H ${width}`} stroke="rgba(15,39,66,0.12)" />
        {cleanSeries.map((item, seriesIndex) => {
          const step = item.values.length > 1 ? width / (item.values.length - 1) : width;
          const points = item.values.map((value, index) => ({
            x: index * step,
            y: hasSignal ? height - 28 - ((value - min) / range) * (height - 56) : height / 2,
          }));
          return (
            <path
              key={`${item.color}-${seriesIndex}`}
              d={buildSmoothPath(points)}
              fill="none"
              stroke={item.color}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={hasSignal ? undefined : "6 7"}
              opacity={hasSignal ? 0.9 : 0.35}
            />
          );
        })}
      </svg>
      {!hasSignal ? (
        <p className="mt-2 text-xs font-semibold text-[var(--ink-muted)]">
          Belum ada data activity dalam 7 hari.
        </p>
      ) : null}
    </div>
  );
}

export function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}

function buildSmoothPath(points: Array<{ x: number; y: number }>) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x},${points[0].y}`;
  const commands = [`M ${points[0].x},${points[0].y}`];
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const current = points[i];
    const controlOffset = (current.x - prev.x) / 2;
    commands.push(
      `C ${prev.x + controlOffset},${prev.y} ${current.x - controlOffset},${current.y} ${current.x},${current.y}`,
    );
  }
  return commands.join(" ");
}

export function Pill({ label, tone }: { label: string; tone: Tone }) {
  const style = TONE_STYLES[tone];
  return (
    <span
      className={
        "inline-flex items-center rounded-full border border-[var(--line)] px-2.5 py-1 text-xs font-bold " +
        style.bg +
        " " +
        style.text
      }
    >
      {label}
    </span>
  );
}

export function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <p className="text-lg font-bold leading-none text-[var(--ink)]">{value}</p>
      <p className="mt-1 text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </p>
    </div>
  );
}
