export type PortalFrame = {
  p: number;
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  visible: boolean;
  label: number;
  title: number;
  copy: number;
  image: number;
  details: number;
};

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const phase = (progress: number, start: number, end: number) =>
  smooth((progress - start) / (end - start));
const mix = (from: number, to: number, progress: number) => from + (to - from) * progress;

export function portalFrame(progress: number, width: number, height: number): PortalFrame {
  const p = clamp(progress);
  const phone = width <= 600;
  const portrait = width < 960 && !phone;
  const landscape = width >= 960 && width < 1200;
  const reference = phone
    ? [390, 844]
    : portrait
      ? [768, 1024]
      : landscape
        ? [1024, 768]
        : [1440, 900];
  const sx = width / reference[0];
  const sy = height / reference[1];
  const origin = phone
    ? [90, 475, 210, 72, 18]
    : portrait
      ? [230, 594, 308, 80, 20]
      : landscape
        ? [350, 520, 324, 80, 20]
        : [480, 600, 480, 112, 24];
  const middle = phone
    ? [24, 290, 342, 430, 24]
    : portrait
      ? [84, 324, 600, 576, 24]
      : landscape
        ? [100, 210, 824, 450, 24]
        : [210, 300, 1020, 500, 28];
  const compact = phone || portrait || landscape;
  const inset = compact ? 8 : 12;
  const scale = ([x, y, w, h, radius]: number[]) => [x * sx, y * sy, w * sx, h * sy, radius];
  const seed = compact
    ? [origin[0] + origin[2] / 4, origin[1] + origin[3] / 4, origin[2] / 2, origin[3] / 2, 18]
    : [610, 625, 220, 64, 18];
  const keys: Array<[number, number[]]> = [
    [0.18, scale([origin[0] + origin[2] / 2, origin[1] + origin[3] / 2, 0, 0, 0])],
    [0.22, scale(seed)],
    [0.3, scale(origin)],
    [0.5, scale(middle)],
    [0.7, [inset, inset, width - inset * 2, height - inset * 2, compact ? 6 : 8]],
    [0.8, [0, 0, width, height, 0]],
  ];
  let box = keys[0][1];
  for (let i = 1; i < keys.length; i += 1) {
    const [start, from] = keys[i - 1];
    const [end, to] = keys[i];
    if (p >= start) box = from.map((value, index) => mix(value, to[index], phase(p, start, end)));
    if (p < end) break;
  }
  const [x, y, frameWidth, frameHeight, radius] = box;
  return {
    p,
    x,
    y,
    width: frameWidth,
    height: frameHeight,
    radius,
    visible: p > 0.18,
    label: phase(p, 0.62, 0.7),
    title: p <= 0.7 ? 0.4 * phase(p, 0.64, 0.7) : mix(0.4, 1, phase(p, 0.7, 0.85)),
    copy: p <= 0.85 ? 0.85 * phase(p, 0.72, 0.85) : mix(0.85, 1, phase(p, 0.85, 1)),
    image:
      p <= 0.7
        ? 0.18 * phase(p, 0.68, 0.7)
        : p <= 0.85
          ? mix(0.18, 0.8, phase(p, 0.7, 0.85))
          : mix(0.8, 1, phase(p, 0.85, 1)),
    details: p <= 0.85 ? 0.4 * phase(p, 0.8, 0.85) : mix(0.4, 1, phase(p, 0.85, 1)),
  };
}
