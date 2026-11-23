const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function activityFrame(progress: number, count: number) {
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
      y: index * 52 + (1 - eased) * 760,
      rotation: [-4, 3, 0][index],
      visible: index === 0 || t > 0,
    };
  });
  return { active, cards };
}
