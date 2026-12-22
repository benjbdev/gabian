// Walls as lists of quads: the photographed fronts (buildFront) and the pieces relief is put together from. No graphics library here, so that a worker can run it.
// what a surface is made of
export const M = { wall: 0, pane: 1, back: 2, solid: 3, shop: 4, room: 5, iron: 6, louvre: 7, cloth: 8, door: 9, paint: 10, leaf: 11 };
const rnd = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
/** Collects quads in a front's own frame: s along, y up, d outwards. */
export class Sheet {
  constructor(f) { this.f = f; this.P = []; this.N = []; this.T = []; this.R = []; this.C = []; this.L = []; this.X = []; this.n = 0; }
  at(s, y, d) { const { o, u, n } = this.f; return [o[0] + u[0] * s + n[0] * d, y, o[1] + u[1] * s + n[1] * d]; }
  /** p: corners [s, y, d] anticlockwise from the lower left as seen from its front; o: { m, c, ao, t: picture places [s, y] (default the corners'), l: metre places, r } */
  poly(p, { m = M.wall, c = [1, 1, 1], ao = 1, t, l, r = [0, 0, 0], n } = {}) {
    const q = p.map(a => this.at(...a)), f = this.f; if (!n) { const a = q[0], b = q[1], e = q[q.length - 1], x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [e[0] - a[0], e[1] - a[1], e[2] - a[2]]; n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; const k = Math.hypot(...n) || 1; n = n.map(v => v / k); }
    p.forEach((a, i) => { const [ts, ty] = t ? t[i] : a, [ls, ly] = l ? l[i] : a; this.P.push(...q[i]); this.N.push(...n); this.T.push(Math.min(.9995, Math.max(.0005, ts / f.L)), Math.min(.9995, Math.max(.0005, (f.yt - ty) / (f.yt - f.y0)))); this.R.push(Array.isArray(ao) ? ao[i] : ao, ...r); this.C.push(c[0], c[1], c[2], m / 255); this.L.push(ls, ly); });
    for (let i = 1; i < p.length - 1; i++) this.X.push(this.n, this.n + i, this.n + i + 1); this.n += p.length; return this;
  }
  /** a block standing out from the wall between depths d0 and d1: its face shows the picture, its sides carry the edge on */
  block(s0, s1, y0, y1, d0, d1, o = {}) {
    const z = d1 - d0, e = .02, T = o.m === undefined || o.m === M.wall || o.m === M.louvre, q = (a, b) => T ? { t: a, l: b } : { l: b };
    this.poly([[s0, y0, d1], [s1, y0, d1], [s1, y1, d1], [s0, y1, d1]], o);
    this.poly([[s0, y1, d1], [s1, y1, d1], [s1, y1, d0], [s0, y1, d0]], { ...o, ...q([[s0, y1 - e], [s1, y1 - e], [s1, y1 - e - z * .2], [s0, y1 - e - z * .2]], [[s0, 0], [s1, 0], [s1, z], [s0, z]]) });
    this.poly([[s0, y0, d0], [s1, y0, d0], [s1, y0, d1], [s0, y0, d1]], { ...o, ao: [.45, .45, .8, .8], ...q([[s0, y0 + e], [s1, y0 + e], [s1, y0 + e + z * .2], [s0, y0 + e + z * .2]], [[s0, 0], [s1, 0], [s1, z], [s0, z]]) });
    this.poly([[s0, y0, d0], [s0, y0, d1], [s0, y1, d1], [s0, y1, d0]], { ...o, ...q([[s0 + z * .3, y0], [s0 + e, y0], [s0 + e, y1], [s0 + z * .3, y1]], [[0, y0], [z, y0], [z, y1], [0, y1]]) });
    this.poly([[s1, y0, d1], [s1, y0, d0], [s1, y1, d0], [s1, y1, d1]], { ...o, ...q([[s1 - e, y0], [s1 - z * .3, y0], [s1 - z * .3, y1], [s1 - e, y1]], [[0, y0], [z, y0], [z, y1], [0, y1]]) }); return this;
  }
  /** Everything as typed arrays, ready to be sent from a worker and laid in buffers; null when empty. */
  pack() {
    if (!this.n) return null; const P = new Float32Array(this.P), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
    const c = lo.map((v, i) => (v + hi[i]) / 2); let r = 0; for (let i = 0; i < P.length; i += 3) r = Math.max(r, (P[i] - c[0]) ** 2 + (P[i + 1] - c[1]) ** 2 + (P[i + 2] - c[2]) ** 2);
    return { P, R: new Float32Array(this.R), L: new Float32Array(this.L), T: new Float32Array(this.T), N: Int8Array.from(this.N, v => Math.round(v * 127)), C: Uint8Array.from(this.C, v => Math.round(Math.min(1, Math.max(0, v)) * 255)), X: this.n > 65535 ? new Uint32Array(this.X) : new Uint16Array(this.X), s: [...c, Math.sqrt(r)] };
  }
}
/** The picture's wall colour carried onto a reveal: mirror the strip beside the opening. */
function reveal(A, h, top) {
  const [s0, s1, y0, y1, d, , arch] = h, w = Math.min(d, .5), g = .03, D = -d, b = h.base; const ao = [.95, .5, .5, .95];
  A.poly([[s0, y0, b], [s0, y0, b + D], [s0, y1 - (arch || 0), b + D], [s0, y1 - (arch || 0), b]], { ao, t: [[s0 - g, y0], [s0 - g - w, y0], [s0 - g - w, y1], [s0 - g, y1]], l: [[0, y0], [d, y0], [d, y1], [0, y1]] });
  A.poly([[s1, y0, b + D], [s1, y0, b], [s1, y1 - (arch || 0), b], [s1, y1 - (arch || 0), b + D]], { ao: [.5, .95, .95, .5], t: [[s1 + g + w, y0], [s1 + g, y0], [s1 + g, y1], [s1 + g + w, y1]], l: [[d, y0], [0, y0], [0, y1], [d, y1]] });
  A.poly([[s0, y0, b], [s1, y0, b], [s1, y0, b + D], [s0, y0, b + D]], { ao: [1, 1, .7, .7], t: [[s0, y0 - g], [s1, y0 - g], [s1, y0 - g - w * .3], [s0, y0 - g - w * .3]], l: [[s0, 0], [s1, 0], [s1, d], [s0, d]] });
  if (!arch) A.poly([[s0, y1, b + D], [s1, y1, b + D], [s1, y1, b], [s0, y1, b]], { ao: [.4, .4, .75, .75], t: [[s0, y1 + g + w * .5], [s1, y1 + g + w * .5], [s1, y1 + g], [s0, y1 + g]], l: [[s0, d], [s1, d], [s1, 0], [s0, 0]] });
  else {                                                                  // an arch: soffit and the wall left in the corners
    const K = 14, c = (s0 + s1) / 2, r = (s1 - s0) / 2, p = i => { const a = Math.PI * (1 - i / K); return [c + Math.cos(a) * r, y1 - arch + Math.sin(a) * arch]; };
    for (let i = 0; i < K; i++) { const [a, e] = p(i), [k, f] = p(i + 1), m = (a + k) / 2 < c ? s0 : s1; A.poly([[a, e, b + D], [k, f, b + D], [k, f, b], [a, e, b]], { ao: [.45, .45, .85, .85], t: [[a, e + g + w * .5], [k, f + g + w * .5], [k, f + g], [a, e + g]], l: [[a, d], [k, d], [k, 0], [a, 0]] }); A.poly([[a, e, b], [k, f, b], [k, y1, b], [a, y1, b]], { n: [A.f.n[0], 0, A.f.n[1]] }); }
  }
}
const topAt = (R, s) => { const T = R.top; for (let i = 1; i < T.length; i++) if (s <= T[i][0] + 1e-4) { const [a, p] = T[i - 1], [b, q] = T[i]; return b - a < 1e-4 ? Math.max(p, q) : p + (q - p) * (s - a) / (b - a); } return T[T.length - 1][1]; };
/** One stretch of wall with its holes: cut into cells along every edge, equal neighbours joined. */
function wall(A, R, H) {
  const cl = (v, a, b) => Math.min(b, Math.max(a, v)), hs = H.filter(h => h[1] > R.s0 + .02 && h[0] < R.s1 - .02), low = Math.min(...R.top.map(t => t[1])), uniq = a => [...new Set(a.map(v => Math.round(v * 1000) / 1000))].sort((a, b) => a - b);
  const xs = uniq([R.s0, R.s1, ...R.top.map(t => t[0]), ...hs.flatMap(h => [cl(h[0], R.s0, R.s1), cl(h[1], R.s0, R.s1)])]), ys = uniq([R.y0, low, ...hs.flatMap(h => [h[2], h[3]])]).filter(y => y >= R.y0 - 1e-3 && y <= low + 1e-3), b = R.d;
  for (let j = 0; j < ys.length - 1; j++) { let from = -1; const y0 = ys[j], y1 = ys[j + 1], my = (y0 + y1) / 2; if (y1 - y0 < 1e-3) continue;
    for (let i = 0; i < xs.length; i++) { const mx = (xs[i] + xs[i + 1]) / 2, full = i < xs.length - 1 && !hs.some(h => mx > h[0] && mx < h[1] && my > h[2] && my < h[3]); if (full && from < 0) from = i; if (!full && from >= 0) { A.poly([[xs[from], y0, b], [xs[i], y0, b], [xs[i], y1, b], [xs[from], y1, b]]); from = -1; } } }
  for (let i = 0; i < xs.length - 1; i++) { const p = topAt(R, xs[i] + 1e-3), q = topAt(R, xs[i + 1] - 1e-3); if (p > low + .01 || q > low + .01) A.poly([[xs[i], low, b], [xs[i + 1], low, b], [xs[i + 1], q, b], [xs[i], p, b]]); }
}
/** Everything a front is built of: A plain surfaces, I pierced iron. */
export function buildFront(f) {
  const A = new Sheet(f), I = new Sheet(f), base = (s, y) => { let r = f.runs[0]; for (const q of f.runs) if (s >= q.s0 - .01 && s <= q.s1 + .01 && (y === undefined || (y > q.y0 - .3 && y < topAt(q, s) + .3))) return q; for (const q of f.runs) if (Math.abs(s - (q.s0 + q.s1) / 2) < Math.abs(s - (r.s0 + r.s1) / 2)) r = q; return r; };
  f.open.forEach((h, i) => { h.run = base((h[0] + h[1]) / 2, (h[2] + h[3]) / 2); h.base = h.run.d; h.id = i + (f.id % 977) * .37; });
  for (const R of f.runs) wall(A, R, f.open.filter(h => h.run === R));
  const rs = [...f.runs].sort((a, b) => a.s0 - b.s0);                      // the steps between stretches at different depths
  for (const a of rs) for (const b of rs) { if (a === b || Math.abs(a.s1 - b.s0) > .8 || Math.abs(a.d - b.d) < .01) continue; const s = b.d > a.d ? b.s0 : a.s1, y0 = Math.max(a.y0, b.y0), y1 = Math.min(topAt(a, a.s1), topAt(b, b.s0)), lo = Math.min(a.d, b.d), hi = Math.max(a.d, b.d), z = hi - lo; if (y1 < y0 + .05) continue; if (b.d > a.d) A.poly([[s, y0, lo], [s, y0, hi], [s, y1, hi], [s, y1, lo]], { t: [[s + z, y0], [s, y0], [s, y1], [s + z, y1]], l: [[0, y0], [z, y0], [z, y1], [0, y1]] }); else A.poly([[s, y0, hi], [s, y0, lo], [s, y1, lo], [s, y1, hi]], { t: [[s, y0], [s - z, y0], [s - z, y1], [s, y1]], l: [[0, y0], [z, y0], [z, y1], [0, y1]] }); }
  if (f.one) for (const R of f.runs) for (const [e, s] of [[0, R.s0], [1, R.s1]]) { if (Math.abs(s - (e ? f.L : 0)) > .3) continue; const z = 1.4, t = topAt(R, s), a = R.d, b = a - z; if (e) A.poly([[s, R.y0, a], [s, R.y0, b], [s, t, b], [s, t, a]], { t: [[s, R.y0], [s - z, R.y0], [s - z, t], [s, t]], l: [[0, R.y0], [z, R.y0], [z, t], [0, t]] }); else A.poly([[s, R.y0, b], [s, R.y0, a], [s, t, a], [s, t, b]], { t: [[s + z, R.y0], [s, R.y0], [s, t], [s + z, t]], l: [[0, R.y0], [z, R.y0], [z, t], [0, t]] }); }
  for (const h of f.open) {
    const [s0, s1, y0, y1, d, kind, arch] = h, b = h.base - d, w = s1 - s0, H = y1 - y0, r = [w, H, h.id], l = [[0, 0], [w, 0], [w, H], [0, H]]; reveal(A, h);
    if (kind === 'shop') A.poly([[s0, y0, b], [s1, y0, b], [s1, y1, b], [s0, y1, b]], { m: M.shop, c: h[7] || [.09, .09, .10], l, r });
    else if (d > .55) {                                                   // a loggia: the photo on its back wall, a shade deeper towards the corners, floor and rail
      A.poly([[s0, y0, b], [s1, y0, b], [s1, y1, b], [s0, y1, b]], { m: M.back, l, r, ao: [.85, .85, .6, .6] });
    } else A.poly([[s0, y0, b], [s1, y0, b], [s1, y1, b], [s0, y1, b]], { m: kind === 'door' ? (h[7] ? M.leaf : M.door) : M.pane, l, r, ...(h[7] ? { c: h[7] } : {}) });
    if (h[8]) rail(A, I, f, s0, s1, y0, h.base + (d > .55 ? -.08 : .06), h[8], h.id, d <= .55);
  }
  for (const p of f.out) {
    const [kind, s0, s1, y0, y1, d] = p, R = base((s0 + s1) / 2, y1 - .05), b = R.d;
    if (kind === 'ledge') { const h = y1 - y0; if (h > .16 && d > .12) { A.block(s0, s1, y0 + h * .55, y1, b, b + d); A.block(s0, s1, y0 + h * .22, y0 + h * .55, b, b + d * .66); A.block(s0, s1, y0, y0 + h * .22, b, b + d * .33); } else A.block(s0, s1, y0, y1, b, b + d); }
    else if (kind === 'slab') A.block(s0, s1, y0, y1, b, b + d);
    else if (kind === 'balcony') {
      const h = y1 - y0; A.block(s0, s1, y0 + h * .35, y1, b, b + d); A.block(s0 + .05, s1 - .05, y0, y0 + h * .35, b, b + d - .07);
      const n = Math.max(2, Math.round((s1 - s0) / 1.7) + 1); if (d > .4 && p[7] !== 0) for (let i = 0; i < n; i++) { const s = s0 + .14 + (s1 - s0 - .28) * i / (n - 1); A.block(s - .08, s + .08, y0 - .30, y0, b, b + d * .42); A.block(s - .08, s + .08, y0 - .14, y0, b + d * .42, b + d * .8); }
      rail(A, I, f, s0 + .03, s1 - .03, y1, b + d - .05, p[6] ?? 1, s0 + f.id, true, b);
    } else if (kind === 'stone') {                                         // a stone balustrade: plinth, balusters, handrail
      const h = 1.0, z = .26; A.block(s0, s1, y0, y1, b, b + d); A.block(s0, s1, y1, y1 + .16, b + d - z, b + d); A.block(s0, s1, y1 + h - .16, y1 + h, b + d - z - .02, b + d + .02);
      for (let s = s0; s < s1 - .1; s += .24) { const pier = Math.round((s - s0) / .24) % 8 === 0, w = pier ? .22 : .10; A.block(s + .02, s + .02 + w, y1 + .16, y1 + h - .16, b + d - z + (pier ? 0 : .08), b + d - (pier ? 0 : .08)); }
    } else if (kind === 'shutter') A.block(s0, s1, y0, y1, b, b + d, { m: M.louvre });
    else if (kind === 'awning') { const c = p[6] || [.6, .1, .1], t = y1, z = y0; A.poly([[s0, z, b + d], [s1, z, b + d], [s1, t, b + .06], [s0, t, b + .06]], { m: M.cloth, c }); A.poly([[s0, z - .2, b + d], [s1, z - .2, b + d], [s1, z, b + d], [s0, z, b + d]], { m: M.cloth, c }); A.poly([[s0, z, b + d], [s0, t, b + .06], [s0, z, b + .06]], { m: M.cloth, c }); A.poly([[s1, z, b + .06], [s1, t, b + .06], [s1, z, b + d]], { m: M.cloth, c }); }
    else if (kind === 'floor') A.poly([[s0, y1, d], [s1, y1, d], [s1, y1, p[6]], [s0, y1, p[6]]], { m: M.solid, c: [.40, .37, .33], l: [[s0, 0], [s1, 0], [s1, d - p[6]], [s0, d - p[6]]] });
    else if (kind === 'fascia') A.block(s0, s1, y0, y1, b, b + d, { m: M.solid, c: p[6] });
    else if (kind === 'sign') A.block(s0, s1, y0, y1, b, b + d);
    else if (kind === 'pipe') { const c = p[6] || [.42, .40, .36]; A.block(s0 - .045, s0 + .045, y0, y1, b + .03, b + .12, { m: M.solid, c }); }
  }
  // eaves: a stone or tile edge along the top of each stretch, so that no wall ends like cut card
  for (const R of f.runs) for (let i = 1; i < R.top.length; i++) { const [a, p] = R.top[i - 1], [b, q] = R.top[i]; if (b - a < .3 || R.eave === 0) continue; const e = R.eave || .2, h = .14, k = R.d; const c = R.ec || [.42, .40, .36], o = { m: M.solid, c };
    A.poly([[a, p - h, k + e], [b, q - h, k + e], [b, q + .02, k + e], [a, p + .02, k + e]], o); A.poly([[a, p + .02, k + e], [b, q + .02, k + e], [b, q + .02, k - .3], [a, p + .02, k - .3]], { ...o, l: [[a, 0], [b, 0], [b, e], [a, e]] }); A.poly([[a, p - h - .1, k], [b, q - h - .1, k], [b, q - h, k + e], [a, p - h, k + e]], { ...o, ao: [.6, .6, .85, .85] });
    A.poly([[a, p - h - .1, k], [a, p - h, k + e], [a, p + .02, k + e], [a, p + .02, k]], o); A.poly([[b, q - h, k + e], [b, q - h - .1, k], [b, q + .02, k], [b, q + .02, k + e]], o); }
  return { A, I };
}
/** An iron railing: a pierced sheet with a real handrail, returned to the wall at both ends. */
export function rail(A, I, f, s0, s1, y, d, style, id, ends, back) {
  const h = 1.0, c = [.035, .036, .04], k = style - 1, o = { m: M.iron, c, r: [h, k, id], ao: 1 }, z = back === undefined ? .12 : d - back;
  I.poly([[s0, y, d], [s1, y, d], [s1, y + h, d], [s0, y + h, d]], { ...o, l: [[0, 0], [s1 - s0, 0], [s1 - s0, h], [0, h]] });
  A.block(s0 - .02, s1 + .02, y + h - .03, y + h + .012, d - .025, d + .025, { m: M.iron, c }); 
  if (ends) for (const s of [s0, s1]) { I.poly([[s, y, d - z], [s, y, d], [s, y + h, d], [s, y + h, d - z]], { ...o, l: [[0, 0], [z, 0], [z, h], [0, h]] }); A.block(s - .02, s + .02, y + h - .03, y + h + .012, d - z, d, { m: M.iron, c }); }
}

