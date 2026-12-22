// Small SVG charts drawn at their real width, with a crosshair and tooltip.
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const seen = new WeakMap();

export function ticks(lo, hi, n) { const raw = (hi - lo) / n || 1, m = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map((q) => q * m).find((q) => q >= raw), out = []; for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-6; v += s) out.push(Math.abs(v) < s * 1e-6 ? 0 : v); return out; }
const num = (v) => (Number.isInteger(+v.toFixed(6)) ? String(Math.round(v)) : String(+v.toFixed(4)));

/** Draw now and again whenever the box changes width. */
export function plot(box, draw) {
  let s = seen.get(box);
  if (!s) { box.innerHTML = '<svg></svg><div class="tip" aria-hidden="true"></div>'; s = { svg: box.firstChild, tip: box.lastChild }; seen.set(box, s); new ResizeObserver(() => { if (box.clientWidth && box.clientWidth !== s.w) s.draw?.(); }).observe(box); }
  s.draw = () => { const w = box.clientWidth; if (!w) return; s.w = w; draw(s.svg, w, s.tip); };
  s.draw();
}

export const pathOf = (pts) => { let d = '', pen = 0; for (const p of pts) { if (!p) { pen = 0; continue; } d += (pen ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); pen = 1; } return d || 'M0 0'; };

/**
 * Line panels sharing one x axis. panels: [{ h, title, lo, hi, n, zero, lines:[{pts:[[x,y]|null], stroke, width, animate}] }]
 */
export function panels(svg, w, tip, { x, xTicks, xFmt = num, panels: ps, shade = [], hover, label }) {
  const L = 44, R = 10, X = (v) => L + ((v - x[0]) / (x[1] - x[0] || 1)) * (w - L - R); let y = 8, body = '';
  for (const p of ps) {
    if (p.title) { body += `<text x="${L}" y="${y + 12}">${esc(p.title)}</text>`; y += 24; }
    const y0 = y, Y = (v) => y0 + p.h - ((Math.max(p.lo, Math.min(p.hi, v)) - p.lo) / (p.hi - p.lo)) * p.h; p.Y = Y;
    for (const a of shade) body += `<rect x="${X(a[0]).toFixed(1)}" y="${y0}" width="${Math.max(1, X(a[1]) - X(a[0])).toFixed(1)}" height="${p.h}" fill="#2FE6D2" opacity="${a[2]}"/>`;
    for (const v of ticks(p.lo, p.hi, p.n ?? 4)) body += `<path d="M${L} ${Y(v).toFixed(1)}H${w - R}" stroke="${p.zero && v === 0 ? '#557070' : '#1B2B2B'}"/><text x="${L - 8}" y="${(Y(v) + 4.5).toFixed(1)}" text-anchor="end">${esc((p.fmt ?? num)(v))}</text>`;
    for (const l of p.lines) body += `<path ${l.animate ? 'class="draw" pathLength="1"' : ''} d="${pathOf(l.pts.map((q) => q && [X(q[0]), Y(q[1])]))}" fill="none" stroke="${l.stroke}" stroke-width="${l.width}" stroke-linejoin="round" stroke-linecap="round"${l.opacity ? ` opacity="${l.opacity}"` : ''}/>`;
    y += p.h + 14;
  }
  const xt = xTicks ?? ticks(x[0], x[1], w < 520 ? 4 : 8).map((v) => [v, xFmt(v)]), base = y + 6; let last = -99;
  for (const [v, t] of xt) { const px = X(v), half = t.length * 3.6; if (px - half < last + 8) continue; last = px + half; body += `<text x="${px.toFixed(1)}" y="${base}" text-anchor="${px > w - 30 ? 'end' : 'middle'}">${esc(t)}</text>`; }
  svg.setAttribute('viewBox', `0 0 ${w} ${base + 8}`); svg.setAttribute('height', base + 8); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label ?? '');
  svg.innerHTML = body + '<path class="cross" stroke="#E9EDEC" stroke-width="1" opacity="0"/>';
  if (hover) { const cross = svg.lastChild; svg.onpointermove = (e) => { const r = svg.getBoundingClientRect(), v = x[0] + ((e.clientX - r.left - L) / (w - L - R)) * (x[1] - x[0]); const t = v >= x[0] && v <= x[1] ? hover(v) : null; if (!t) return svg.onpointerleave(); cross.setAttribute('d', `M${X(t.x).toFixed(1)} 8V${base - 16}`); cross.setAttribute('opacity', 0.7); tip.innerHTML = t.html; tip.classList.add('on'); const tw = tip.offsetWidth, px = X(t.x); tip.style.transform = `translate(${(px + tw + 18 > w ? px - tw - 12 : px + 12).toFixed(0)}px,${Math.max(0, e.clientY - r.top - 60).toFixed(0)}px)`; }; svg.onpointerleave = () => { cross.setAttribute('opacity', 0); tip.classList.remove('on'); }; }
  return X;
}

/** Tooltip for marks carrying data-tip. */
export function markTips(svg, tip) { svg.onpointermove = (e) => { const m = e.target.closest('[data-tip]'); if (!m) return tip.classList.remove('on'); const r = svg.getBoundingClientRect(); tip.textContent = m.dataset.tip; tip.classList.add('on'); const x = e.clientX - r.left; tip.style.transform = `translate(${x + tip.offsetWidth + 18 > r.width ? x - tip.offsetWidth - 12 : x + 12}px,${e.clientY - r.top - 44}px)`; }; svg.onpointerleave = () => tip.classList.remove('on'); }
