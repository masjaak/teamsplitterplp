const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function sectionProgress(scrollY: number, top: number, travel: number) {
  if (travel <= 0) return scrollY < top ? 0 : 1;
  return clamp((scrollY - top) / travel);
}

export function advanceHeroProgress(
  current: number,
  target: number,
  elapsedMs: number,
  ready: boolean,
  reduced = false,
) {
  if (reduced) return target;
  if (!ready || Math.abs(target - current) < 0.0001) return current;
  return current + (target - current) * (1 - Math.exp(-Math.min(elapsedMs, 50) / 65));
}
