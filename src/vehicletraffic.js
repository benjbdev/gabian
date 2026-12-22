// Traffic without the drawing: lanes beside the centre lines of the real roads, curves joining them at junctions, and drivers who keep their distance,
// take turns at junctions, wait at red lights and stop for people. A vehicle never moves into another one: each step is tried first.
const { hypot, atan2, sin, cos, min, max, abs, sqrt, PI, floor, round, exp, sign } = Math;
const wrap = a => atan2(sin(a), cos(a)), key = (x, z) => round(x) + ',' + round(z), HW = .93;
/** Do two boxes {x, z, a, hl, hw} touch, with a margin m round the first? */
export function touch(p, q, m = 0) {
  const dx = q.x - p.x, dz = q.z - p.z, r = p.hl + q.hl + m + 1.5; if (abs(dx) > r || abs(dz) > r) return false;
  const cp = cos(p.a), sp = sin(p.a), cq = cos(q.a), sq = sin(q.a), c = abs(cp * cq + sp * sq), s = abs(sp * cq - cp * sq), hl = p.hl + m, hw = p.hw + m * .5;
  if (abs(dx * cp - dz * sp) > hl + q.hl * c + q.hw * s || abs(dx * sp + dz * cp) > hw + q.hl * s + q.hw * c) return false;
  return abs(dx * cq - dz * sq) <= q.hl + hl * c + hw * s && abs(dx * sq + dz * cq) <= q.hw + hl * s + hw * c;
}
/** Buckets for finding what is near a point. */
class Near { constructor(c = 16) { this.c = c; this.m = new Map(); } clear() { this.m.clear(); } add(o) { const k = floor(o.x / this.c) * 8192 + floor(o.z / this.c), l = this.m.get(k); l ? l.push(o) : this.m.set(k, [o]); }
  some(x, z, f) { const X = floor(x / this.c), Z = floor(z / this.c); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const l = this.m.get((X + i) * 8192 + Z + j); if (l) for (const o of l) if (f(o)) return o; } return null; } }
/** A path with running length. */
function track(p) { const d = [0]; for (let i = 1; i < p.length; i++) d.push(d[i - 1] + hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return { p, d, len: d[d.length - 1] }; }
function at(t, s, o) { const { p, d } = t, n = d.length; let a = 0, b = n - 1; if (n > 6) while (b - a > 1) { const m = (a + b) >> 1; d[m] <= s ? a = m : b = m; } else { while (a < n - 2 && d[a + 1] < s) a++; b = a + 1; } const l = d[b] - d[a] || 1e-6, u = (s - d[a]) / l, A = p[a], B = p[b]; o.x = A[0] + (B[0] - A[0]) * u; o.z = A[1] + (B[1] - A[1]) * u; o.dx = (B[0] - A[0]) / l; o.dz = (B[1] - A[1]) / l; return o; }
function cut(p, a, b) { const t = track(p), o = {}, r = []; at(t, a, o); r.push([o.x, o.z]); for (let i = 0; i < p.length; i++) if (t.d[i] > a + .05 && t.d[i] < b - .05) r.push(p[i]); at(t, b, o); r.push([o.x, o.z]); return r; }
const round_ = p => { if (p.length < 3) return p; const r = [p[0]]; for (let i = 1; i < p.length - 1; i++) { const [A, B, C] = [p[i - 1], p[i], p[i + 1]], q = (M, L) => { const l = hypot(L[0] - M[0], L[1] - M[1]) || 1, k = min(.33, 4 / l); return [M[0] + (L[0] - M[0]) * k, M[1] + (L[1] - M[1]) * k]; }; r.push(q(B, A), q(B, C)); } r.push(p[p.length - 1]); return r; };
function beside(p, o) { const n = p.length, r = []; for (let i = 0; i < n; i++) { const a = p[max(0, i - 1)], b = p[i], c = p[min(n - 1, i + 1)]; let ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]; const lu = hypot(ux, uz), lv = hypot(vx, vz); if (!lu) { ux = vx / lv; uz = vz / lv; vx = ux; vz = uz; } else if (!lv) { ux /= lu; uz /= lu; vx = ux; vz = uz; } else { ux /= lu; uz /= lu; vx /= lv; vz /= lv; } let mx = ux + vx, mz = uz + vz; const m = hypot(mx, mz) || 1; mx /= m; mz /= m; const k = o / max(.6, mx * ux + mz * uz); r.push([b[0] - mz * k, b[1] + mx * k]); } return r; }

/** The roads as lanes. Parked cars that leave no room for a lane come back in `gone`. */
/** A generator: hand it to slices() of stream.js. */
export function* makeRoads(S, park = [], cross = []) {
  let tally = 0; const E = [], ends = new Map(), gone = new Set(), cells = new Map(), C = 40;
  for (let i = 0; i < S.rs.length; i++) { if (!(++tally & 63)) yield;
    const n = S.rm[i * 3], fl = S.rm[i * 3 + 2], half = S.rw[i * 5] / 20, imp = S.rw[i * 5 + 2], way = fl & 8 ? 1 : fl & 16 ? -1 : 0; if (fl & 7 || S.rw[i * 5 + 4] !== 4 || half < (way ? 1.5 : 2.2)) continue;
    const p = []; for (let k = 0; k < n; k++) { const q = (S.rs[i] + k) * 3, x = S.rp[q], z = S.rp[q + 2], l = p[p.length - 1]; if (!l || hypot(x - l[0], z - l[1]) > .05) p.push([x, z]); } if (p.length < 2) continue; const t = track(p); if (t.len < 1.5) continue;
    const e = { p, len: t.len, half, imp, way, pk: [[], []], k: [key(...p[0]), key(...p[p.length - 1])], out: [[], []] }; E.push(e); e.k.forEach((k, j) => (ends.get(k) || ends.set(k, []).get(k)).push([e, j]));
    for (let k = 1; k < p.length; k++) { const [a, b] = [p[k - 1], p[k]], m = max(1, Math.ceil(t.d[k] - t.d[k - 1]) / 20); for (let u = 0; u <= m; u++) { const c = floor((a[0] + (b[0] - a[0]) * u / m) / C) * 8192 + floor((a[1] + (b[1] - a[1]) * u / m) / C), l = cells.get(c); if (!l) cells.set(c, [[e, k]]); else if (!l.some(q => q[0] === e && q[1] === k)) l.push([e, k]); } }
  }
  const nearest = (x, z, f) => { let best = 1e9, r = null; const X = floor(x / C), Z = floor(z / C); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const [e, k] of cells.get((X + i) * 8192 + Z + j) || []) { const a = e.p[k - 1], b = e.p[k], ux = b[0] - a[0], uz = b[1] - a[1], l = hypot(ux, uz), t = max(0, min(1, ((x - a[0]) * ux + (z - a[1]) * uz) / (l * l))), px = x - a[0] - ux * t, pz = z - a[1] - uz * t, d = hypot(px, pz); if (d < best && (!f || f(e))) { best = d; r = { e, d, o: (px * -uz + pz * ux) / l }; } } return r; };
  park.forEach((q, i) => { const n = nearest(q[0], q[1], e => e.half >= 2.4); if (n && n.d < n.e.half + .6) n.e.pk[n.o > 0 ? 1 : 0].push(i); });
  // the width left between the kerbs or parked cars, shared out into lanes
  const lanes = [];
  for (const e of E) { if (!(++tally & 63)) yield;
    const room = () => [-e.half + (e.pk[0].length ? 2.12 : .1), e.half - (e.pk[1].length ? 2.12 : .1)], need = e.way ? 2.25 : 4.6; let [lo, hi] = room();
    while (hi - lo < need && (e.pk[0].length || e.pk[1].length)) { const s = !e.pk[0].length || (e.pk[1].length && e.pk[1].length < e.pk[0].length) ? 1 : 0; e.pk[s].forEach(i => gone.add(i)); e.pk[s] = []; [lo, hi] = room(); }
    const w = hi - lo, mid = (lo + hi) / 2, rev = e.p.slice().reverse(), v = e.imp <= 2 ? 14 : e.imp === 3 ? 11 : e.imp === 4 ? 10 : e.half > 2.6 ? 8 : 6;
    // the slots between the painted dashes (tools/street.py) that parked cars leave free; else the free width is shared out
    const m = e.way ? max(1, round(e.half / 1.65)) : max(2, round(e.half / 1.7)), slot = []; if (e.half >= (e.way ? 2.6 : 2.9)) for (let k = 0; k < m; k++) { const c = -e.half + 2 * e.half * (k + .5) / m; if (c - 1.02 > lo - .15 && c + 1.02 < hi + .15) slot.push(c); }
    const W0 = 2 * e.half / m, ok = e.way ? slot.length : slot.some(c => c > .3) && slot.some(c => c < -.3);
    for (const dir of e.way ? [e.way] : [1, -1]) { const own = e.way ? w : w / 2, mine = ok ? slot.filter(c => e.way || c * dir > .3).map(c => c * dir).sort((p, q) => p - q) : null, n = mine ? mine.length : max(1, min(3, floor(own / 2.95))), W = mine ? W0 : min(3.5, own / n); for (let j = 0; j < n; j++) { const o = mine ? mine[j] : e.way ? mid * dir + (j - (n - 1) / 2) * W : mid * dir + W * (j + .5); const l = { e, dir, j, n, W, o, v, imp: e.imp, q: [], out: [], in: [], stops: [], id: lanes.length }; l.raw = dir > 0 ? e.p : rev; lanes.push(l); e.out[dir > 0 ? 0 : 1].push(l); } }
  }
  // cut lanes back where roads meet, so that the curve has room
  for (const l of lanes) {  if (!(++tally & 63)) yield; const e = l.e, trim = k => { const o = ends.get(k).filter(q => q[0] !== e); return !o.length ? 0 : o.length === 1 ? min(2.5, e.len * .25) : min(max(...o.map(q => q[0].half)) + 1.8, e.len * .42); }; const [k0, k1] = l.dir > 0 ? e.k : [e.k[1], e.k[0]]; l.k0 = k0; l.k1 = k1;
    const p = round_(round_(cut(beside(l.raw, l.o), 0, 1e9).length > 1 ? beside(l.raw, l.o) : l.raw)), t = track(p), a = min(trim(k0), t.len * .45), b = t.len - min(trim(k1), t.len * .45); Object.assign(l, track(cut(p, a, b))); delete l.raw; const n = l.p.length, u = l.p[1], v = l.p[n - 2]; l.h0 = atan2(-(u[1] - l.p[0][1]), u[0] - l.p[0][0]); l.h1 = atan2(-(l.p[n - 1][1] - v[1]), l.p[n - 1][0] - v[0]); l.deg = ends.get(k1).length; bend(l); }
  // joins: turn right from the right-hand lane, left from the left-hand one
  const nodes = new Map();
  for (const [k, es] of ends) {  if (!(++tally & 63)) yield; if (es.length < 2) continue; const N = { k, c: [], hold: new Set(), sig: null }; nodes.set(k, N);
    for (const [e, i] of es) for (const [f, j] of es) { if (e === f) continue; const A = e.out[i ? 0 : 1], B = f.out[j ? 1 : 0]; if (!A.length || !B.length) continue; const turn = wrap(B[0].h0 - A[0].h1); if (abs(turn) > 2.75) continue;
      for (const a of A) { let bs; if (es.length > 2 && turn > .75) bs = a.j === 0 ? [B[0]] : []; else if (es.length > 2 && turn < -.75) bs = a.j === a.n - 1 ? [B[B.length - 1]] : []; else bs = [B[round(a.j * (B.length - 1) / max(1, a.n - 1))]]; for (const b of bs) join(N, a, b, turn); } }
    for (const [e, i] of es) for (const a of e.out[i ? 0 : 1]) if (!a.out.length) for (const [f, j] of es) if (f !== e) for (const b of f.out[j ? 1 : 0].slice(0, 1)) { const t = wrap(b.h0 - a.h1); if (abs(t) < 2.75) join(N, a, b, t); } }
  function join(N, a, b, turn) { const A = a.p[a.p.length - 1], B = b.p[0], ch = hypot(B[0] - A[0], B[1] - A[1]); if (ch > 1 && cos(atan2(-(B[1] - A[1]), B[0] - A[0]) - a.h1) < .05) return; const c = { N, a, b, turn, link: true, q: [], stops: [], hold: false, imp: a.imp, ch, W: min(a.W, b.W) }; a.out.push(c); b.in.push(c); N.c.push(c); }
  for (const todo = lanes.filter(l => !l.out.length); todo.length;) { const l = todo.pop(); if (l.dead) continue; l.dead = true; for (const c of l.in) { c.a.out.splice(c.a.out.indexOf(c), 1); c.N.c.splice(c.N.c.indexOf(c), 1); if (!c.a.out.length) todo.push(c.a); } l.in = []; }     // no way on: nobody drives in
  for (const [x, z, a, w] of cross) for (const l of lanes) {  if (!(++tally & 63)) yield; if (l.dead) continue; const p = l.p[0], m = l.len + 12; if (abs(p[0] - x) > m || abs(p[1] - z) > m) continue; let b = 1e9, s = 0; const o = {}; for (let u = -7; u <= l.len + 7; u += .5) { at(l, u, o); const d = hypot(o.x - x, o.z - z); if (d < b) { b = d; s = u; } } at(l, s, o); if (b < w / 2 + .5 && abs(o.dx * cos(a) - o.dz * sin(a)) > .6) l.stops.push({ s: max(.01, min(l.len, s)), over: s, x, z, a, w }); }
  // lights where at least three arms of busier roads meet
  const sig = []; for (const N of nodes.values()) { const es = ends.get(N.k); if (es.length < 3 || es.filter(q => q[0].imp <= 4).length < 3 || !es.some(q => q[0].imp <= 3)) continue; const x = es[0][0].p[es[0][1] ? es[0][0].p.length - 1 : 0]; let J = sig.find(s => hypot(s.x - x[0], s.z - x[1]) < 45); if (!J) sig.push(J = { x: x[0], z: x[1], nodes: [], axis: null, t: (x[0] * .37 + x[1] * .21) % 52 }); J.nodes.push(N); N.sig = J; }
  for (const J of sig) { const l = J.nodes.flatMap(N => N.c.map(c => c.a)).sort((p, q) => p.imp - q.imp || q.W * q.n - p.W * p.n)[0]; J.axis = l ? l.h1 : 0; }
  for (const N of nodes.values()) for (const c of N.c) c.busy = N.c.length > 1 && (N.k && ends.get(N.k).length > 2);
  return { lanes: lanes.filter(l => !l.dead), nodes, sig, gone, nearest };
}
/** How fast the tightest bend may be taken. */
function bend(t) { let r = 1e3; for (let i = 1; i < t.p.length - 1; i++) { const [a, b, c] = [t.p[i - 1], t.p[i], t.p[i + 1]], u = atan2(b[1] - a[1], b[0] - a[0]), v = atan2(c[1] - b[1], c[0] - b[0]), k = abs(wrap(v - u)); if (k > .02) r = min(r, (t.d[i + 1] - t.d[i - 1]) / 2 / k); } t.vm = max(2.4, sqrt(2.3 * r)); }
function curve(c) { const { a, b } = c, A = a.p[a.p.length - 1], B = b.p[0], D = max(.05, c.ch), t = max(.02, abs(c.turn)), h = D * .6667 * Math.tan(t / 4) / sin(min(t, 3) / 2), P = [A[0] + cos(a.h1) * h, A[1] - sin(a.h1) * h], Q = [B[0] - cos(b.h0) * h, B[1] + sin(b.h0) * h], n = max(3, min(16, round(D / 1.1))), p = []; for (let i = 0; i <= n; i++) { const u = i / n, v = 1 - u, w = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u]; p.push([w[0] * A[0] + w[1] * P[0] + w[2] * Q[0] + w[3] * B[0], w[0] * A[1] + w[1] * P[1] + w[2] * Q[1] + w[3] * B[1]]); } Object.assign(c, track(p)); bend(c); }
/** Curves of the same junction that a second car could not use at the same time. */
function clash(c) { if (c.clash) return c.clash; const l = []; for (const o of c.N.c) { if (o === c || o.a === c.a) continue; if (!o.p) curve(o); if (!c.p) curve(c); let m = 1e9; for (const p of c.p) for (const q of o.p) m = min(m, hypot(p[0] - q[0], p[1] - q[1])); if (m < 2.35) l.push(o); } return c.clash = l; }

const GREEN = 21, CYCLE = 52;
/** 0 red, 1 amber, 2 green for a car arriving with heading h. */
export function light(J, h, t) { const main = abs(cos(h - J.axis)) > .7071, u = (t + J.t + (main ? 0 : CYCLE / 2)) % CYCLE; return u < GREEN ? 2 : u < GREEN + 2.6 ? 1 : 0; }

/** The drivers. kinds: [{name, len, wid, wheel, share, two, big}]; still: boxes that never move. */
export function makeDrivers(roads, kinds, still, rnd) {
  const cars = [], hash = new Near(), fix = new Near(); still.forEach(b => fix.add(b)); let time = 0, turnNo = 0, pool = [], sum = 0, cen = null; const o1 = {}, o2 = {}, test = { x: 0, z: 0, a: 0, hl: 1, hw: 1 };
  /** Point of the car's path, f metres ahead of its middle. */
  const along = (c, f, o) => { let i = c.i, s = c.s + f; while (s < 0 && i > 0) s += c.path[--i].len; while (s > c.path[i].len && i < c.path.length - 1) s -= c.path[i++].len; return at(c.path[i], s, o); };
  function pose(c, f, o) { const F = c.K.wheel.xF, R = c.K.wheel.xR; along(c, f + F, o1); along(c, f + R, o2); o.a = atan2(-(o1.z - o2.z), o1.x - o2.x); const k = -R / (F - R); o.x = o2.x + (o1.x - o2.x) * k - sin(o.a) * -c.off * -1; o.z = o2.z + (o1.z - o2.z) * k + cos(o.a) * c.off; o.steer = max(-.62, min(.62, wrap(atan2(-o1.dz, o1.dx) - o.a))); return o; }
  const hits = (c, b, m = 0) => hash.some(b.x, b.z, o => o !== c && o.on && touch(b, o, m)) || fix.some(b.x, b.z, o => touch(b, o, 0));
  function choose(c, l) { const o = l.out.filter(k => !c.K.big || k.b.W >= 3 && k.ch > (abs(k.turn) > .8 ? 7 : 0)), L = o.length ? o : l.out; let w = L.map(k => (k.imp >= k.b.imp ? 3 : 1) * (abs(k.turn) < .5 ? 2 : 1) * (k.b.imp <= 4 ? 2 : 1) / (1 + k.b.q.length * .4)), t = rnd() * w.reduce((a, b) => a + b, 0), i = 0; while (i < L.length - 1 && (t -= w[i]) > 0) i++; return L[i]; }
  function extend(c) { let left = c.path[c.i].len - c.s; for (let i = c.i + 1; i < c.path.length; i++) left += c.path[i].len; while (left < 48 && c.path.length < c.i + 24) { const l = c.path[c.path.length - 1]; if (l.link) { c.path.push(l.b); left += l.b.len; } else { const k = choose(c, l); if (!k) break; if (!k.p) curve(k); c.path.push(k); left += k.len; } } while (c.i > 3 && c.path[0].len + c.path[1].len < 1e9) { let back = c.s; for (let i = 1; i < c.i; i++) back += c.path[i].len; if (back < c.len + 3) break; if (c.path[0].link) drop(c, c.path[0]); c.path.shift(); c.i--; } }
  const drop = (c, k) => { if (k.N.hold.has(c)) { c.held = c.held.filter(q => q !== k); if (!c.held.length) k.N.hold.delete(c); } }, enter = (c, t) => t.q.push(c), leave = (c, t) => { const i = t.q.indexOf(c); if (i >= 0) t.q.splice(i, 1); };
  function away(c) { if (!c.on) return; leave(c, c.path[c.i]); for (const k of c.held) k.N.hold.delete(c); c.held = []; c.on = false; c.e = null; }
  function spawn(c, ok) { for (let t = 0; t < 14; t++) { let u = rnd() * sum, i = 0, j = pool.length - 1; while (i < j) { const m = (i + j) >> 1; pool[m].w < u ? i = m + 1 : j = m; } const l = pool[i]?.l; if (!l) return false; const K = c.K, s = K.len / 2 + .5 + rnd() * max(0, l.len - K.len - 1); if (l.len < K.len + 1 || (K.big && (l.W < 3.05 || l.imp > 4))) continue;
    Object.assign(c, { path: [l], i: 0, s, v: l.v * .6, off: 0, held: [], wait: 0, still: 0, acc: 0, spin: rnd() * 6, brake: 0, bias: .82 + rnd() * .3, side: (rnd() - .5) * (K.two ? .7 : .22), fresh: true, e: l, care: 0, blink: 0, px: null }); if (K.big) c.side = 0; c.off = c.side; extend(c); pose(c, 0, c); if (!ok(c.x, c.z) || hits(c, c, 3)) continue; if (l.q.some(o => abs(o.s - s) < (o.len + c.len) / 2 + 5 + c.v)) continue; c.on = true; enter(c, l); hash.add(c); return true; } c.on = false; c.e = null; return false; }
  function centre(x, z, R) { cen = { x, z }; pool = []; sum = 0; for (const l of roads.lanes) { const m = l.p[l.p.length >> 1], d = hypot(m[0] - x, m[1] - z); if (d > R || l.len < 6) continue; sum += l.len * (l.imp <= 3 ? 3.4 : l.imp === 4 ? 2.8 : l.e.half > 2.6 ? 1 : .35) * (d < 280 ? 1.8 : 1); pool.push({ l, w: sum }); } }
  /** May the car go into the junction now? */
  function grant(c, k, dist, J) { if (c.held.includes(k)) return true; const N = k.N;
    if (N.sig && k.a.imp <= 5) { const g = light(N.sig, k.a.h1, time); if (g === 0 || (g === 1 && dist > c.v * c.v / 6)) { c.red = true; return false; } }
    const cl = clash(k); if (cl.length) { for (const o of N.hold) if (o !== c && o.held.some(q => cl.includes(q))) return false;
      if (c.wait < 7) for (const o of cl) { if (o.imp > k.imp || (o.imp === k.imp && !(o.turn < k.turn - .6))) continue; if (N.sig && light(N.sig, o.a.h1, time) === 0) continue; for (const q of o.a.q) if (q !== c && q.v > 1.5 && q.path[q.i + 1] === o && (o.a.len - q.s - q.len / 2) / q.v < 2.6) return false; } }
    // room on the far side
    let b = 1e9; for (const o of k.b.q) if (o !== c) b = min(b, o.s - o.len / 2 + (o.v > 3 ? 8 : 0)); if (cl.length && b < c.len + 1.2) return false; N.hold.add(c); c.held.push(k); return true; }
  function drive(c, dt, eye, folk) {
    const K = c.K, near = hypot(c.x - eye.x, c.z - eye.z) < 170, B = 2.6; let v = c.path[c.i].vm; v = min(v, (c.path[c.i].v || 9) * c.bias, K.big ? 9 : 99); let why = 0; c.red = false; const stop = (d, w) => { const u = d <= .15 ? 0 : sqrt(2 * B * (d - .1)); if (u < v) { v = u; why = w; } };
    // cars ahead on the path, bends, junctions and crossings
    let d = -c.s, reach = 14 + c.v * c.v / 4, blink = 0; for (let i = c.i; i < c.path.length && d < reach; i++) { const t = c.path[i]; let g = 1e9, w = null; for (const o of t.q) if (o !== c && (d + o.s > 0) && d + o.s < g) { g = d + o.s; w = o; } if (w) { const gap = g - (c.len + w.len) / 2 - (K.two ? 1 : 1.5); const u = sqrt(max(0, w.v * w.v * .8 + 2 * B * gap)); if (gap <= .1) stop(0, 1); else if (u < v) { v = u; why = 1; } }
      if (i > c.i) { const u = sqrt(t.vm * t.vm + 2 * 1.6 * max(0, d)); if (u < v) v = u; const f = (t.v || 99) * c.bias, x = sqrt(f * f + 2 * 1.2 * max(0, d)); if (x < v) v = x; }
      if (t.link && i > c.i - 1 && t.busy) { if (abs(t.turn) > .6 && d < 32) blink ||= sign(t.turn); if (i > c.i && d - c.len / 2 < 5 + c.v * c.v / 4.4) { if (!grant(c, t, d - c.len / 2)) { stop(d - c.len / 2 - .9, 2); break; } } }
      if (near && folk) for (const x of t.stops) { const q = d + x.s - c.len / 2 - 2.5; if (q > -1.4 && q < 4 + c.v * c.v / 4 && folk(x)) { stop(q, 3); } }
      d += t.len; }
    // whatever stands across the way ahead
    const far = min(16, 2.2 + c.v * c.v / 6 + c.v * .25); test.hl = c.hl; test.hw = c.hw; for (let f = 1.2; f <= far; f += 1.8) { pose(c, f, test); const o = hash.some(test.x, test.z, o => o !== c && o.on && touch(test, o, .25) && !(o.block === c && c.no < o.no)); if (o) { c.block = o; stop(f - 1.4, 4); break; } else if (f === 1.2) c.block = null; }
    if (near && folk) { c.care -= dt; if (c.care < 0) { c.care = .22; c.man = false; if (hypot(c.x - eye.x, c.z - eye.z) < 90) { const r = max(1.3, c.hw + .45); for (const f of [1.2, 3.4]) { along(c, c.hl + f, o1); if (folk({ x: o1.x, z: o1.z, r })) { c.man = true; break; } } } } if (c.man && c.shy < 9) { stop(.1, 3); c.shy = (c.shy || 0) + dt; } else if (!c.man) c.shy = 0; }
    c.blink = blink; const a0 = c.v < v ? min((K.big ? 1.1 : K.two ? 2.6 : 2) * (1 - c.v / 24), (v - c.v) / dt) : max(-7.5, (v - c.v) / max(dt, .12)); c.acc += (a0 - c.acc) * min(1, dt * 7); c.v = max(0, c.v + a0 * dt); if (v < .05 && c.v < .4) c.v = 0; const ds = c.v * dt;
    if (ds > 0) { pose(c, ds, test); test.hl = c.hl; test.hw = c.hw; if (hash.some(test.x, test.z, o => o !== c && o.on && touch(test, o, .04) && !(touch(c, o) && hypot(o.x - test.x, o.z - test.z) >= hypot(o.x - c.x, o.z - c.z)))) c.v = 0; else { c.s += ds; c.spin += ds / K.wheel.r; while (c.s > c.path[c.i].len && c.i < c.path.length - 1) { leave(c, c.path[c.i]); c.s -= c.path[c.i++].len; enter(c, c.path[c.i]); c.e = c.path[c.i]; } let back = c.s - c.len / 2 - .6; for (let i = c.i - 1; i >= 0 && back > 0; i--) { if (c.path[i].link && c.held.includes(c.path[i])) drop(c, c.path[i]); back -= c.path[i].len; }
      const a = c.a; pose(c, 0, c); c.yaw = wrap(c.a - a) / dt; } } else c.yaw = 0;
    c.brake += ((why && c.v < 7 && v <= c.v + .2 || a0 < -.7 ? 1 : 0) - c.brake) * min(1, dt * 12); c.wait = c.v < .3 && !c.red ? c.wait + dt : 0; c.still = c.v < .15 && !c.red && why !== 3 ? c.still + dt : 0; c.why = why; }
  /** Moves everything on by dt. hidden(x, z) tells where a vehicle may appear or vanish unseen. */
  function step(dt, eye, { n, R, hidden, folk }) {
    time += dt; const jump = !cen || hypot(cen.x - eye.x, cen.z - eye.z) > 260; if (jump || hypot(cen.x - eye.x, cen.z - eye.z) > 90) centre(eye.x, eye.z, R); const free = jump ? () => true : hidden;
    while (cars.length < n) { let r = rnd() * kinds.reduce((a, k) => a + k.share, 0), K = kinds[0]; for (const k of kinds) if ((r -= k.share) <= 0) { K = k; break; } cars.push({ K, no: cars.length, len: K.len, hl: K.len / 2, hw: K.hw || HW, v: 0, on: false, held: [], e: null, seed: rnd() }); }
    hash.clear(); for (const c of cars) if (c.on) hash.add(c); let made = 0;
    for (const c of cars) { if (c.on && (hypot(c.x - eye.x, c.z - eye.z) > R + 90 || (c.still > 14 && hidden(c.x, c.z)))) away(c); if (!c.on && (jump || made < 6)) { made++; spawn(c, free); } }
    const sub = max(1, Math.ceil(dt / .05)); turnNo++; for (let k = 0; k < sub; k++) for (const c of cars) if (c.on) { const far = abs(c.x - eye.x) + abs(c.z - eye.z) > 330; if (far && (c.no + turnNo) % 2) continue; extend(c); if (c.path.length === 1 && c.path[0].len - c.s < 2) { away(c); continue; } drive(c, dt / sub * (far ? 2 : 1), eye, folk); }
  }
  return { cars, step, away, get time() { return time; }, clashes() { let n = 0; const l = cars.filter(c => c.on); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (touch(l[i], l[j])) n++; return n; }, against() { let n = 0; for (const c of cars) if (c.on && fix.some(c.x, c.z, o => touch(c, o))) n++; return n; } };
}
/** Boxes swept by cars along every lane near a point, to find parked cars that stand in the way. */
export function blocked(roads, boxes, x, z, R) { const g = new Near(), bad = new Set(), o = {}, t = { hl: 2.35, hw: .98 }; boxes.forEach(b => g.add(b)); const run = p => { for (let s = 0; s <= p.len; s += 1) { at(p, s, o); t.x = o.x; t.z = o.z; t.a = atan2(-o.dz, o.dx); g.some(t.x, t.z, b => { if (touch(t, b, .05)) bad.add(b); return false; }); } }; for (const l of roads.lanes) { if (hypot(l.p[0][0] - x, l.p[0][1] - z) > R) continue; run(l); for (const c of l.out) { if (!c.p) curve(c); run(c); } } return bad; }
