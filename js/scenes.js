// Canvas scenes for the tool pages: the 3D route and the air behind the big number.
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const fit = (el) => { const k = Math.min(devicePixelRatio || 1, 2), w = el.clientWidth, h = el.clientHeight; if (el.width !== Math.round(w * k) || el.height !== Math.round(h * k)) { el.width = Math.round(w * k); el.height = Math.round(h * k); } const c = el.getContext('2d'); c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, w, h); return [c, w, h]; };

function runner(el, frame) {
  let raf = 0, seen = false, last = 0; const tick = (t) => { raf = 0; if (!seen || !el.clientWidth) return; const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016); last = t; frame(dt); if (!still()) raf = requestAnimationFrame(tick); };
  const wake = () => { last = 0; if (!raf) raf = requestAnimationFrame(tick); };
  new IntersectionObserver((e) => { seen = e[0].isIntersecting; if (seen) wake(); }).observe(el); new ResizeObserver(wake).observe(el);
  return wake;
}

/** The ride as a lit ribbon standing on a scanned floor. */
export function routeScene(el, onPick) {
  let P = [], S = [], sel = null, yaw = -0.5, tilt = 0.72, age = 0, go = 0, drag = null, moved = 0, spin = true, tags = [], F = null;
  const proj = (p, w, h) => { const c = Math.cos(yaw), s = Math.sin(yaw), x = p[0] * c - p[1] * s, y = p[0] * s + p[1] * c, up = p[2], cy = Math.cos(tilt), sy = Math.sin(tilt), Y = y * sy + up * cy, Z = y * cy - up * sy, k = 3.4 / (3.4 + Z), f = F?.[0] ?? 100; return [w / 2 + (x * k - (F?.[1] ?? 0)) * f, h * 0.54 - (Y * k - (F?.[2] ?? 0)) * f, k]; };
  // ease the frame so the whole ride stays in view at any angle
  const frame = (w, h) => { const keep = F; F = [1, 0, 0]; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < P.length; i += 4) { const q = proj(P[i], 0, 0); a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, -q[1]); d = Math.max(d, -q[1]); } const to = [Math.min((w * 0.8) / (b - a || 1), (h * 0.66) / (d - c || 1)), (a + b) / 2, (c + d) / 2]; F = keep && !still() ? keep.map((v, i) => v + (to[i] - v) * 0.12) : to; };
  const wake = runner(el, (dt) => {
    const [c, w, h] = fit(el); if (!P.length) return; if (still()) age = 9; age += dt; go += dt; if (spin && drag === null) yaw += dt * 0.05; frame(w, h);
    const reveal = Math.min(1, age / 2.4), head = Math.floor(reveal * (P.length - 1));
    // floor grid
    c.lineWidth = 1; for (let i = -8; i <= 8; i++) { const a = 0.13 * (1 - Math.abs(i) / 9); c.strokeStyle = `rgba(47,230,210,${a})`; for (const q of [[[i / 6, -1.35, 0], [i / 6, 1.35, 0]], [[-1.35, i / 6, 0], [1.35, i / 6, 0]]]) { const A = proj(q[0], w, h), B = proj(q[1], w, h); c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); c.stroke(); } }
    const top = P.map((p) => proj(p, w, h)), low = P.map((p) => proj([p[0], p[1], 0], w, h));
    c.globalCompositeOperation = 'lighter';
    // curtains under the ribbon, hatched like a scan
    for (let i = 0; i < head; i += 1) { const on = P[i][3] === sel, any = P[i][3] !== null; if (!any && i % 2) continue; const g = c.createLinearGradient(0, top[i][1], 0, low[i][1] + 0.1); g.addColorStop(0, on ? 'rgba(47,230,210,.62)' : any ? 'rgba(170,225,218,.3)' : 'rgba(80,140,134,.2)'); g.addColorStop(1, 'rgba(47,230,210,0)'); c.strokeStyle = g; c.lineWidth = on ? 1.6 : 1; c.beginPath(); c.moveTo(top[i][0], top[i][1]); c.lineTo(low[i][0], low[i][1]); c.stroke(); }
    const line = (a, b, style, width) => { c.strokeStyle = style; c.lineWidth = width; c.lineJoin = c.lineCap = 'round'; c.beginPath(); for (let i = a; i <= Math.min(b, head); i++) i === a ? c.moveTo(top[i][0], top[i][1]) : c.lineTo(top[i][0], top[i][1]); c.stroke(); };
    line(0, P.length - 1, '#4a6b6a', 2);
    for (const s of S) { if (s.id !== sel) line(s.a, s.b, '#cfe0de', 3); }
    const s = S.find((q) => q.id === sel);
    if (s) { line(s.a, s.b, 'rgba(47,230,210,.16)', 16); line(s.a, s.b, 'rgba(47,230,210,.35)', 8); line(s.a, s.b, '#2FE6D2', 3.5);
      if (reveal === 1 && !still()) { const n = s.b - s.a, u = ((go * 0.09) % 1) * n; for (let k = 0; k < 14; k++) { const i = s.a + Math.max(0, Math.floor(u - k * n * 0.004)); const q = top[i]; c.fillStyle = `rgba(200,255,248,${0.8 * (1 - k / 14)})`; c.beginPath(); c.arc(q[0], q[1], 5 * (1 - k / 18), 0, 7); c.fill(); } } }
    if (reveal < 1) { const q = top[head], b = low[head]; const g = c.createLinearGradient(0, q[1] - 160, 0, b[1]); g.addColorStop(0, 'rgba(47,230,210,0)'); g.addColorStop(1, '#eafffb'); c.strokeStyle = g; c.lineWidth = 2; c.beginPath(); c.moveTo(q[0], q[1] - 160); c.lineTo(b[0], b[1]); c.stroke(); }
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#030606'; c.strokeStyle = '#E9EDEC'; c.lineWidth = 3; c.beginPath(); c.arc(top[0][0], top[0][1], 6, 0, 7); c.fill(); c.stroke();
    // labels, nudged apart
    c.font = '600 15px Archivo, system-ui, sans-serif'; tags = [];
    if (reveal === 1) for (const s2 of [...S].sort((a, b) => (b.id === sel) - (a.id === sel))) {
      const q = top[(s2.a + s2.b) >> 1], tw = c.measureText(s2.name).width; let x = Math.max(10, Math.min(w - tw - 22, q[0] - tw / 2)), y = q[1] - 26; while (tags.some((t) => Math.abs(t.y - y) < 27 && x < t.x + t.w + 20 && t.x < x + tw + 20) && y > 24) y -= 28;
      const on = s2.id === sel; c.strokeStyle = on ? '#2FE6D2' : '#8FA3A3'; c.lineWidth = 1; c.beginPath(); c.moveTo(q[0], q[1] - 5); c.lineTo(Math.max(x, Math.min(x + tw, q[0])), y + 7); c.stroke(); c.fillStyle = on ? '#2FE6D2' : 'rgba(6,16,16,.88)'; c.beginPath(); c.roundRect(x - 8, y - 16, tw + 16, 23, 3); c.fill(); c.fillStyle = on ? '#030606' : '#E9EDEC'; c.fillText(s2.name, x, y); tags.push({ x: x - 8, y, w: tw + 16, id: s2.id });
    }
  });
  el.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; moved = 0; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; moved += Math.abs(dx) + Math.abs(dy); yaw += dx * 0.007; if (e.pointerType === 'mouse') tilt = Math.max(0.35, Math.min(1.45, tilt + dy * 0.004)); drag = [e.clientX, e.clientY]; if (moved > 6) spin = false; wake(); });
  const end = (e) => { if (drag && moved < 6 && e.type === 'pointerup') { const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let hit = tags.find((t) => x > t.x && x < t.x + t.w && y > t.y - 18 && y < t.y + 9)?.id, bd = 26; if (!hit) for (const s of S) for (let i = s.a; i <= s.b; i += 2) { const q = proj(P[i], el.clientWidth, el.clientHeight), d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; hit = s.id; } } if (hit) onPick(hit); } drag = null; wake(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  return {
    load(ride, list, alt) {
      const n = 760, idx = Array.from({ length: n }, (_, k) => Math.round((k / (n - 1)) * (ride.n - 1)));
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, e0 = Infinity, e1 = -Infinity; for (const i of idx) { x0 = Math.min(x0, ride.x[i]); x1 = Math.max(x1, ride.x[i]); y0 = Math.min(y0, ride.y[i]); y1 = Math.max(y1, ride.y[i]); e0 = Math.min(e0, alt[i]); e1 = Math.max(e1, alt[i]); }
      const R = Math.max(x1 - x0, y1 - y0, 200) / 2, rise = Math.max(e1 - e0, 25), H = Math.max(0.14, Math.min(0.62, (rise / R) * 18));
      const own = (i) => list.find((s) => s.legs.some((l) => i >= l[0] && i <= l[1]))?.id ?? null;
      P = idx.map((i) => [(ride.x[i] - (x0 + x1) / 2) / R, (ride.y[i] - (y0 + y1) / 2) / R, 0.04 + ((alt[i] - e0) / rise) * H, own(i)]);
      F = null;
      const at = (i) => idx.findIndex((q) => q >= i); S = list.map((s) => ({ id: s.id, name: s.info.name, a: at(s.i0), b: Math.max(at(s.i0) + 1, at(s.i1)) })); age = 0; spin = true; yaw = -0.5; tilt = 0.72; wake();
    },
    select(id) { sel = id; go = 0; wake(); },
  };
}

/** Streamlines that part round an element and turn rough as `rough` rises from 0 to 1. */
export function airScene(el, around) {
  let t = 0, rough = 0, goal = 0;
  const wake = runner(el, (dt) => {
    const [c, w, h] = fit(el); t += dt; rough += (goal - rough) * (still() ? 1 : 0.08); const r = el.getBoundingClientRect(), b = around.getBoundingClientRect(), cx = b.left - r.left + b.width / 2, cy = b.top - r.top + b.height * 0.55, rx = b.width * 0.56, ry = b.height * 0.42;
    c.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 26; k++) {
      const y0 = ((k + 0.5) / 26) * h, s = Math.sign(y0 - cy || 1), pulse = (t * 0.16 + k * 0.377) % 1.25; const g = c.createLinearGradient(0, 0, w, 0);
      const base = 0.13; for (let q = 0; q <= 10; q++) { const u = q / 10, d = Math.abs(u - pulse); g.addColorStop(u, `rgba(47,230,210,${Math.max(0, (base + 0.4 * Math.exp(-d * d * 60)) * Math.min(1, u * 5, (1 - u) * 5)).toFixed(3)})`); }
      c.strokeStyle = g; c.lineWidth = 1; c.beginPath();
      for (let x = 0; x <= w; x += 7) { const X = (x - cx) / rx, e = Math.exp(-(X ** 4)), gap = Math.abs(y0 - cy), y = cy + s * Math.hypot(gap, ry * e * (1 + 0.1 * Math.sin(t + k))), wake2 = Math.max(0, Math.min(1, (x - cx - rx * 0.5) / (w * 0.35))) * Math.exp(-gap / (ry * 1.8)); const j = wake2 * (2 + rough * 34) * (Math.sin(x * 0.021 - t * 2.6 + k * 1.9) + 0.6 * Math.sin(x * 0.047 - t * 4.3 + k * 4.1)); x ? c.lineTo(x, y + j) : c.moveTo(x, y + j); }
      c.stroke();
    }
  });
  return (v) => { goal = Math.max(0, Math.min(1, v)); wake(); };
}
