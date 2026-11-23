import { phase } from "./scene-state.mjs";

export function heroReveal(progress, reduced = false) {
  const smooth = t => t * t * (3 - 2 * t);
  const reveal = smooth(phase(progress, 0.02, 0.75));
  return {
    scale: reduced ? 1.18 : 1 + 0.18 * reveal,
    rotation: reduced ? 0 : (16 * Math.PI / 180) * reveal,
    ring: reduced ? 0.55 : smooth(phase(progress, 0.15, 0.60)),
  };
}
