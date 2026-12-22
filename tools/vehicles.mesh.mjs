// Triangle soup with a surface kind, a wheel tag and a colour per vertex; ray casting, culling and decimation for the vehicle baker.
import { MeshoptSimplifier as S } from '../node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js';
await S.ready;
/** Surface kinds, the same numbers as in src/vehiclemodel.js. */
export const K = { matte: 0, paint: 1, glass: 2, rubber: 3, chrome: 4, plastic: 5, head: 6, tail: 7, blink: 8, reverse: 9, lens: 10, inside: 11, cloth: 12, plate: 13, mirror: 14, rim: 15, skin: 16, sign: 17, beacon: 18, decal: 19, helmet: 20, grille: 21, jacket: 22, box: 23, cabin: 24, moped: 25 };
export class Soup {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.t = []; this.i = []; }
  get tris() { return this.i.length / 3; }
  vert(p, n, k, c, t = 0) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]); this.k.push(k); this.t.push(t); return this.k.length - 1; }
  add(o) { const b = this.k.length; for (const a of ['p', 'n', 'c', 'k', 't']) for (const v of o[a]) this[a].push(v); for (const v of o.i) this.i.push(v + b); return this; }
  /** Keeps the triangles for which f(triangle, a, b, c) holds and drops loose vertices. */
  filter(f) { const o = new Soup(), m = new Map(); for (let q = 0; q < this.i.length; q += 3) { const v = [this.i[q], this.i[q + 1], this.i[q + 2]]; if (!f(q / 3, ...v)) continue; for (const a of v) { let b = m.get(a); if (b === undefined) { b = o.vert(this.P(a), this.N(a), this.k[a], this.c.slice(a * 3, a * 3 + 3), this.t[a]); m.set(a, b); } o.i.push(b); } } return o; }
  P(a) { return [this.p[a * 3], this.p[a * 3 + 1], this.p[a * 3 + 2]]; } N(a) { return [this.n[a * 3], this.n[a * 3 + 1], this.n[a * 3 + 2]]; }
  map(f, g = null) { const o = new Soup(); for (const a of ['c', 'k', 't', 'i']) o[a] = this[a].slice(); for (let a = 0; a < this.k.length; a++) { o.p.push(...f(this.P(a))); o.n.push(...(g || f)(this.N(a))); } return o; }
  /** Joins vertices that agree in place, kind and colour and whose normals are within some 30 degrees. */
  weld(eps = 1e-4, cos = .87) { const o = new Soup(), h = new Map(), sum = []; const at = a => { const p = this.P(a), n = this.N(a), l = Math.hypot(...n) || 1, m = n.map(v => v / l), key = p.map(v => Math.round(v / eps)).join() + '|' + this.k[a] + ',' + this.t[a] + ',' + this.c.slice(a * 3, a * 3 + 3).map(v => Math.round(v * 40)).join(); let g = h.get(key); if (!g) h.set(key, g = []); for (const b of g) if (o.n[b * 3] * m[0] + o.n[b * 3 + 1] * m[1] + o.n[b * 3 + 2] * m[2] > cos) { for (let r = 0; r < 3; r++) sum[b * 3 + r] += m[r]; return b; } const b = o.vert(p, m, this.k[a], this.c.slice(a * 3, a * 3 + 3), this.t[a]); sum.push(...m); g.push(b); return b; };
    for (let q = 0; q < this.i.length; q += 3) { const a = at(this.i[q]), b = at(this.i[q + 1]), c = at(this.i[q + 2]); if (a !== b && b !== c && a !== c) o.i.push(a, b, c); } for (let b = 0; b < o.k.length; b++) { const v = sum.slice(b * 3, b * 3 + 3), l = Math.hypot(...v) || 1; for (let r = 0; r < 3; r++) o.n[b * 3 + r] = v[r] / l; } return o.filter(() => true); }
  bounds(f = () => true) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let a = 0; a < this.k.length; a++) if (f(a)) for (let r = 0; r < 3; r++) { lo[r] = Math.min(lo[r], this.p[a * 3 + r]); hi[r] = Math.max(hi[r], this.p[a * 3 + r]); } return { lo, hi }; }
  /** Connected pieces (joined by position): calls f({lo, hi, k, tris, c}) and drops the piece when it returns true. */
  dropParts(f) { const par = new Int32Array(this.k.length).map((_, i) => i), find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; }, h = new Map(); for (let a = 0; a < this.k.length; a++) { const key = this.P(a).map(v => Math.round(v * 2000)).join(); const b = h.get(key); if (b === undefined) h.set(key, a); else par[find(a)] = find(b); }
    for (let q = 0; q < this.i.length; q += 3) { par[find(this.i[q])] = find(this.i[q + 1]); par[find(this.i[q + 1])] = find(this.i[q + 2]); }
    const G = new Map(); for (let q = 0; q < this.i.length; q += 3) { const r = find(this.i[q]); let g = G.get(r); if (!g) G.set(r, g = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], k: this.k[this.i[q]], c: this.c.slice(this.i[q] * 3, this.i[q] * 3 + 3), tris: 0 }); g.tris++; for (let e = 0; e < 3; e++) { const a = this.i[q + e]; for (let r = 0; r < 3; r++) { g.lo[r] = Math.min(g.lo[r], this.p[a * 3 + r]); g.hi[r] = Math.max(g.hi[r], this.p[a * 3 + r]); } } }
    const kill = new Set(); for (const [r, g] of G) if (f(g)) kill.add(r); return this.filter((q, a) => !kill.has(find(a))); }
  /** Down to about n triangles: err metres of straying at first, more where that is not enough. */
  slim(n, err, w = .35, flags = ['Prune'], most = 8) { let o = this; for (let k = 1; k <= most && o.tris > n * 1.08; k *= 2) o = o.slim1(n, err * k, w / Math.sqrt(k), k > 2 && !flags.includes('Permissive') ? [...flags, 'Permissive'] : flags); return o; }
  slim1(n, err, w, flags) { if (this.tris <= n) return this; const P = new Float32Array(this.p), V = this.k.length, A = new Float32Array(V * 6); for (let a = 0; a < V; a++) { for (let r = 0; r < 3; r++) { A[a * 6 + r] = this.n[a * 3 + r]; A[a * 6 + 3 + r] = this.c[a * 3 + r]; } }
    const [I] = S.simplifyWithAttributes(new Uint32Array(this.i), P, 3, A, 6, [w, w, w, .3, .3, .3], null, Math.floor(n) * 3, err, ['ErrorAbsolute', ...flags]); const o = Object.assign(new Soup(), this); o.i = Array.from(I); return o.filter(() => true); }
}
/** Any-hit and nearest-hit rays against a soup. */
export class Rays {
  constructor(s, use = () => true) { const T = this.T = []; for (let q = 0; q < s.i.length; q += 3) if (use(s.i[q])) T.push(q); this.s = s; const n = T.length, C = new Float32Array(n * 3), B = new Float32Array(n * 6); T.forEach((q, j) => { for (let r = 0; r < 3; r++) { const v = [0, 1, 2].map(e => s.p[s.i[q + e] * 3 + r]); B[j * 6 + r] = Math.min(...v); B[j * 6 + 3 + r] = Math.max(...v); C[j * 3 + r] = (B[j * 6 + r] + B[j * 6 + 3 + r]) / 2; } });
    const id = Uint32Array.from({ length: n }, (_, i) => i), N = this.N = [], build = (a, b) => { const k = N.length, nd = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9, a, b, 0]; N.push(nd); for (let j = a; j < b; j++) for (let r = 0; r < 3; r++) { nd[r] = Math.min(nd[r], B[id[j] * 6 + r]); nd[3 + r] = Math.max(nd[3 + r], B[id[j] * 6 + 3 + r]); } if (b - a > 6) { const cl = [1e9, 1e9, 1e9], ch = [-1e9, -1e9, -1e9]; for (let j = a; j < b; j++) for (let r = 0; r < 3; r++) { cl[r] = Math.min(cl[r], C[id[j] * 3 + r]); ch[r] = Math.max(ch[r], C[id[j] * 3 + r]); } let ax = 0; for (let r = 1; r < 3; r++) if (ch[r] - cl[r] > ch[ax] - cl[ax]) ax = r; if (ch[ax] - cl[ax] > 1e-7) { id.subarray(a, b).sort((u, v) => C[u * 3 + ax] - C[v * 3 + ax]); const m = (a + b) >> 1; nd[7] = -1; build(a, m); nd[8] = N.length; build(m, b); } } }; build(0, n);
    this.F = new Float32Array(n * 9); for (let j = 0; j < n; j++) { const q = T[id[j]]; for (let e = 0; e < 3; e++) for (let r = 0; r < 3; r++) this.F[j * 9 + e * 3 + r] = s.p[s.i[q + e] * 3 + r]; } this.id = id; }
  /** Distance to the nearest hit before far, or far. With any = true the first hit found will do. */
  cast(o, d, far = 1e3, any = false) { const N = this.N, F = this.F, st = [0], ix = 1 / (d[0] || 1e-12), iy = 1 / (d[1] || 1e-12), iz = 1 / (d[2] || 1e-12); let best = far; this.hit = -1;
    while (st.length) { const k = st.pop(), n = N[k]; let a = (n[0] - o[0]) * ix, b = (n[3] - o[0]) * ix, lo = Math.min(a, b), hi = Math.max(a, b); a = (n[1] - o[1]) * iy; b = (n[4] - o[1]) * iy; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); a = (n[2] - o[2]) * iz; b = (n[5] - o[2]) * iz; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); if (hi < Math.max(lo, 0) || lo > best) continue;
      if (n[7] < 0) { st.push(k + 1, n[8]); continue; }
      for (let j = n[6]; j < n[7]; j++) { const f = j * 9, ax = F[f], ay = F[f + 1], az = F[f + 2], e1x = F[f + 3] - ax, e1y = F[f + 4] - ay, e1z = F[f + 5] - az, e2x = F[f + 6] - ax, e2y = F[f + 7] - ay, e2z = F[f + 8] - az, px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-14) continue; const inv = 1 / det, tx = o[0] - ax, ty = o[1] - ay, tz = o[2] - az, u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv; if (v < 0 || u + v > 1) continue; const t = (e2x * qx + e2y * qy + e2z * qz) * inv; if (t > 1e-5 && t < best) { best = t; this.hit = this.T[this.id[j]]; if (any) return t; } } }
    return best; }
}
const ball = n => Array.from({ length: n }, (_, i) => { const y = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
const D = ball(96), DA = ball(160), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Drops what can never be seen from outside and turns every face, and its normals, towards the side it is seen from. */
export function cullHidden(s, solid = k => k !== K.glass && k !== K.lens) {
  const R = new Rays(s, a => solid(s.k[a])), out = new Soup(), seen = [], flip = [];
  const free = (o, d) => d[1] > -.22 && R.cast(o, d, 12, true) >= 12;
  for (let q = 0; q < s.i.length; q += 3) { const [a, b, c] = [s.i[q], s.i[q + 1], s.i[q + 2]], A = s.P(a), B = s.P(b), C = s.P(c), e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(...n); if (l < 1e-12) continue; n = n.map(v => v / l); const w = [[1 / 3, 1 / 3], [.08, .84], [.84, .08], [.08, .08]]; let up = 0, dn = 0;
    for (const [u, v] of w) { const o = [0, 1, 2].map(r => A[r] + e[r] * u + f[r] * v); for (const d of D) { const g = dot(d, n); if (Math.abs(g) < .08) continue; const h = g > 0 ? 1 : -1; if (h > 0 ? up > 2 : dn > 2) continue; if (free(o.map((x, r) => x + n[r] * h * .0015), d)) h > 0 ? up++ : dn++; } }
    if (!up && !dn) continue; const vn = [0, 1, 2].map(r => s.n[a * 3 + r] + s.n[b * 3 + r] + s.n[c * 3 + r]), agree = dot(vn, n) >= 0; const side = up >= dn ? 1 : -1; seen.push(q); flip.push((side > 0 ? 0 : 1) | ((side > 0) === agree ? 0 : 2)); if (up && dn && s.k[a] !== K.glass && Math.min(up, dn) > 2 && s.k[a] === K.paint) { /* thin panel seen from both sides: one face will do, it is drawn two-sided */ } }
  const m = new Map(), at = (a, neg) => { const k = a * 2 + neg; let v = m.get(k); if (v === undefined) { const n = s.N(a); m.set(k, v = out.vert(s.P(a), neg ? n.map(x => -x) : n, s.k[a], s.c.slice(a * 3, a * 3 + 3), s.t[a])); } return v; };
  seen.forEach((q, j) => { const g = flip[j], v = [0, 1, 2].map(e => at(s.i[q + e], g >> 1)); if (g & 1) v.reverse(); out.i.push(...v); }); return out;
}
/** Light reaching every vertex from the sky, 0..1, with the road below. */
export function shade(s, reach = 1.6, ground = 0) {
  const R = new Rays(s, a => s.k[a] !== K.glass && s.k[a] !== K.lens && s.k[a] !== K.plate && s.k[a] !== K.decal), ao = new Float32Array(s.k.length);
  // sampled a little way into the faces round each vertex, so that a corner tucked under a trim does not darken a whole panel
  const adj = s.k.map(() => []); for (let q = 0; q < s.i.length; q += 3) for (let e = 0; e < 3; e++) if (adj[s.i[q + e]].length < 6) adj[s.i[q + e]].push(q);
  for (let a = 0; a < s.k.length; a++) { const n = s.N(a), l = Math.hypot(...n) || 1, m = n.map(v => v / l), P = s.P(a); let w = 0, g = 0; const F = adj[a].length ? adj[a] : [0], step = F.length > 3 ? 4 : F.length > 1 ? 3 : 2;
    F.forEach((q, fi) => { const cen = [0, 1, 2].map(r => (s.p[s.i[q] * 3 + r] + s.p[s.i[q + 1] * 3 + r] + s.p[s.i[q + 2] * 3 + r]) / 3), L = Math.hypot(cen[0] - P[0], cen[1] - P[1], cen[2] - P[2]) || 1, t = Math.min(.45, .05 / L + .12), o = P.map((v, r) => v + (cen[r] - v) * t + m[r] * .006);
      for (let j = fi % step; j < DA.length; j += step) { const d = DA[j], c = dot(d, m); if (c < .02) continue; w += c; const h = R.cast(o, d, reach, false); if (h < reach) { g += c * .85 * (h / reach) ** 1.5; continue; } if (d[1] < -.02) { const y = (o[1] - ground) / -d[1]; g += c * (.35 + .4 * Math.min(1, y / 2)); } else g += c; } });
    ao[a] = w ? Math.min(1, g / w * 1.04) : 1; }
  return ao;
}

/** A tyre round the z axis: outer radius R, bead radius r, width w. */
export function tyre(R, r, w, col, n = 44) {
  const s = new Soup(), h = w / 2, d = R - r, prof = [[r + .002, -h * .72], [r + d * .12, -h * .93], [r + d * .45, -h], [r + d * .78, -h * .97], [R - .012, -h * .86], [R, -h * .70], [R + .001, 0], [R, h * .70], [R - .012, h * .86], [r + d * .78, h * .97], [r + d * .45, h], [r + d * .12, h * .93], [r + .002, h * .72]];
  const N = prof.map((p, i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], u = b[1] - a[1], v = -(b[0] - a[0]), l = Math.hypot(u, v); return [u / l, v / l]; });
  for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); prof.forEach(([x, z], i) => s.vert([c * x, q * x, z], [c * N[i][0], q * N[i][0], N[i][1]], K.rubber, col, 1)); }
  const m = prof.length; for (let k = 0; k < n; k++) for (let i = 0; i < m - 1; i++) { const a = k * m + i, b = a + m; s.i.push(a, b, b + 1, a, b + 1, a + 1); } return s;
}
/** A curved sheet standing in for a modelled mesh of bars, seen along x: the shader draws the holes. */
export function sheet(g, side, col, nu = 14, nv = 4) {
  const { lo, hi } = g.bounds(), s = new Soup(), X = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const y = lo[1] + (hi[1] - lo[1]) * j / nv, z = lo[2] + (hi[2] - lo[2]) * i / nu; let x = null, b = 1e9; for (let a = 0; a < g.k.length; a++) { const d = (g.p[a * 3 + 1] - y) ** 2 + (g.p[a * 3 + 2] - z) ** 2; if (d < b) { b = d; x = g.p[a * 3]; } } X.push(s.vert([x, y, z], [side, 0, 0], K.grille, col)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; if (side > 0) s.i.push(a, b, b + 1, a, b + 1, a + 1); else s.i.push(a, b + 1, b, a, a + 1, b + 1); } return s;
}
