const clamp = (value: number) => Math.max(0, Math.min(1, value));
const DESKTOP_STAGE = 760;

/** Pinned desktop stage: the approved 760px stage at 80px from 760px windows up; below that it
 * fits the window (16px margins) so short laptop windows still get the stacking cards. */
export function desktopActivityGeometry(viewportHeight: number) {
  if (viewportHeight >= DESKTOP_STAGE) return { top: 80, stage: DESKTOP_STAGE, cardMin: 600 };
  const top = 16;
  const stage = viewportHeight - top * 2;
  return { top, stage, cardMin: Math.min(600, stage - 160) };
}

export function shouldEnhanceActivity(
  width: number,
  height: number,
  cardHeight: number,
  count: number,
  keyboard: boolean,
  reducedMotion: boolean,
) {
  if (keyboard || reducedMotion || count < 2) return false;
  if (width >= 960) {
    // Enhanced cards get min-height cardMin; using max() gives one answer in both modes.
    const { stage, cardMin } = desktopActivityGeometry(height);
    const card = Math.max(cardHeight, cardMin);
    if (height >= DESKTOP_STAGE) return height >= card + 160;
    return stage >= card + (Math.min(count, 3) - 1) * 52;
  }
  const stackOffset = Math.min(52, Math.max(24, height * 0.06));
  const stackHeight = cardHeight + (Math.min(count, 3) - 1) * stackOffset;
  return height >= stackHeight + 32;
}

export function activityFrame(
  progress: number,
  count: number,
  entryDistance = 760,
  stackOffset = 52,
) {
  const p = clamp(progress);
  const length = Math.min(3, Math.max(0, count));
  const timeline = length === 2 ? p * 0.48 : p;
  const entering =
    (timeline > 0.12 && timeline < 0.38) || (length > 2 && timeline > 0.48 && timeline < 0.76);
  const active =
    length === 0
      ? -1
      : entering
        ? -1
        : timeline >= 0.76 && length > 2
          ? 2
          : timeline >= 0.38 && length > 1
            ? 1
            : 0;
  const cards = Array.from({ length }, (_, index) => {
    const start = index === 1 ? 0.12 : 0.48;
    const end = index === 1 ? 0.38 : 0.76;
    const t = index === 0 ? 1 : clamp((timeline - start) / (end - start));
    const eased = t * t * (3 - 2 * t);
    return {
      y: index * stackOffset + (1 - eased) * entryDistance,
      rotation: [-4, 3, 0][index],
      visible: index === 0 || t > 0,
    };
  });
  return { active, cards };
}
