export const motion = { join: 420, joinExit: 390, liquid: 500, liquidExit: 430 };
export const geometry = { height: 48, radius: 14, joinInset: 4, liquidInset: 1, segment: 40, playScale: .8 };

const clamp = value => Math.max(0, Math.min(1, value));
const phase = (p, start, end) => clamp((p - start) / (end - start));
const smooth = p => p * p * (3 - 2 * p);
export const radialProgress = p => smooth(clamp(p));

export function ease(t) {
  // Invert x for the shared cubic-bezier(.22,1,.36,1) fill curve.
  let low = 0, high = 1;
  for (let i = 0; i < 16; i++) {
    const m = (low + high) / 2;
    if (3 * .22 * m * (1 - m) ** 2 + 3 * .36 * m * m * (1 - m) + m ** 3 < t) low = m;
    else high = m;
  }
  const m = (low + high) / 2;
  return t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - m) ** 3;
}

export function joinGeometry(width, height, progress, reduced = false, labelWidth = 130) {
  const m = reduced ? 0 : progress, scale = geometry.playScale;
  const playEnd = (width - (12 * scale + 12 + labelWidth)) / 2;
  const playRest = width - geometry.joinInset - geometry.segment / 2 - 6 * scale;
  const movement = smooth(phase(m, .2, .65));
  const labelMovement = smooth(phase(m, .22, .65));
  return {
    sourceX: (width - 2 * geometry.joinInset - geometry.segment) * (1 - ease(progress)),
    playX: playRest + (playEnd - playRest) * movement - geometry.joinInset,
    playY: height / 2 - 7 * scale - geometry.joinInset,
    labelX: 16 + (playEnd + 12 * scale + 12 - 16) * labelMovement - geometry.joinInset,
    labelY: (height - 20.3) / 2 - geometry.joinInset,
    labelOpacity: reduced ? 1 : 1 - smooth(phase(progress, 0, .25)) + smooth(phase(progress, .65, 1)),
    scale,
  };
}

export function circleGeometry(width, height, exit = false) {
  const x = exit ? 0 : .55 * width, y = exit ? height : 6;
  return { x, y, radius: Math.max(...[0, width].flatMap(cx => [0, height].map(cy => Math.hypot(cx - x, cy - y)))) + 1 };
}

export function outsideCircle(width, height, x, y, radius) {
  return `M0 0H${width}V${height}H0Z M${x - radius} ${y}a${radius} ${radius} 0 1 0 ${2 * radius} 0a${radius} ${radius} 0 1 0 ${-2 * radius} 0Z`;
}
