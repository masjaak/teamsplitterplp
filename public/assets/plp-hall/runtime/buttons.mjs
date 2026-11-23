import { motion, geometry, radialProgress, joinGeometry, circleGeometry, outsideCircle } from './button-geometry.mjs';

let nextId = 0;
export function mountButtons(root = document) {
  const abort = new AbortController(), signal = abort.signal;
  const hover = matchMedia('(hover: hover) and (pointer: fine)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const states = new Map(), active = new Set();
  let frame = 0;
  const svgNS = 'http://www.w3.org/2000/svg';
  function svgNode(tag, attrs = {}, parent) {
    const node = document.createElementNS(svgNS, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    parent?.append(node);
    return node;
  }
  const isReduced = () => reduced.matches || document.body.classList.contains('no-motion');
  const unavailable = el => el.matches(':disabled,[aria-disabled="true"]') || !!el.closest('[inert]');

  for (const el of root.querySelectorAll('[data-plp-button]')) {
    if (el.querySelector('.plp-button-art')) continue;
    const label = el.getAttribute("aria-label") || el.textContent.trim();
    const family = el.dataset.plpButton;
    const name = document.createElement('span');
    name.className = 'plp-button-name'; name.textContent = label;
    const svg = svgNode('svg', { class: 'plp-button-art', 'aria-hidden': 'true', focusable: 'false' });
    const id = `plp-button-${++nextId}`, defs = svgNode('defs', {}, svg);
    const clip = svgNode('clipPath', { id, clipPathUnits: 'userSpaceOnUse' }, defs);
    const mask = svgNode('rect', {}, clip), shell = svgNode('rect', { class: 'plp-shell' }, svg);
    const inner = svgNode('g', { 'clip-path': `url(#${id})` }, svg);
    const surface = family === 'liquid' ? svgNode('path', { class: 'plp-neutral', 'fill-rule': 'evenodd' }, inner) : null;
    function text(parent, className) {
      const foreign = svgNode('foreignObject', { class: className, height: 24 }, parent);
      const span = document.createElement('span'); span.className = 'plp-label'; span.textContent = label;
      foreign.append(span); return foreign;
    }
    const baseLabel = text(inner, 'plp-base-label');
    const paint = svgNode('g', {}, inner);
    const colorClip = svgNode('clipPath', { id: `${id}-paint`, clipPathUnits: 'userSpaceOnUse' }, defs);
    const reveal = svgNode(family === 'join' ? 'rect' : 'circle', {}, colorClip);
    paint.setAttribute('clip-path', `url(#${id}-paint)`);
    if (family === 'join') svgNode('rect', { class: 'plp-yellow', width: '100%', height: '100%' }, paint);
    const inverseLabel = text(paint, 'plp-inverse-label');
    const triangle = family === 'join' ? svgNode('path', { class: 'plp-play', d: 'M0 0L12 7L0 14Z' }, inner) : null;
    el.replaceChildren(name, svg); el.classList.add('plp-button');
    states.set(el, { el, family, svg, inner, mask, shell, surface, baseLabel, inverseLabel, reveal, triangle, p: 0, exitOrigin: false });
  }

  function paint(s) {
    const { width: w, height: h, inset, iw, ih } = s;
    if (!w || !h) return;
    if (s.family === 'join') {
      const g = joinGeometry(w, h, s.p, isReduced(), s.labelWidth);
      s.reveal.setAttribute('transform', `translate(${g.sourceX} 0)`);
      for (const label of [s.baseLabel, s.inverseLabel]) {
        label.style.transform = `translate(${g.labelX}px,${g.labelY}px)`;
        label.style.opacity = g.labelOpacity;
      }
      s.triangle.setAttribute('transform', `translate(${g.playX} ${g.playY}) scale(${g.scale})`);
    } else {
      const g = circleGeometry(iw, ih, s.exitOrigin), r = radialProgress(s.p) * g.radius;
      s.reveal.setAttribute('cx', g.x); s.reveal.setAttribute('cy', g.y); s.reveal.setAttribute('r', r);
      s.surface.setAttribute('d', s.p === 0 ? `M0 0H${iw}V${ih}H0Z` : outsideCircle(iw, ih, g.x, g.y, r));
    }
    s.svg.dataset.progress = s.p.toFixed(5);
  }

  function sample(s, now) {
    if (!s.animation) return;
    const a = s.animation, t = Math.min(1, Math.max(0, (now - a.start) / a.duration));
    s.p = a.from + (a.to - a.from) * t;
    if (t === 1) { s.animation = null; active.delete(s); }
  }
  function tick(now) {
    frame = 0;
    for (const s of active) { sample(s, now); paint(s); }
    if (active.size) frame = requestAnimationFrame(tick);
  }
  function target(s, to) {
    if (!s || unavailable(s.el)) return;
    const now = performance.now(); sample(s, now);
    if (!to && s.p === 1) s.exitOrigin = true;
    if (to && s.p === 0) s.exitOrigin = false;
    if (isReduced()) { s.p = to; s.animation = null; active.delete(s); paint(s); return; }
    const duration = motion[to ? s.family : `${s.family}Exit`] * Math.abs(to - s.p);
    if (!duration) { s.animation = null; active.delete(s); paint(s); return; }
    s.animation = { from: s.p, to, start: now, duration }; active.add(s);
    if (!frame) frame = requestAnimationFrame(tick);
  }
  function reset(s) { s.p = 0; s.animation = null; s.exitOrigin = false; active.delete(s); s.el.removeAttribute('data-pressed'); paint(s); }
  function measure(s) {
    const box = s.el.getBoundingClientRect(); s.width = box.width; s.height = box.height;
    s.inset = s.family === 'join' ? geometry.joinInset : geometry.liquidInset;
    s.iw = s.width - 2 * s.inset; s.ih = s.height - 2 * s.inset;
    s.svg.setAttribute('viewBox', `0 0 ${s.width} ${s.height}`);
    s.inner.setAttribute('transform', `translate(${s.inset} ${s.inset})`);
    for (const [node, width, height, radius] of [[s.shell, s.width, s.height, geometry.radius], [s.mask, s.iw, s.ih, geometry.radius - s.inset]]) {
      node.setAttribute('width', width); node.setAttribute('height', height); node.setAttribute('rx', radius);
    }
    for (const label of [s.baseLabel, s.inverseLabel]) {
      label.setAttribute('x', 0); label.setAttribute('y', s.family === 'join' ? 0 : (s.ih - 20.3) / 2); label.setAttribute('width', s.iw);
    }
    if (s.family === 'join') {
      s.reveal.setAttribute('width', s.iw); s.reveal.setAttribute('height', s.ih); s.reveal.setAttribute('rx', geometry.radius - s.inset);
      const range = document.createRange(); range.selectNodeContents(s.baseLabel.firstElementChild);
      s.labelWidth = range.getBoundingClientRect().width || 130;
    }
    paint(s);
  }
  const resize = new ResizeObserver(entries => entries.forEach(({ target: el }) => measure(states.get(el))));
  for (const s of states.values()) { measure(s); resize.observe(s.el); }
  document.fonts.ready.then(() => states.forEach(measure));
  const actionFor = event => event.target.closest?.('[data-plp-button]');
  root.addEventListener('pointerover', event => {
    const el = actionFor(event);
    if (hover.matches && event.pointerType !== 'touch' && el && !el.contains(event.relatedTarget)) target(states.get(el), 1);
  }, { passive: true, signal });
  root.addEventListener('pointerout', event => {
    const el = actionFor(event);
    if (el && !el.contains(event.relatedTarget)) target(states.get(el), 0);
  }, { passive: true, signal });
  root.addEventListener('click', event => {
    const el = event.target.closest?.('button,a.button');
    if (el?.matches(':disabled,[aria-disabled="true"]')) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, { capture: true, signal });
  const resetAll = () => states.forEach(reset);
  for (const type of ['blur', 'pagehide']) addEventListener(type, resetAll, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetAll(); }, { signal });
  reduced.addEventListener('change', resetAll, { signal });
  hover.addEventListener('change', resetAll, { signal });
  const changes = new MutationObserver(() => {
    for (const [el, s] of states) {
      if (!el.isConnected) {
        active.delete(s); resize.unobserve(el); el.removeAttribute('data-pressed');
        el.textContent = el.querySelector('.plp-button-name').textContent; el.classList.remove('plp-button'); states.delete(el);
      }
      else if (unavailable(el) && (s.p || s.animation)) reset(s);
    }
  });
  changes.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'aria-disabled', 'inert'] });
  return () => {
    abort.abort(); resize.disconnect(); changes.disconnect(); cancelAnimationFrame(frame);
    for (const s of states.values()) { s.el.textContent = s.el.querySelector('.plp-button-name').textContent; s.el.classList.remove('plp-button'); }
    states.clear(); active.clear();
  };
}
