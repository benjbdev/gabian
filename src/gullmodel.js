// A yellow-legged gull (Larus michahellis) built feather by feather, life size, front +x, right wing +z, and the shader that poses it.
// Every wing vertex knows two places: the open wing, which the rig in the vertex shader bends at shoulder and wrist, and the wing folded on the flank.
import * as THREE from 'three';
import { makeMaterial, U } from './shading.js';
const { min, max, abs, sin, cos, PI, hypot, sqrt } = Math, clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, D = PI / 180;
/** Smooth curve through [x, y...] rows sorted by x. */
function curve(rows) {
  const n = rows.length, m = rows.map((r, i) => { const a = rows[max(0, i - 1)], b = rows[min(n - 1, i + 1)]; return r.map((_, k) => k ? (b[k] - a[k]) / (b[0] - a[0]) : 0); });
  return x => { let i = 0; while (i < n - 2 && x > rows[i + 1][0]) i++; const a = rows[i], b = rows[i + 1], h = b[0] - a[0], t = clamp((x - a[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
    return a.slice(1).map((v, k) => v * (2 * t3 - 3 * t2 + 1) + m[i][k + 1] * h * (t3 - 2 * t2 + t) + b[k + 1] * (3 * t2 - 2 * t3) + m[i + 1][k + 1] * h * (t3 - t2)); };
}
// ---------------------------------------------------------------- measures, taken from photographs
const BODY = curve([ // x: top, bottom, half width
  [-.245, .004, -.004, .002], [-.235, .011, -.013, .013], [-.20, .017, -.025, .024], [-.16, .024, -.037, .035], [-.12, .036, -.050, .045], [-.08, .049, -.062, .054], [-.04, .057, -.069, .060], [0, .060, -.071, .062], [.04, .060, -.068, .059], [.08, .057, -.060, .050],
  [.115, .052, -.048, .040], [.145, .049, -.037, .0325], [.175, .0485, -.027, .0290], [.204, .0435, -.019, .0262], [.222, .0350, -.0155, .0212], [.236, .0245, -.0118, .0140], [.243, .0185, -.0075, .0088], [.2455, .010, -.001, .003]]);
const LE = curve([[.02, .085], [.08, .092], [.15, .106], [.22, .120], [.28, .127], [.33, .121], [.38, .105], [.43, .084], [.5, .054], [.6, .012], [.72, -.04]]), TE = curve([[.02, -.10], [.08, -.09], [.15, -.079], [.3, -.075], [.4, -.077], [.5, -.079], [.6, -.069], [.72, -.045]]);
const REAR = curve([[.02, -.02], [.15, .018], [.28, .046], [.33, .058], [.38, .066], [.445, .0765]]);        // where the small coverts end
const FOLD = curve([[-.38, .021, .009, .007], [-.31, .018, .0135, .013], [-.25, .016, .019, .021], [-.20, .0135, .027, .031], [-.15, .010, .039, .043], [-.10, .006, .051, .056], [-.05, 0, .062, .067], [0, -.002, .066, .070], [.05, 0, .060, .064], [.10, .004, .047, .048], [.13, .006, .038, .036]]);
const surf = (x, z) => { const l = LE(z)[0], t = TE(z)[0], c = clamp((l - x) / (l - t), 0, 1.1), H = mix(.017, .006, smooth(.2, .5, z)); return .035 + H * sin(PI * clamp(c, 0, 1) ** .6) - .010 * c * c; };
/** A point on the folded wing: th is the angle from the top of the back, r the height above the skin. */
const lay = (x, th, r) => { const [y, h, w] = FOLD(x), c = cos(th * D), s = sin(th * D); return [x, y + (h + r) * c, (w + r) * s]; };
export const K = { body: 0, primary: 1, secondary: 2, tertial: 3, greater: 4, primcov: 5, median: 6, under: 7, shell: 8, scap: 9, tail: 10, bill: 11, eye: 12, leg: 13, foot: 14, claw: 15, mouth: 16, alula: 17, paint: 18, thigh: 19 };
const PART = { body: 0, head: 1, jaw: 2, wing: 4, tail: 5, tibia: 6, tarsus: 7, foot: 8 };
const wHand = z => smooth(.235, .375, z), wArm = z => smooth(.012, .06, z);

class Builder {
  constructor() { this.a = { position: [], normal: [], aP1: [], aN1: [], aR: [], aW: [], aF: [] }; this.i = []; }
  /** A sheet of nu x nv quads. f(i, j) gives { p, q (folded), R: [root x, root z, fan], W: [w1, w2, ao], F: [u, v, id, len] }. side -1 mirrors it; loop joins j's ends. */
  sheet(nu, nv, part, kind, f, side = 1, loop = false, flip = false) {
    const a = this.a, o = a.position.length / 3, g = [], w = nv + 1; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) g.push(f(i, j));
    const norm = k => { const N = g.map(() => [0, 0, 0]); for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const q = [i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1, i * w + j + 1], P = q.map(n => g[n][k] || g[n].p), e = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]], d = [P[3][0] - P[1][0], P[3][1] - P[1][1], P[3][2] - P[1][2]], c = [e[1] * d[2] - e[2] * d[1], e[2] * d[0] - e[0] * d[2], e[0] * d[1] - e[1] * d[0]]; for (const n of q) for (let t = 0; t < 3; t++) N[n][t] += c[t]; }
      if (loop) for (let i = 0; i <= nu; i++) { const A = N[i * w], B = N[i * w + nv]; for (let t = 0; t < 3; t++) A[t] = B[t] = A[t] + B[t]; }
      return N.map(n => { const l = (hypot(...n) || 1) * (flip ? -1 : 1); return n.map(v => v / l); }); };
    const N = norm('p'), M = g[0].q ? norm('q') : N;
    g.forEach((v, n) => { const q = v.q || v.p, R = v.R || [0, 0, 0], W = v.W || [0, 0, 1], F = v.F || [0, 0, 0, 1]; a.position.push(v.p[0], v.p[1], v.p[2] * side); a.normal.push(N[n][0], N[n][1], N[n][2] * side); a.aP1.push(q[0], q[1], q[2] * side); a.aN1.push(M[n][0], M[n][1], M[n][2] * side); a.aR.push(R[0], R[1], R[2], side); a.aW.push(part, W[0], W[1], W[2]); a.aF.push(F[0], F[1], kind * 32 + F[2], F[3]); });
    const cw = (side < 0) !== flip; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = o + i * w + j, q = p + w; cw ? this.i.push(p, q + 1, q, p, p + 1, q + 1) : this.i.push(p, q, q + 1, p, q + 1, p + 1); }
  }
  geometry() { const g = new THREE.BufferGeometry(), n = { aR: 4, aW: 4, aF: 4 }; for (const k in this.a) g.setAttribute(k, new THREE.Float32BufferAttribute(this.a[k], n[k] || 3)); g.setIndex(this.i); return g; }
}
const along = (n, tip) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return tip ? 1 - (1 - t) ** 1.7 : t; });       // more rows towards the tip
/** One feather. a: root, b: tip on the open wing (x, z); fold: { x0, x1, t0, t1, r } on the flank. */
function feather(B, q, s, kind, id, a, b, { wide, lead = .5, bow = 0, off = 0, tilt = .0022, fan = 0, tip = .16, sharp = 1, root = .4, hand, arm, fold, y, part = PART.wing, ao = 1, len }) {
  const [nu, nv] = q, U_ = along(nu, true), dx = b[0] - a[0], dz = b[1] - a[1], L = hypot(dx, dz), ex = dx / L, ez = dz / L; hand ??= wHand(a[1]); arm ??= wArm(a[1]);
  B.sheet(nu, nv, part, kind, (i, j) => { const u = U_[i], v = j / nv * 2 - 1, e = u > 1 - tip ? max(0, 1 - ((u - 1 + tip) / tip) ** (2 * sharp)) ** (.5) : 1, w = wide * min(1, root + 2.2 * u) * max(e, .02), sd = v * w * (v > 0 ? lead : 1 - lead) * 2;
    const bw = bow * 4 * u * (1 - u), x = a[0] + dx * u + ez * (sd + bw), z = a[1] + dz * u - ex * (sd + bw), Y = (y ? y(x, z, u, v) : surf(x, z)) + off + tilt * v * min(1, u * 3) - .0016 * v * v * (wide / .014);
    let f; if (fold) { const X = mix(fold.x0, fold.x1, u), t = mix(fold.t0, fold.t1, u), rad = max(.020, FOLD(X)[2]); f = lay(X, t + sd / rad / D, fold.r * (1 - u * (fold.sink || 0)) + tilt * 1.1 * v * min(1, u * 3)); }
    return { p: [x, Y, z], q: f, R: [a[0], a[1], fan], W: [hand, arm, ao], F: [u, v, id, len || L] }; }, s);
}
/** q: 0 the player's bird, 1 a gull a few metres off, 2 far, 3 a speck. */
export function gullGeometry(q = 0) {
  const B = new Builder(), hi = q === 0, S = [1, -1];
  // body, neck and head: one loft
  { const nu = [76, 34, 15, 8][q], nv = [44, 22, 10, 6][q], a = -.245, b = .2455; B.sheet(nu, nv, PART.body, K.body, (i, j) => { const t = i / nu, x = mix(a, b, 1 - (1 - t) ** 1.18), [yt, yb, w] = BODY(x), th = (j / nv * 2 - 1) * PI, c = cos(th), n = sin(th), m = (yt + yb) / 2 + (x > .15 ? -.002 : .006), y = c > 0 ? m + (yt - m) * c ** .94 : m - (m - yb) * (-c) ** .96;
      return { p: [x, y, w * n * (1 + .05 * abs(n * c))], W: [smooth(.015, .150, x), smooth(.115, .185, x), 1], F: [x, th, 0, w] }; }, 1, true, true); }
  if (q < 3) {
    // bill: the upper mandible with its hook, then the lower with the gonys
    const nb = [14, 7, 3][q], nw = [12, 6, 4][q], top = curve([[.232, .0195], [.250, .0190], [.265, .0175], [.278, .0135], [.288, .0070], [.2945, -.0005]]), tom = curve([[.232, .0045], [.255, .0035], [.275, .0030], [.288, .0010], [.2945, -.0040]]), low = curve([[.226, -.0088], [.250, -.0095], [.268, -.0098], [.276, -.0092], [.284, -.0045], [.2895, .0002]]), wid = curve([[.226, .0088], [.250, .0072], [.270, .0056], [.284, .0038], [.2945, .0010]]);
    B.sheet(nb, nw, PART.head, K.bill, (i, j) => { const t = i / nb, x = mix(.232, .2945, 1 - (1 - t) ** 1.25), th = j / nw * 2 * PI, T = top(x)[0], b = tom(x)[0], w = wid(x)[0], c = cos(th); return { p: [x, c > 0 ? mix(b, T, .25 + .75 * c) : mix(b, T, .25 + .25 * c), w * sin(th)], W: [1, 1, 1], F: [x, th, 0, 0] }; }, 1, true, true);
    B.sheet(nb, nw, PART.jaw, K.bill, (i, j) => { const t = i / nb, x = mix(.226, .2895, 1 - (1 - t) ** 1.25), th = j / nw * 2 * PI, b = low(x)[0], T = min(tom(x)[0] - .0004, .0032), w = wid(x)[0] * .9, c = cos(th); return { p: [x, c > 0 ? mix(T, T - .0008, c) : mix(T, b, -c), w * sin(th)], W: [1, 1, 1], F: [x, th, 1, 0] }; }, 1, true, true);
    if (hi) B.sheet(8, 4, PART.jaw, K.mouth, (i, j) => { const x = mix(.224, .268, i / 8), v = j / 2 - 1; return { p: [x, .0048 - .001 * v * v + .0006 * sin(i / 8 * PI), .0042 * v * (1 - (i / 8) ** 3)], W: [1, 1, 1], F: [i / 8, v, 0, 0] }; }, 1, false, true);
    // eyes, bulging a little out of their red ring
    for (const s of S) { const n = [14, 8, 3][q], m = [24, 12, 5][q]; B.sheet(n, m, PART.head, K.eye, (i, j) => { const a = i / n * 88 * D, b = j / m * 2 * PI, r = .0064, o = .0012 * smooth(.84, .93, i / n), k = r * sin(a) + o; const c = [.2065, .0195, .0205], ax = [.20, .10, .974], ux = [.98, 0, -.2], uy = [-.02, .995, -.098]; return { p: [0, 1, 2].map(t => c[t] + ax[t] * r * cos(a) * .9 + (ux[t] * cos(b) + uy[t] * sin(b)) * k), W: [1, 1, 1], F: [i / n, b, 0, 0] }; }, s, true, false); }
  }
  // ---- wings
  for (const s of S) {
    if (q < 2) {
      const f = hi ? { fl: [13, 4], cv: [6, 2], sm: [5, 2] } : { fl: [5, 2], cv: [3, 1], sm: [2, 1] };
      // the smooth fore wing: skin, marginal and lesser coverts, above and below
      const nz = hi ? 30 : 12, nc = hi ? 26 : 12; B.sheet(nz, nc, PART.wing, K.shell, (i, j) => { const z = mix(.012, .455, i / nz), up = j <= nc / 2, k = up ? 1 - j / (nc / 2) : j / (nc / 2) - 1, c = k ** 1.5, end = 1 - .75 * smooth(.38, .455, z), l = LE(z)[0] - .004 - .006 * smooth(.4, .455, z), r = up ? REAR(z)[0] : REAR(z)[0] - .012 * (1 - smooth(.3, .45, z)), x = mix(l, r, c), T = mix(.0105, .0035, smooth(.05, .42, z)) * end, y = surf(x, z) + (up ? .0028 : -.0042) * smooth(0, .22, c) + (up ? T * .5 : -T) * sin(PI * c ** .55) ;
        const h = smooth(.28, .36, z), t = z / .30, X = up ? mix(.112 - .040 * abs(t * 1.25 - .62) ** 1.6 * 2, -.035 + .02 * t, c) : mix(.09, -.02, c), th = mix(mix(28, 104, min(1, t)), 112, h); return { p: [x, y, z], q: lay(mix(X, mix(.07, -.06, c), h), th, up ? mix(-.012, mix(.0025, .0068, smooth(48, 72, th)), smooth(0, .24, c)) - h * .006 : -.007), R: [0, 0, 0], W: [wHand(z), wArm(z), 1], F: [x, z, up ? 0 : 1, 1] }; }, s, false, false);
      const P = [[-.075, .375], [-.077, .405], [-.079, .440], [-.080, .479], [-.079, .521], [-.075, .566], [-.068, .612], [-.058, .656], [-.045, .690], [-.031, .706]];
      for (let i = 0; i < 10; i++) { const k = i / 9, r = [mix(.082, .078, k), mix(.292, .400, k)]; feather(B, f.fl, s, K.primary, i + 1, r, P[i], { wide: mix(.0165, .0142, k), lead: mix(.45, .30, k), bow: mix(.001, .012, k), off: -.0015 - k * .001, tilt: .0026, fan: -(1 - k), tip: mix(.10, .26, k), sharp: mix(1, 1.2, k), hand: mix(.62, 1, smooth(0, .5, k)), arm: 1, fold: { x0: -.02, x1: mix(-.150, -.356, k ** .8), t0: mix(62, 100, k), t1: mix(40, 58, k), r: .0046 - k * .004, sink: .5 } }); }
      const ns = hi ? 17 : 9; for (let i = 0; i < ns; i++) { const k = i / (ns - 1), z = mix(.098, .288, k); feather(B, f.fl, s, K.secondary, i, [REAR(z)[0] + .015, z], [TE(z + .012)[0] - .003 + .002 * sin(i * 7.7), z + mix(.004, .062, k ** 1.5)], { wide: hi ? .0142 : .019, lead: .5, off: -.0015, tip: .075, hand: wHand(z), arm: 1, fan: -wHand(z), fold: { x0: -.02, x1: mix(-.150, -.128, k), t0: mix(52, 98, k), t1: mix(50, 95, k), r: .0040 - k * .0014 } }); }
      const nt = hi ? 5 : 3; for (let i = 0; i < nt; i++) { const k = i / (nt - 1), z = mix(.028, .092, k); feather(B, f.fl, s, K.tertial, i, [.03, z], [mix(-.118, -.090, k), z + .004], { wide: hi ? .0175 : .024, off: .0004, tilt: .002, tip: .22, hand: 0, fold: { x0: .0, x1: mix(-.182, -.150, k), t0: mix(9, 50, k), t1: mix(5, 50, k), r: .0066 + (1 - k) * .0012 } }); }
      const ng = hi ? 19 : 9; for (let i = 0; i < ng; i++) { const k = i / (ng - 1), z = mix(.045, .292, k); feather(B, f.cv, s, K.greater, i, [REAR(z)[0] + .018, z], [REAR(z)[0] - mix(.062, .052, k), z + mix(.002, .026, k * k)], { wide: hi ? .0112 : .02, off: .0004, tilt: .0016, tip: .24, hand: wHand(z), fan: -wHand(z), fold: { x0: .02, x1: mix(-.088, -.072, k), t0: mix(38, 102, k), t1: mix(38, 100, k), r: .0056 } });
        if (hi || !(i & 1)) feather(B, f.cv, s, K.under, i, [REAR(z)[0] + .014, z], [REAR(z)[0] - mix(.066, .056, k), z + mix(.002, .026, k * k)], { wide: hi ? .0125 : .03, off: -.0050, tilt: -.0014, tip: .24, hand: wHand(z), fan: -wHand(z), fold: { x0: .02, x1: -.05, t0: mix(45, 98, k), t1: mix(45, 98, k), r: -.006 } }); }
      const nm = hi ? 21 : 0; for (let i = 0; i < nm; i++) { const k = i / (nm - 1), z = mix(.040, .300, k); feather(B, f.sm, s, K.median, i, [REAR(z)[0] + .016, z], [REAR(z)[0] - mix(.027, .022, k), z + .004], { wide: .0102, off: .0021, tilt: .0012, tip: .4, hand: wHand(z), fold: { x0: .035, x1: mix(-.050, -.035, k), t0: mix(32, 106, k), t1: mix(32, 105, k), r: .0068 } }); }
      const nc2 = hi ? 9 : 5; for (let i = 0; i < nc2; i++) { const k = i / (nc2 - 1), r = [mix(.084, .083, k), mix(.298, .400, k)], t = P[min(9, Math.round(k * 9))], g = mix(.44, .30, k); for (const u of hi ? [0, 1] : [0]) feather(B, f.cv, s, u ? K.under : K.primcov, i, r, [mix(r[0], t[0], g + u * .05), mix(r[1], t[1], g + u * .05)], { wide: hi ? .0105 : .015, lead: .42, off: u ? -.0052 : .0006 - k * .0008, tilt: u ? -.0014 : .0018, fan: -(1 - k), tip: .3, hand: mix(.62, 1, smooth(0, .5, k)), arm: 1, fold: { x0: .01, x1: -.085, t0: 104, t1: 101, r: u ? -.006 : .0005 } }); }
      if (hi) for (let i = 0; i < 3; i++) feather(B, f.cv, s, K.alula, i, [.108 - i * .005, .312], [.070 - i * .006, .392 - i * .016], { wide: .0062, lead: .4, off: .0040 + (2 - i) * -.0008, tilt: .001, tip: .3, hand: .8, arm: 1, fold: { x0: .06, x1: -.005, t0: 108, t1: 106, r: .004 } });
      if (hi) for (let r = 0; r < 7; r++) for (let i = 0; i < 7; i++) { const x = .078 - r * .024, k = (i + (r & 1) * .5) / 7, t = 5 + k * 58, o = lay(x, t, .001), e = lay(x - .058, t + 2, .001), g = (X, Z, u, v) => { const n = lay(mix(o[0], e[0], u), t, .0012 + .0022 * u); return n[1] - .0042 * smooth(.45, 1, k) ; }; feather(B, f.cv, s, K.scap, (r * 7 + i) % 31, [o[0], o[2]], [e[0], e[2]], { wide: .0150, y: g, tilt: .0006 - k * .003, tip: .42, hand: 0, arm: .05 + .20 * k, fold: { x0: x, x1: x - .058, t0: t, t1: t + 2, r: r ? .0088 : .0005, sink: r ? -.12 : -14 } }); }
    } else {
      // one painted sheet
      const nz = q === 2 ? 11 : 5, nc = q === 2 ? 4 : 2; B.sheet(nz, nc, PART.wing, K.paint, (i, j) => { const t = i / nz, z = mix(.02, .708, t), c = j / nc, l = LE(z)[0], r = z > .62 ? mix(TE(z)[0], l - .02, smooth(.62, .71, z)) : TE(z)[0], x = mix(l, r, c), h = smooth(.28, .34, z), a = z / .3, k = (z - .3) / .41; return { p: [x, surf(x, z), z], q: lay(mix(.095 - c * .235, mix(.06, -.35, k ** .7) - c * .03, h), mix(mix(24, 100, a), mix(100, 62, k) + (c - .5) * -24, h), .006), R: [0, 0, 0], W: [wHand(z), wArm(z), 1], F: [x, z, 0, 1] }; }, s, false, true);
    }
  }
  // ---- tail
  if (q < 2) { const n = hi ? 12 : 6; for (let i = 0; i < n; i++) { const k = i / (n - 1) * 2 - 1, g = k * 5.5 * D, r = [-.150, k * .009], l = .164 - .010 * k * k; feather(B, hi ? [8, 4] : [3, 2], 1, K.tail, i, r, [r[0] - cos(g) * l, r[1] + sin(g) * l], { wide: hi ? .0135 : .022, y: () => .004, off: -.0045 * abs(k), tilt: .0014 * (k < 0 ? -1 : 1) * -1, fan: k * .62, tip: .10, part: PART.tail, len: l }); } }
  else B.sheet(1, 2, PART.tail, K.tail, (i, j) => { const v = j - 1; return { p: [mix(-.18, -.314, i), .004, v * mix(.02, .028, i)], R: [-.15, 0, v * .6], F: [i, v, 0, .15] }; });
  // ---- legs: local coordinates, x forward, y along the bone (0 to 1), z out
  if (q < 3) for (const s of S) { const n = [10, 6, 3][q], tube = (part, kind, rows, m) => B.sheet(m, n, part, kind, (i, j) => { const t = i / m, [r, e] = rows(t), a = j / n * 2 * PI; return { p: [cos(a) * r * (e || 1), t, sin(a) * r], W: [0, 0, 1], F: [t, a, 0, 1] }; }, s, true);
    tube(PART.tibia, K.thigh, t => [mix(.0300, .0042, t ** .5), 1.3], hi ? 10 : 4); tube(PART.tarsus, K.leg, t => [.0033 + .0022 * smooth(.16, 0, t) + .0012 * smooth(.88, 1, t), 1.25], hi ? 10 : 3);
    const toes = [[-26, .050], [2, .058], [28, .053]], T = toes.map(([a, l]) => [cos(a * D) * l, sin(a * D) * l]); if (q < 2) toes.forEach(([a, l], k) => { const m = hi ? 8 : 3, c = cos(a * D), z = sin(a * D); B.sheet(m, hi ? 6 : 4, PART.foot, K.foot, (i, j) => { const t = i / m, b = j / (hi ? 6 : 4) * 2 * PI, r = mix(.0032, .0019, t) * (1 + .22 * sin(t * PI * 6) ** 2), d = t * l; return { p: [c * d - z * cos(b) * r, .0022 + sin(b) * r * .8 + .002 * sin(t * PI), z * d + c * cos(b) * r], W: [k - 1, 0, 1], F: [t, b, 1, 1] }; }, s, true, false);
      if (hi) B.sheet(3, 5, PART.foot, K.claw, (i, j) => { const t = i / 3, b = j / 5 * 2 * PI, r = .0017 * (1 - t), d = l + t * .008; return { p: [c * d - z * cos(b) * r, .0024 - t * t * .002 + sin(b) * r, z * d + c * cos(b) * r], W: [k - 1, 0, 1], F: [t, b, 0, 1] }; }, s, true, false); });
    for (let k = 0; k < 2; k++) { const m = [6, 2, 1][q]; B.sheet(m, m, PART.foot, K.foot, (i, j) => { const t = i / m, v = j / m, e = 1 - .16 * sin(v * PI), A = T[k], C = T[k + 1]; return { p: [mix(A[0], C[0], v) * t * e, .0016 + .0008 * sin(v * PI), mix(A[1], C[1], v) * t * e], W: [k - 1 + v, 0, 1], F: [t, v, 0, 1] }; }, s, false, true); } }
  return B.geometry();
}

// ---------------------------------------------------------------- the rig
const f3 = v => `vec3(${v.map(n => n.toFixed(4)).join(',')})`;
export const RIG = { neck: [.070, -.004, 0], head: [.152, .008, 0], jaw: [.222, .002, 0], tail: [-.150, .004, 0], hip: [-.050, -.034, .026], shoulder: [.06, .032, .030], wrist: [.095, .035, .300], L1: .080, L2: .066, beak: [.293, -.002, 0], vent: [-.165, -.034, 0] };
const VS = /* glsl */`
in vec3 aP1, aN1; in vec4 aR, aW, aF; in vec4 iP, iQ, i0, i1, i2, i3, i4;
out vec3 vW, vN, vL, vT; out vec4 vF; flat out int vKind; flat out vec2 vI; out float vAO;
// i0 arm angle, hand angle, twist, fold | i1 tuck, tail spread, tail pitch, legs down | i2 neck pitch, head pitch, head yaw, bill | i3 stride phase, stride, height over ground, body pitch on the ground | i4 left-right difference, neck stretch, tip bend, seed
void rx(inout vec3 v, float a){ float c = cos(a), s = sin(a); v.yz = vec2(c*v.y - s*v.z, s*v.y + c*v.z); }
void ry(inout vec3 v, float a){ float c = cos(a), s = sin(a); v.xz = vec2(c*v.x + s*v.z, -s*v.x + c*v.z); }
void rz(inout vec3 v, float a){ float c = cos(a), s = sin(a); v.xy = vec2(c*v.x - s*v.y, s*v.x + c*v.y); }
vec3 turn(vec4 q, vec3 v){ return v + 2.*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
void main(){
  vec3 p = position, n = normal; int part = int(aW.x + .5); float s = aR.w, ao = aW.w;
  if (part <= 2){                                                                  // body, neck, head, bill
    if (part == 2){ p -= ${f3(RIG.jaw)}; rz(p, -i2.w); rz(n, -i2.w); p += ${f3(RIG.jaw)}; }
    if (part == 0){ float a = -i2.w*smoothstep(.206, .238, p.x)*smoothstep(.005, -.003, p.y); p -= ${f3(RIG.jaw)}; rz(p, a); rz(n, a); p += ${f3(RIG.jaw)}; }
    if (part == 1) { float a = i2.w*.22; p -= ${f3(RIG.jaw)}; rz(p, a); rz(n, a); p += ${f3(RIG.jaw)}; }
    p.x += i4.y*aW.y; vec3 h = ${f3(RIG.head)}; h.x += i4.y; p -= h; ry(p, i2.z*aW.z); ry(n, i2.z*aW.z); rz(p, i2.y*aW.z); rz(n, i2.y*aW.z); p += h;
    p -= ${f3(RIG.neck)}; rz(p, i2.x*aW.y); rz(n, i2.x*aW.y); p += ${f3(RIG.neck)};
  } else if (part == 4){                                                           // wing, worked out on the right side
    p.z *= s; n.z *= s; float d = i4.x*s, f = clamp(i0.w + abs(d)*.25*step(0., d), 0., 1.), sw = f*(1. + .38*f), a1 = i0.x + d*.10, a2 = i0.y, tw = i0.z + d*.22;
    vec3 r = vec3(aR.x, 0., aR.y); float fa = -aR.z*sw; p -= r; ry(p, fa); ry(n, fa); p += r;       // the fan of the primaries closes as the hand folds
    float free = max(0., p.z - .36); p.y += i4.z*free*free*2.6;
    vec3 w = ${f3(RIG.wrist)}; float hw = aW.y; p -= w; float t2 = tw*hw*.8; rz(p, t2); rz(n, t2); ry(p, -sw*hw); ry(n, -sw*hw); rx(p, -a2*hw); rx(n, -a2*hw); p += w;
    float k = 1. - .28*f - .24*f*f; vec3 q = ${f3(RIG.shoulder)}; float zz = min(p.z, w.z) - q.z; p.z = q.z + max(zz, -q.z)*k + max(0., p.z - w.z); p.x += f*.045*smoothstep(0., .27, zz) - f*.02;
    p -= q; rz(p, tw*.5*aW.z); rz(n, tw*.5*aW.z); rx(p, -a1*aW.z); rx(n, -a1*aW.z); p += q;
    vec3 o = aP1, m = aN1; o.z *= s; m.z *= s; float tk = i1.x; tk = tk*tk*(3. - 2.*tk); p = mix(p, o, tk); p.y += sin(tk*3.14159)*.03*smoothstep(.05, .3, position.z*s); n = normalize(mix(n, m, tk)); p.z *= s; n.z *= s;
  } else if (part == 5){
    vec3 r = vec3(aR.x, 0., aR.y); p -= r; ry(p, aR.z*i1.y); p += r; p.y -= abs(aR.z)*i1.y*.03*clamp(aF.x, 0., 1.); vec3 t = ${f3(RIG.tail)}; p -= t; rx(p, i4.x*.35); rz(p, -i1.z); rx(n, i4.x*.35); rz(n, -i1.z); p += t;
  } else {                                                                         // legs: two bones and a foot
    vec3 H = ${f3(RIG.hip)}, T = vec3(-.190, -.0385, .020), G; float ph = fract(i3.x + (s > 0. ? 0. : .5)), du = .62, st = i3.y, x, l = 0., toe = 0.;
    if (ph < du) x = .5 - ph/du; else { float u = (ph - du)/(1. - du); x = -.5 + (u*u*(3. - 2.*u)); l = sin(u*3.14159); toe = l*.9*st + .5*st*(1. - u)*step(u, .4); }
    G = vec3(.004 + x*.15*st, -i3.z + .006 + l*.032*st, .027); rz(G, -i3.w); float g = i1.w; T = mix(T, G, g);
    vec3 d = T - H; float L = length(d); const float A = ${RIG.L1.toFixed(4)}, C = ${RIG.L2.toFixed(4)}; L = clamp(L, .03, A + C - .0005); d = normalize(d); T = H + d*L; float ca = (A*A + L*L - C*C)/(2.*A*L), sa = sqrt(max(0., 1. - ca*ca)); vec3 b = normalize(vec3(-1., .0, 0.) + d*d.x + vec3(0., .0001, 0.)); vec3 K = H + (d*ca + b*sa)*A;
    p.z *= s; n.z *= s; vec3 o = part == 6 ? H : K, e = part == 6 ? K : T, Y = normalize(e - o), Z = normalize(cross(vec3(1., 0., 0.), -Y) + vec3(0., 0., .001)), X; if (part < 8 ){ X = normalize(cross(-Y, Z)); Z = cross(X, -Y); p = o + Y*p.y*length(e - o) + (X*p.x + Z*p.z)*(part == 6 ? mix(.4, 1., g) : 1.); n = normalize(X*n.x + Z*n.z); }
    else { float cl = mix(.30, 1., g) - toe*.25; p.z *= cl; vec3 fg = vec3(cos(-i3.w), sin(-i3.w), 0.), ug = vec3(-fg.y, fg.x, 0.), ft = normalize(vec3(-1., .02, 0.)), ut = vec3(-ft.y, ft.x, 0.); ut *= -1.; ft = normalize(mix(ft, fg, g)); ut = normalize(mix(ut, ug, g)); if (toe > 0.){ float c = cos(toe), q = sin(toe); vec3 f0 = ft; ft = ft*c - ut*q; ut = ut*c + f0*q; } p = T + ft*p.x + ut*(p.y - .004) + vec3(0., 0., p.z); n = normalize(ft*n.x + ut*n.y + vec3(0., 0., n.z)); }
    p.z *= s; n.z *= s;
  }
  vL = position; vF = vec4(aF.xy, aF.w, i1.x); vKind = int(aF.z/32.); vI = vec2(mod(aF.z, 32.), i4.w); vAO = ao;
  vec4 w = vec4(iP.xyz + turn(iQ, p)*iP.w, 1.); vW = w.xyz; vN = turn(iQ, n); vT = turn(iQ, vec3(1., 0., 0.)); gl_Position = projectionMatrix*viewMatrix*w;
}`;
const FS = /* glsl */`
in vec3 vW, vN, vL, vT; in vec4 vF; flat in int vKind; flat in vec2 vI; in float vAO; out vec4 o;
const vec3 GREY = vec3(.205, .225, .262), WHITE = vec3(.70, .70, .695), BLACK = vec3(.014, .0135, .015);
float aa(float e, float x){ float w = fwidth(x)*.75 + 1e-5; return smoothstep(e - w, e + w, x); }
float bandlimit(float x, float f){ return 1. - smoothstep(.25, .6, fwidth(x)*f); }
// overlapping body feathers: x the shade of the edge, yz the slope
vec3 scales(vec2 p, float size){ p /= size; float fw = max(fwidth(p.x), fwidth(p.y)), k = 1. - smoothstep(.12, .5, fw); if (k <= 0.) return vec3(0.); vec3 r = vec3(0.); float best = -9.;
  for (int j = 0; j < 3; j++) for (int i = -1; i < 2; i++){ float row = floor(p.x) + float(j) ; vec2 c = vec2(row, floor(p.y - mod(row, 2.)*.5 + .5) + float(i) + mod(row, 2.)*.5); c += (vec2(hash2(c + 3.1), hash2(c + 7.7)) - .5)*.35; vec2 d = p - c; float e = length(vec2(min(d.x, 0.)*.62 + max(d.x, 0.)*.5, d.y*1.15)); if (d.x < .15 && e < .95 && row > best){ best = row; float t = e/.95; r = vec3(smoothstep(.72, 1., t), d.x*.5, d.y)*vec3(1., 1., 1.); r.yz *= .8; } }
  return r*k; }
void main(){
  vec3 v = normalize(uEye - vW), up = normalize(vN), n = up; bool blade = vKind >= 1 && vKind <= 7 || vKind == 9 || vKind == 10 || vKind == 17 || vKind == 18; float top = 1.; if (blade || vKind == 8){ top = step(0., dot(up, v)); if (blade) n = top > .5 ? up : -up; }
  float id = vI.x, u = vF.x, w = vF.y, len = vF.z, tuck = vF.w, rnd = hash1(id*3.7 + float(vKind)*11. + vI.y*17.), ao = vAO, tr = 0., gloss = 0., fuzz = .5; vec3 c = WHITE; int kd = vKind;
  float dist = length(uEye - vW);
  if (kd == 0){                                                                    // body, neck, head
    float x = u, th = abs(w), ax = x*1.0, ar = w*len; vec2 nz = texture(uNoise, vec2(x*5., ar*16.)).rg; vec3 sc = scales(vec2(-x, ar), mix(.013, .0075, smoothstep(.10, .19, x)));
    float edge = (nz.x - .5)*.05, m = aa(0., .083 + edge*.6 - x)*aa(0., x + .112 + edge*.5)*aa(0., .84 + edge*6. - .3*smoothstep(-.02, -.11, x) - th); c = mix(WHITE, GREY*(.94 + .2*nz.y), m);
    float soft = mix(.10, .55, m); c *= 1. - .10*sc.x*soft - .05*(1. - nz.x) - .07*(texture(uNoise, vec2(x*7., ar*42.)).g - .5)*(1. + m); 
    vec3 T = normalize(vT - n*dot(vT, n)), Bt = cross(n, T); vec2 q = vec2(x*7., ar*42.), h = vec2(texture(uNoise, q + vec2(.012, 0.)).g - texture(uNoise, q - vec2(.012, 0.)).g, texture(uNoise, q + vec2(0., .02)).g - texture(uNoise, q - vec2(0., .02)).g);
    float calm = (1. - .7*smoothstep(.11, .20, x))*(1. - smoothstep(2.5, 9., dist)); n = normalize(n + (T*(h.x*.3 - sc.x*soft*.35) + Bt*h.y*.45)*calm);
    if (x > .19){ vec2 g = vec2(x, vL.y); float gp = smoothstep(.0011, .0004, abs(g.y - .0036 + max(0., .236 - x)*.22))*smoothstep(.219, .224, x); c = mix(c, vec3(.42, .06, .03), gp*.8); float ring = length((vL.xy - vec2(.2075, .0200))*vec2(1., 1.)); c *= 1. - .30*smoothstep(.0125, .0070, ring); }
    c = mix(c, vec3(.45, .10, .05), smoothstep(.2428, .2436, x));
    ao *= mix(1., .80, smoothstep(.6, 1.5, th)*(1. - smoothstep(1.5, 2.2, th))*smoothstep(-.12, -.04, x)*(1. - smoothstep(.06, .10, x))*(1. - tuck));
  } else if (kd == 8){                                                             // the fore wing
    float x = u, z = w, low = id; vec3 sc = scales(vec2(-x, z), .0125); vec2 nz = texture(uNoise, vec2(x*6., z*9.)).rg;
    if (low > .5){ c = WHITE*(.96 - .02*sc.x); c = mix(c, GREY*1.5, .12*nz.x); } else { c = GREY*(.93 + .16*nz.y - .10*sc.x + .10*(1. - sc.x)*(texture(uNoise, vec2(floor(x*80.), floor(z*80.))*.37).a - .5)); c = mix(c, WHITE, smoothstep(.0085, .0035, LEAD(z) - x)*(1. - tuck)); }
    vec3 T = normalize(vT - n*dot(vT, n)); n = normalize(n - T*sc.x*mix(.30, .05, low)*(1. - smoothstep(3., 9., dist))); tr = .10;
  } else if (kd == 18){                                                            // far wings, painted whole
    float x = u, z = w, bk = smoothstep(.0, .02, z - (.455 + (LEAD(z) - x)*1.15)); float te = smoothstep(.022, .012, x + .078 + .012*smoothstep(.1, .0, z) - .05*smoothstep(.56, .7, z)); vec3 g = top > .5 ? GREY : mix(WHITE*.95, GREY*1.55, smoothstep(.05, -.02, x)); c = mix(g, BLACK*(top > .5 ? 1. : 2.5), bk); c = mix(c, WHITE, te*(1. - bk)); c = mix(c, WHITE, smoothstep(.012, .006, distance(vec2(x, z), vec2(-.012, .672))*.8)); tr = .25*(1. - bk);
  } else if (kd == 10){ c = WHITE; tr = .45; ao *= .82 + .18*smoothstep(-1., -.2, w);
  } else if (kd == 7){ c = WHITE*(.97); tr = .25; ao *= mix(.80, 1., smoothstep(.0, .5, u));
  } else if (kd <= 6 || kd == 9 || kd == 17){                                      // grey feathers with white tips, black ones with mirrors
    vec3 g = GREY*(.92 + .16*rnd); if (kd == 1){ g = mix(g, GREY*1.25, smoothstep(.1, -.9, w)*.6); }
    if (top < .5) g = mix(GREY*1.75, WHITE*.8, .25 + .2*rnd);
    c = g;
    if (kd == 1){ float P = id, st = P > 9.5 ? .20 : P > 8.5 ? .30 : P > 7.5 ? .42 : P > 6.5 ? .555 : P > 5.5 ? .685 : P > 4.5 ? .815 : P > 3.5 ? .915 : 2.; float jag = w*.05*(P > 4.5 ? 1. : 0.) + .10*smoothstep(0., -1., w)*step(5.5, P) + (texture(uNoise, vec2(w*.3 + P*.17, u*.4)).g - .5)*.05; float bk = aa(st, u - jag), wt = P > 4.5 ? .962 + .012*(P - 5.)*.4 : .90; if (P > 3.5 && P < 4.5) wt = .955;
      c = mix(c, top > .5 ? BLACK*(1. + 1.2*rnd) : BLACK*3.2, bk); wt = P < 4.5 ? mix(wt, 1.1, tuck) : mix(wt, min(wt + .014, .988), tuck); float e = u + mix(.025, -.03, tuck)*w*w; if (P < 9.5) c = mix(c, WHITE, aa(wt, e)*(P < 8.5 ? 1. : .8));
      if (P > 9.5) c = mix(c, WHITE, aa(.845, u + .025*w - .03*w*w)*(1. - aa(.940, u + .035*w*w))*aa(-.93, w)); else if (P > 8.5) c = mix(c, WHITE, 1. - aa(1., length(vec2((u - .898)/.026, (w + .36)/.46)))); tr = .30*(1. - bk*.93); gloss = .05*bk; fuzz = .3; }
    else if (kd == 2){ c = mix(c, WHITE, aa(.835, u + .05*w*w + (rnd - .5)*.02)); tr = .32; }
    else if (kd == 3){ c = mix(c, WHITE, aa(id < 1.5 ? .94 : .89, u + .06*w*w)); tr = .15; }
    else if (kd == 5){ c = mix(c, BLACK*1.5, top*.85*smoothstep(4.5, 7.5, id)); }
    else if (kd == 17){ c = mix(c, BLACK*4., .35*step(.5, id)); c = mix(c, WHITE, aa(.55, w)*step(id, .5)); }
    else if (kd == 9){ c = GREY*(.93 + .13*rnd); c = mix(c, GREY*1.25, aa(.90, u + .12*w*w)*.35); if (top < .5) c = WHITE*.9; }
    else c = mix(c, c*1.22, aa(.90, u + .08*w*w)*.6);
  }
  if (blade && kd != 18){                                                          // vane: barbs, shaft, the shade under the next feather
    float sh = .06, m = u*len, near = 1. - smoothstep(3.5, 11., dist), lum = dot(c, vec3(.33)); float ph = (m*.9 + abs(w - sh)*.008*(1. + .3*rnd)); float b1 = ph*430., b2 = ph*1500.; float nzb = texture(uNoise, vec2(ph*23. + rnd, w*.35 + rnd*7.)).g - .5;
    float barb = (sin(b1*6.283 + nzb*9.)*.35*bandlimit(b1, 1.) + sin(b2*6.283)*.25*bandlimit(b2, 1.) + nzb*1.5); c *= 1. + barb*.17*near; float fw = fwidth(w); float shaft = 1. - smoothstep(.022 + .0, .05 + fw*.8, abs(w - sh)); shaft *= (1. - smoothstep(.0, .5, fw))*(1. - smoothstep(.85, .97, u)); c = mix(c, lum < .06 ? c*2.6 + .01 : top > .5 ? c*.72 : c*1.15, shaft*.75);
    float cover = top > .5 ? smoothstep(-1.05, -.25, w) : smoothstep(1.05, .2, w); if (kd != 10) ao *= mix(.62, 1., cover); c *= mix(.80, 1., cover); ao *= mix(.75, 1., smoothstep(.0, .45, u));
    vec3 T = normalize(cross(n, vec3(0., 1., .13))); n = normalize(n + (nzb*.16*near)*T);
  }
  if (kd == 11){ float x = u; vec2 q = vec2(x, vL.y); c = mix(vec3(.74, .43, .025), vec3(.80, .56, .10), smoothstep(.255, .29, x)*.5); float red = smoothstep(.0090, .0045, length((q - vec2(.2765, -.0055))*vec2(.85, 1.))); c = mix(c, vec3(.60, .035, .012), red*.95); c = mix(c, vec3(.70, .60, .36), smoothstep(.286, .294, x)*.7); c *= 1. - .75*smoothstep(.0013, .0006, abs(q.y - .0100 - (x - .259)*-.12))*smoothstep(.0052, .0042, abs(x - .2585)); c = mix(c, vec3(.50, .10, .05), id < .5 ? smoothstep(2.3, 2.7, 3.1416 - abs(w - 3.1416)) : smoothstep(.95, .6, 3.1416 - abs(w - 3.1416))); c *= .90 + .16*texture(uNoise, vec2(x*26., vL.y*70.)).g; c = mix(c, vec3(.55, .16, .03), smoothstep(.236, .229, x)*.8); if (id > .5) ao *= .85; gloss = .32; fuzz = 0.; }
  else if (kd == 16){ c = vec3(.55, .13, .06)*(1. - .4*smoothstep(.2, .0, abs(w))); gloss = .25; ao *= .6; fuzz = 0.; }
  else if (kd == 12){ float r = sin(u*1.536); c = mix(vec3(.004), mix(vec3(.72, .56, .24), vec3(.60, .47, .22), smoothstep(.4, .75, r))*(.85 + .3*texture(uNoise, vec2(w*1.2, r*.3)).g), aa(.42, r)); c = mix(c, vec3(.03, .015, .01), aa(.86, r)); c = mix(c, vec3(.60, .085, .03), aa(.915, r)); gloss = r < .9 ? 1.4 : .12; fuzz = 0.; }
  else if (kd == 13 || kd == 14){ float sc = texture(uNoise, vec2(u*3., w*.35)).g, rg = smoothstep(.35, .5, abs(fract(u*(kd == 13 ? 20. : 14.)) - .5))*(1. - smoothstep(1.5, 5., dist)); c = vec3(.66, .37, .035)*(.80 + .36*sc)*(1. - .22*rg); if (kd == 14 && id < .5){ c *= .86; tr = .3; } gloss = .16; fuzz = 0.; if (kd == 13) c = mix(c, vec3(.60, .26, .05), smoothstep(.12, .0, u)*.5); }
  else if (kd == 15){ c = vec3(.02, .017, .015); gloss = .3; fuzz = 0.; }
  else if (kd == 19){ c = WHITE*(.92 + .14*(texture(uNoise, vec2(u*.8, w*1.3)).g - .5)); c = mix(c, vec3(.60, .34, .05), aa(.80, u)); ao *= mix(.75, 1., u); }
  // light: soft wrap for plumage, light through the vanes, a pale sheen at grazing angles
  float nl = dot(n, uSun), wr = fuzz > 0. ? .16 : 0., df = max(0., (nl + wr)/(1. + wr)); df *= mix(1., df, wr); float sh = shadow(vW, n), nv = clamp(dot(n, v), 0., 1.);
  vec3 amb = mix(mix(uBounce, vec3(dot(uBounce, vec3(.333))), .55)*2., uAmb, n.y*.5 + .5) + uHor*.13*(1. - abs(n.y)), col = c*(uSunCol*df*sh + amb*ao);
  if (tr > 0.) { float thru = max(-nl, 0.)*.75 + .12*(1. - abs(nl)); col += pow(c, vec3(.75))*uSunCol*vec3(1., .95, .85)*thru*tr*shadow(vW + uSun*.10, uSun); }
  if (fuzz > 0.) { float rim = pow(1. - nv, 3.5); col += c*rim*fuzz*(uSunCol*sh*.22*smoothstep(-.3, .5, nl) + amb*.7*ao); }
  if (gloss > 0.) { vec3 h = normalize(v + uSun); float f = .04 + .96*pow(1. - nv, 5.); col += uSunCol*sh*max(nl, 0.)*gloss*(kd == 12 ? 9.*pow(max(dot(n, h), 0.), 700.) : .7*pow(max(dot(n, h), 0.), 48.)) + sky(reflect(-v, n))*gloss*f*1.4*ao; }
  o = vec4(haze(col, vW), 1.);
}`;
// the leading edge as a polynomial-free piecewise curve for the shader
const LEAD = `float LEAD(float z){ const float A[8] = float[8](${[0, .06, .12, .18, .24, .30, .36, .42].map(z => LE(max(.02, z))[0].toFixed(4)).join(',')}); float t = clamp(z/.06, 0., 6.99); int i = int(t); return z > .42 ? .0885 - (z - .42)*.42 : mix(A[i], A[i + 1], fract(t)); }\n`;
export const gullMaterial = () => makeMaterial({ moving: 'true', vs: VS, fs: LEAD + FS, side: THREE.DoubleSide });

/** Many gulls of one level of detail. Each is a pose: see `pose()`. */
export class Gulls {
  constructor(scene, shadows, mat, q, cap) {
    const src = gullGeometry(q), g = this.g = new THREE.InstancedBufferGeometry(); g.setIndex(src.index); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    this.b = ['iP', 'iQ', 'i0', 'i1', 'i2', 'i3', 'i4'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); this.cap = cap; this.n = 0; g.instanceCount = 0; this.tris = src.index.count / 3;
    const m = this.m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; scene.add(m); shadows.add(m);
  }
  add(p) { if (this.n >= this.cap) return false; const i = this.n++ * 4, b = this.b; b[0].array.set([p.pos.x, p.pos.y, p.pos.z, p.scale], i); b[1].array.set([p.q.x, p.q.y, p.q.z, p.q.w], i); b[2].array.set([p.arm, p.hand, p.twist, p.fold], i); b[3].array.set([p.tuck, p.spread, p.tail, p.legs], i); b[4].array.set([p.neck, p.head, p.yaw, p.bill], i); b[5].array.set([p.step, p.stride, p.high, p.lean], i); b[6].array.set([p.asym, p.stretch, p.bend, p.seed], i); return true; }
  done() { this.g.instanceCount = this.n; this.m.visible = this.n > 0; for (const a of this.b) a.needsUpdate = true; this.n = 0; }
}
export const pose = (scale = 1, seed = 0) => ({ pos: new THREE.Vector3(), q: new THREE.Quaternion(), scale, seed, arm: 0, hand: 0, twist: 0, fold: 0, tuck: 0, spread: 0, tail: 0, legs: 0, neck: 0, head: 0, yaw: 0, bill: 0, step: 0, stride: 0, high: .12, lean: 0, asym: 0, stretch: 0, bend: 0 });
/** World position of a point of the head (bill tip by default), the same sum as in the shader. */
export function headPoint(p, out, at = RIG.beak) {
  const rot = (v, a) => { const c = cos(a), s = sin(a), x = v.x; v.x = c * x - s * v.y; v.y = s * x + c * v.y; }; out.set(at[0] - RIG.head[0], at[1] - RIG.head[1], at[2]); const c = cos(p.yaw), s = sin(p.yaw), x = out.x; out.x = c * x + s * out.z; out.z = -s * x + c * out.z; rot(out, p.head);
  out.x += RIG.head[0] + p.stretch - RIG.neck[0]; out.y += RIG.head[1] - RIG.neck[1]; rot(out, p.neck); out.x += RIG.neck[0]; out.y += RIG.neck[1]; return out.multiplyScalar(p.scale).applyQuaternion(p.q).add(p.pos);
}
/** Where a wing tip is: the same bends as the vertex shader, for the longest primary. side 1 or -1. */
export function tipPoint(p, side, out) {
  const d = p.asym * side, f = clamp(p.fold + (d > 0 ? d * .25 : 0), 0, 1), sw = f * (1 + .38 * f), a1 = p.arm + d * .10, tw = p.twist + d * .22, W = RIG.wrist, Q = RIG.shoulder; let x = -.031 - W[0], y = .035 + p.bend * .346 * .346 * 2.6 - W[1], z = .706 - W[2], t, c, s;
  c = cos(tw * .8); s = sin(tw * .8); t = c * x - s * y; y = s * x + c * y; x = t; c = cos(-sw); s = sin(-sw); t = c * x + s * z; z = -s * x + c * z; x = t; c = cos(-p.hand); s = sin(-p.hand); t = c * y - s * z; z = s * y + c * z; y = t; x += W[0]; y += W[1]; z += W[2];
  const k = 1 - .28 * f - .24 * f * f, zz = Math.min(z, W[2]) - Q[2]; z = Q[2] + Math.max(zz, -Q[2]) * k + Math.max(0, z - W[2]); x += f * .025; x -= Q[0]; y -= Q[1]; z -= Q[2]; c = cos(tw * .5); s = sin(tw * .5); t = c * x - s * y; y = s * x + c * y; x = t; c = cos(-a1); s = sin(-a1); t = c * y - s * z; z = s * y + c * z; y = t;
  return out.set(x + Q[0], y + Q[1], (z + Q[2]) * side).multiplyScalar(p.scale).applyQuaternion(p.q).add(p.pos);
}
/** Beating wings. ph in radians (0: top of the stroke), amp 0 to 1; g: how much the wings are pulled in while gliding. */
export function beat(p, ph, amp, rest = 0, pull = 0) {
  const c = cos(ph), s = sin(ph), upS = max(0, -s), dn = max(0, s); p.arm = mix(.13 + rest, .10 + .72 * c + .06 * cos(2 * ph), amp); p.hand = mix(-.20 - rest * .6, -.48 * upS ** 1.2 + .10 * dn - .10, amp); p.fold = clamp(mix(pull, .52 * upS ** 1.1 + .03 + pull * .4, amp), 0, 1); p.twist = mix(0, -.24 * dn + .20 * upS, amp); p.bend = mix(.10, .42 * dn - .22 * upS, amp); return p;
}
