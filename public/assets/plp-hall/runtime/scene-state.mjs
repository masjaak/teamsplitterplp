export const clamp = (n, min = 0, max = 1) => Math.min(max, Math.max(min, n));
export const phase = (p, start, end) => clamp((p - start) / (end - start));
export const mix = (a, b, p) => a + (b - a) * p;

export function heroProgress(y, top, pinnedTravel, viewport) {
  const travel = Math.max(0, y - top);
  return clamp(travel <= pinnedTravel
    ? 0.9 * travel / pinnedTravel
    : 0.9 + 0.1 * (travel - pinnedTravel) / viewport);
}

export function heroState(p, height, width, mobile) {
  const smooth = (t) => t * t * (3 - 2 * t);
  const expand = smooth(phase(p, 0.15, 0.45));
  const focus = smooth(phase(p, 0.45, 0.75));
  const settle = Math.sin(phase(p, 0.35, 0.75) * Math.PI);
  return {
    state: p < 0.15 ? "S0" : p < 0.45 ? "S1" : p < 0.75 ? "S2" : p < 0.9 ? "S3" : "S4",
    expand,
    focus,
    stageTop: mix(height * (mobile ? 0.66 : 0.74), 0, expand),
    stageInset: mix(width * 0.04, 0, expand),
    stageBottom: mix(20, 0, expand),
    radius: mix(26, 0, expand),
    introOpacity: 1 - smooth(phase(p, 0.15, 0.32)),
    introY: -height * 0.35 * smooth(phase(p, 0.15, 0.45)),
    cardsX: mix(width * (mobile ? 0.055 : 0.025), -width * (mobile ? 0.035 : 0.012), expand),
    cardsY: mix(height * 0.53, height * (mobile ? 0.43 : 0.10), expand) - settle * (mobile ? 0 : 6),
    cardsScale: mix(0.9, 1, expand),
    cardsRotate: mix(3, 0, expand) - settle * 0.8,
    ranksX: mix(-width * 0.025, width * (mobile ? 0.025 : 0.005), expand),
    ranksY: mix(height * 0.51, height * (mobile ? 0.07 : 0.015), expand) - settle * (mobile ? 0 : 9),
    ranksScale: mix(0.91, 1, expand) + settle * 0.008,
    ranksRotate: mix(-2.5, 0, expand) + settle * 0.6,
  };
}

export function appState(p) {
  const b = phase(p, 0.2, 0.44),
    c = phase(p, 0.56, 0.8);
  const result = {
    active: p < 0.34 ? 0 : p < 0.68 ? 1 : 2,
    panels: [
      {
        x: mix(0, -110, b) - c * 20,
        y: mix(0, -30, b) - c * 10,
        scale: mix(1, 0.88, b) - c * 0.03,
        rotate: mix(0, -2.5, b),
        opacity: mix(1, 0.52, b),
        z: 1,
      },
      {
        x: mix(62, 0, b) - c * 80,
        y: mix(30, 0, b) - c * 28,
        scale: mix(0.92, 1, b) - c * 0.1,
        rotate: mix(2.5, 0, b) - c * 2,
        opacity: mix(0.65, 1, b) - c * 0.45,
        z: p > 0.34 ? 4 : 0,
      },
      {
        x: mix(105, 0, c),
        y: mix(58, 0, c),
        scale: mix(0.86, 1, c),
        rotate: mix(4, 0, c),
        opacity: mix(0.45, 1, c),
        z: p > 0.68 ? 5 : -1,
      },
    ],
  };
  result.panels[result.active].opacity = 1;
  result.panels[result.active].z = 6;
  return result;
}

export function closingState(p, width, height, textWidth) {
  return {
    state:
      p < 0.1
        ? "C0"
        : p < 0.43
          ? "C1"
          : p < 0.57
            ? "C2"
            : p < 0.78
              ? "C3"
              : p < 0.88
                ? "C4"
                : "C5",
    textX: mix(width * 0.72, -textWidth - width * 0.15, phase(p, 0, 0.48)),
    textOpacity: 1 - phase(p, 0.43, 0.5),
    symbolOpacity: phase(p, 0.42, 0.5) * (1 - phase(p, 0.58, 0.65)),
    symbolScale: mix(0.9, 1, phase(p, 0.42, 0.56)),
    circleScale:
      (Math.hypot(width, height) / 128) * 1.05 * phase(p, 0.58, 0.82),
    finalOpacity: phase(p, 0.84, 0.94),
    finalY: mix(24, 0, phase(p, 0.84, 0.94)),
  };
}
