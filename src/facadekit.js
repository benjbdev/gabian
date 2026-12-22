// Real relief on the walls and roofs nobody photographed, built only near the eye: shutters folded back, sills, cornices, iron balconies, downpipes,
// air conditioners, chimneys with their pots, aerials. Places come from layout() and hw() in facade.js, which the wall shader follows too.
import * as THREE from 'three';
import { SHUT, WALLS, layout, shopFront, h1, hw, covered } from './facade.js';
import { Sheet, M, rail, streams, kitMaterials } from './photo.js';

const lin = a => a.map(h => { const c = new THREE.Color('#' + h); return [c.r, c.g, c.b]; }), SH = lin(SHUT), WA = lin(WALLS), CELL = 64, NEAR = 150, FAR = 230;
const mul = (c, k) => c.map(v => v * k), mod = (a, n) => ((a % n) + n) % n;
function dress(A, I, f, w, bare) {
  const { L, H, g, st, s1, s2, id } = w, { gf, n, cw, nf, fh } = layout(st, L, H), s = (m, c, o) => ({ m, c, ...o }), shc = SH[Math.floor(mod(s2 + s1 * 3, 8))], wall = WA[Math.floor(mod(s1 * 7 + s2, 12))], stone = [.55, .50, .42];
  if (!bare) {
    if (st <= 1 && L > 2) { const c = mul(wall, .92); A.block(0, L, g + H - .30, g + H - .14, 0, .16, s(M.solid, c)); A.block(0, L, g + H - .14, g + H, 0, .32, s(M.solid, c)); }      // cornice in two steps
    if (st === 0 && H > 6.6) A.block(0, L, g + gf - .22, g + gf - .04, 0, .07, s(M.solid, mul(wall, .98)));
    const shop = shopFront(s1, L, H, 2, st), bal = st === 0 && h1(s1 * 3.1 + s2) < .45, every = h1(s2 * 1.3 + 5) < .35;
    for (let f1 = -1; f1 < nf; f1++) for (let cx = 0; cx < n; cx++) {
      if (st > 2 || (f1 < 0 && (shop || st === 2 || H <= 2.6 || (cx === Math.floor(h1(s2 + 1.7) * n))))) continue;
      const last = f1 === nf - 1 && nf > 2, x = cx * cw + cw / 2, y = g + (f1 < 0 ? 0 : gf + f1 * fh), hc = hw(cx, f1, s1, s2), t = fr(hc * 57.7);
      if (st === 2) { if (s1 < 150 && !(h1(s2) >= .5 && cx % 3 >= 1.5)) rail(A, I, f, cx * cw + (cx === 0 ? .18 : 0), (cx + 1) * cw - (cx === n - 1 ? .18 : 0), y + .02, .03, 1, id + cx, false); continue; }
      const wd = f1 < 0 ? 1.04 : st === 1 ? 1.15 : last ? .92 : 1.04, y0 = f1 < 0 ? 1.05 : st === 1 ? .9 : last ? .85 : .40, h = f1 < 0 ? Math.min(1.6, gf - 1.5) : st === 1 ? 1.35 : Math.min(last ? 1.45 : 2.15, fh * .72), sw = f1 < 0 && st !== 1 ? 0 : Math.min(wd * .5, (cw - wd) * .5 - .06), a = x - wd / 2, b = x + wd / 2;
      if (hc >= .22 && hc < .93 && sw > .2) for (const [p, q] of [[a - sw - .02, a - .02], [b + .02, b + sw + .02]]) A.block(p, q, y + y0 - .03, y + y0 + h + .03, .02, .065, s(M.paint, shc));
      const deep = bal && f1 >= 0 && !last && (f1 === 0 || every);
      if (deep) { const p = a - .35, q = b + .35, top = y + y0 - .04; A.block(p, q, top - .12, top, 0, .62, s(M.solid, stone)); for (const e of [p + .12, q - .26]) { A.block(e, e + .14, top - .34, top - .12, 0, .30, s(M.solid, stone)); A.block(e, e + .14, top - .22, top - .12, .30, .50, s(M.solid, stone)); } rail(A, I, f, p + .02, q - .02, top, .58, 2, id + cx + f1 * 7, true, 0); }
      else { A.block(a - .14, b + .14, y + y0 - .13, y + y0 - .02, 0, .11, s(M.solid, stone)); if (st === 0 && f1 >= 0 && y0 < .5) rail(A, I, f, a, b, y + y0 - .02, .05, t < .5 ? 1 : 2, id + cx + f1 * 7, false); }
      if (t > .93 && !deep && f1 >= 0) { const p = b + sw + .06; if (p + .8 < (cx + 1) * cw + .3 && p + .8 < L - .1) { A.block(p, p + .78, y + .5, y + 1.04, .10, .40, s(M.solid, [.60, .60, .57])); A.block(p + .06, p + .5, y + .55, y + .99, .40, .405, s(M.solid, [.10, .10, .10])); A.block(p + .08, p + .12, y + .42, y + .5, 0, .38, s(M.solid, [.2, .2, .2])); A.block(p + .64, p + .68, y + .42, y + .5, 0, .38, s(M.solid, [.2, .2, .2])); } }
    }
    if (st <= 2 && H > 5 && L > 4) { const c = h1(id) < .5 ? [.30, .31, .31] : mul(wall, .8); A.block(L - .16, L - .06, g, g + H - .2, .03, .13, s(M.solid, c)); for (let y = g + 1; y < g + H - 1; y += 2.4) A.block(L - .18, L - .04, y, y + .05, 0, .14, s(M.solid, mul(c, .8))); }
  }
  // on the roof: always footed below the eave, so nothing hangs in the air
  if (st <= 2 && H > 5 && L > 5 && h1(id * 1.7) < .55) {
    const x = .8 + h1(id + 3) * (L - 2.4), d = -(.9 + 1.4 * h1(id + 5)), k = .7 + .6 * h1(id + 6), y = g + H + 1.15 + .5 * h1(id + 7), c = mul(wall, .85), v = d - .45; A.block(x, x + k, g + H - .5, y, v, d, s(M.solid, c)); A.block(x - .05, x + k + .05, y, y + .08, v - .05, d + .05, s(M.solid, stone));
    A.poly([[x, g + H - .5, v], [x + k, g + H - .5, v], [x + k, y, v], [x, y, v]].reverse(), s(M.solid, c)); for (let e = x + .10; e < x + k - .2; e += .28) A.block(e, e + .18, y + .08, y + .42, v + .13, v + .31, s(M.solid, [.42, .17, .09]));
    if (h1(id + 9) < .6) { const e = x + k * .5, q = [.32, .33, .34], z = v + .06, t = y + 1.9; A.block(e, e + .035, y, t, z, z + .035, s(M.solid, q)); A.block(e - .55, e + .6, t - .18, t - .155, z, z + .025, s(M.solid, q)); for (let i = 0; i < 7; i++) { const w = .34 - i * .03, p = e - .5 + i * .17; A.block(p, p + .012, t - .175, t - .163, z - w, z + w, s(M.solid, q)); } }
  }
}
const fr = x => x - Math.floor(x);
export function makeRelief({ scene, shadows, world } = {}) {
  const cells = new Map(), index = new Map(), done = new Set(), mat = kitMaterials(); let tick = 0;
  function file(t) {                                                       // a tile's walls into cells
    const { F, bs } = t, key = `${t.i}_${t.j}`; if (!F) return;
    for (let i = 0; i < F.length / 9; i++) { const o = i * 9, [x1, z1, x2, z2, g, top, lo, b, fl] = F.subarray(o, o + 9), L = Math.hypot(x2 - x1, z2 - z1), H = top - g; if (fl === 1 || L < 1.7 || H < 2.7 || lo > g + 2.6 || x1 < -420 || x1 > 860 || z1 < -1120 || z1 > -180) continue;
      const k = Math.floor((x1 + x2) / 2 / CELL) + ',' + Math.floor((z1 + z2) / 2 / CELL), st = bs[b * 4]; let l = index.get(k); if (!l) index.set(k, l = []);
      l.push({ x1, z1, L, H, g, u: [(x2 - x1) / L, (z2 - z1) / L], st: st === 2 && Math.abs((x1 + x2) / 2 - 230) < 560 && Math.abs((z1 + z2) / 2 + 640) < 380 ? 0 : st, s1: bs[b * 4 + 1], s2: bs[b * 4 + 2], id: (i * 13.7 + t.i * 5.1 + t.j * 3.3) % 911, key, i }); }
  }
  function make(k) {
    const l = index.get(k); if (!l) return null; const f = { L: 1, y0: 0, yt: 1, o: [0, 0], u: [1, 0], n: [0, 1] }, A = new Sheet(f), I = new Sheet(f);
    for (const w of l) { Object.assign(f, { o: [w.x1, w.z1], u: w.u, n: [-w.u[1], w.u[0]] }); dress(A, I, f, w, covered(w.key, w.i)); }
    const out = [[A, mat.solid], [I, mat.iron]].filter(p => p[0].n).map(([S, m]) => { const q = new THREE.Mesh(S.geometry(), m); q.matrixAutoUpdate = false; scene.add(q); shadows?.add(q); return q; }); return out;
  }
  const drop = c => { for (const q of c || []) { scene.remove(q); shadows?.remove?.(q); q.geometry.dispose(); } };
  return { update(eye) {
    for (const f of streams) f(eye); if (!world || tick++ % 6) return;
    for (const t of world.tiles.values()) if (t.state === 2 && !done.has(t)) { done.add(t); file(t); }
    const ci = Math.floor(eye.x / CELL), cj = Math.floor(eye.z / CELL), R = Math.ceil(NEAR / CELL), far = c => { const [i, j] = c.split(',').map(Number); return Math.hypot(Math.max(0, Math.abs(eye.x - (i + .5) * CELL) - CELL / 2), Math.max(0, Math.abs(eye.z - (j + .5) * CELL) - CELL / 2), Math.max(0, eye.y - 40)); };
    let best = null, bd = NEAR; for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) { const k = i + ',' + j; if (cells.has(k) || !index.has(k)) continue; const d = far(k); if (d < bd) { bd = d; best = k; } }
    if (best) cells.set(best, make(best)); for (const [k, c] of cells) if (far(k) > FAR) { drop(c); cells.delete(k); }
  } };
}
