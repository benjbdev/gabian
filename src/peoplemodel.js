// The bodies of the crowd: meshes and textures from public/people, a skeleton posed by numbers (so that feet stay put and
// hands reach what they reach for), the gestures, and the material.
import * as THREE from 'three';
import { makeMaterial } from './shading.js';
import { stream } from './stream.js';

const DIR = './people/', { sin, cos, abs, min, max, PI, hypot, exp } = Math;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, smooth = (x, a = 0, b = 1) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const NB = 54, WIDE = NB * 3;                                          // bones; texels per pose

// ---------------------------------------------------------------- numbers that make a pose
let _k = 0; const K = n => { const s = _k; _k += n; return s; };
const HX = K(3), HR = K(3), SP = K(3), NK = K(3), JAW = K(1), LID = K(1), EYE = K(2), BR = K(1);       // hips: offset, turn (yaw, pitch, roll); spine, neck: bend, lean, twist; breath
const ARM = K(18), ARM2 = K(18), AF = 0, AA = 1, AT = 2, AE = 3, AP = 4, AW = 5, AU = 6, IW = 7, IX = 8, IH = 11, PX = 12, FC = 15, FI = 16, FT = 17;   // arm: forward, out, twist, elbow, palm, wrist, shoulder up; reach weight, point, 0 = body 1 = head, elbow side; fingers, index, thumb
const LEG = K(8), LEG2 = K(8), LX = 0, LP = 3, LY = 4, LT = 5, LK = 6, LA = 7;                                                              // leg: ankle offset, pitch, yaw, toes, knee out, 1 = ankle given from the hip, not the floor
export const NP = _k;
export const PK = { HX, HR, SP, NK, JAW, LID, EYE, ARM, ARM2, LEG, LEG2, AF, AA, AT, AE, AP, AW, AU, IW, IX, IH, PX, FC, FI, FT, LX, LP, LY, LT, LK };

// quaternions as slices of one array
const qmul = (o, i, a, j, b, k) => { const ax = a[j], ay = a[j + 1], az = a[j + 2], aw = a[j + 3], bx = b[k], by = b[k + 1], bz = b[k + 2], bw = b[k + 3]; o[i] = aw * bx + ax * bw + ay * bz - az * by; o[i + 1] = aw * by - ax * bz + ay * bw + az * bx; o[i + 2] = aw * bz + ax * by - ay * bx + az * bw; o[i + 3] = aw * bw - ax * bx - ay * by - az * bz; };
const euler = (o, x, y, z) => { const a = sin(x / 2), b = cos(x / 2), c = sin(y / 2), d = cos(y / 2), e = sin(z / 2), f = cos(z / 2); o[0] = d * a * f + c * b * e; o[1] = c * b * f - d * a * e; o[2] = d * b * e - c * a * f; o[3] = d * b * f + c * a * e; };         // turn about y, then x, then z
const axis = (o, x, y, z, a) => { const s = sin(a / 2); o[0] = x * s; o[1] = y * s; o[2] = z * s; o[3] = cos(a / 2); };
const rot = (o, i, q, j, x, y, z) => { const a = q[j], b = q[j + 1], c = q[j + 2], w = q[j + 3], u = 2 * (b * z - c * y), v = 2 * (c * x - a * z), t = 2 * (a * y - b * x); o[i] = x + w * u + b * t - c * v; o[i + 1] = y + w * v + c * u - a * t; o[i + 2] = z + w * t + a * v - b * u; };
const cross = (o, a, b) => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; return o; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = hypot(a[0], a[1], a[2]) || 1; a[0] /= l; a[1] /= l; a[2] /= l; return a; }, sub = (o, a, b) => { o[0] = a[0] - b[0]; o[1] = a[1] - b[1]; o[2] = a[2] - b[2]; return o; };
const v3 = () => new Float64Array(3), q4 = () => new Float64Array([0, 0, 0, 1]);
/** Turn that carries direction a with hinge h onto d with hinge k (all unit, hinges square to the directions). */
const T0 = v3(), T1 = v3();
function frame(o, a, h, d, k) {
  cross(T0, a, h); cross(T1, d, k); const m = (r, c) => d[r] * a[c] + k[r] * h[c] + T1[r] * T0[c], a00 = m(0, 0), a11 = m(1, 1), a22 = m(2, 2), t = a00 + a11 + a22;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; o[3] = s / 4; o[0] = (m(2, 1) - m(1, 2)) / s; o[1] = (m(0, 2) - m(2, 0)) / s; o[2] = (m(1, 0) - m(0, 1)) / s; }
  else if (a00 > a11 && a00 > a22) { const s = Math.sqrt(1 + a00 - a11 - a22) * 2; o[3] = (m(2, 1) - m(1, 2)) / s; o[0] = s / 4; o[1] = (m(0, 1) + m(1, 0)) / s; o[2] = (m(0, 2) + m(2, 0)) / s; }
  else if (a11 > a22) { const s = Math.sqrt(1 + a11 - a00 - a22) * 2; o[3] = (m(0, 2) - m(2, 0)) / s; o[0] = (m(0, 1) + m(1, 0)) / s; o[1] = s / 4; o[2] = (m(1, 2) + m(2, 1)) / s; }
  else { const s = Math.sqrt(1 + a22 - a00 - a11) * 2; o[3] = (m(1, 0) - m(0, 1)) / s; o[0] = (m(0, 2) + m(2, 0)) / s; o[1] = (m(1, 2) + m(2, 1)) / s; o[2] = s / 4; }
}
const square = (h, d) => { const k = dot(h, d); h[0] -= d[0] * k; h[1] -= d[1] * k; h[2] -= d[2] * k; return norm(h); };
/** Two bones from S to H, the middle joint pushed towards pole: gives both directions and the hinge. */
function reach(S, H, l1, l2, pole, d, f, h) {
  const D = v3(); sub(D, H, S); let L = hypot(D[0], D[1], D[2]) || 1e-4; const u = [D[0] / L, D[1] / L, D[2] / L], M = min(L, (l1 + l2) * .9995); L = max(M, abs(l1 - l2) + .01);
  const c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), s = Math.sqrt(1 - c * c), p = [pole[0], pole[1], pole[2]]; square(p, u);
  for (let i = 0; i < 3; i++) d[i] = u[i] * c + p[i] * s; for (let i = 0; i < 3; i++) f[i] = (u[i] * L - d[i] * l1) / l2; norm(f); p[0] = -p[0]; p[1] = -p[1]; p[2] = -p[2]; square(p, d); cross(h, d, p); norm(h);
}

/** Measures a body so that poses fit it. */
export function skeleton(c) {
  const B = Object.fromEntries(c.bones.map((b, i) => [b, i])), J = c.joints.map(j => Float64Array.from(j)), P = c.bones.map(() => -1), par = { spine1: 'root', spine2: 'spine1', spine3: 'spine2', spine4: 'spine3', neck: 'spine4', head: 'neck', jaw: 'head', eye: 'head', lid: 'head', hip: 'root', clav: 'spine4' };
  const s = { ...c, B, J, sides: [] }; s.k = J[B['thigh.L']][1] / .9;                                                                     // size against a grown-up
  const len = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), dir = (a, b) => norm(sub(v3(), b, a));
  for (const [i, S] of ['.L', '.R'].entries()) {
    const j = n => J[B[n + S]], g = { i, S, m: i ? -1 : 1, b: {} }; for (const n of ['hip', 'thigh', 'shin', 'foot', 'toe', 'clav', 'arm', 'armb', 'fore', 'foreb', 'hand', 'f1a', 'f1b', 'f2a', 'f2b', 'f3a', 'f3b', 'f4a', 'f4b', 'f5a', 'f5b', 'eye', 'lid']) g.b[n] = B[n + S];
    g.l1 = len(j('arm'), j('fore')); g.l2 = len(j('fore'), j('hand')); g.a0 = dir(j('arm'), j('fore')); g.f0 = dir(j('fore'), j('hand')); g.h0 = norm(cross(v3(), g.a0, g.f0)); g.hf = square(Float64Array.from(g.h0), g.f0);
    g.t1 = len(j('thigh'), j('shin')); g.t2 = len(j('shin'), j('foot')); g.d0 = dir(j('thigh'), j('shin')); g.s0 = dir(j('shin'), j('foot')); const back = [0, 0, -1]; g.k0 = norm(cross(v3(), g.d0, back)); g.k1 = norm(cross(v3(), g.s0, back));
    // the palm: towards which the fingers close
    const a = sub(v3(), j('f2a'), j('hand')), b = sub(v3(), j('f5a'), j('hand')); g.palm = norm(cross(v3(), a, b)); if (!i) for (let k = 0; k < 3; k++) g.palm[k] *= -1; g.hd = dir(j('hand'), j('f3a')); g.curl = []; for (let f = 1; f <= 5; f++) { const d = dir(j(`f${f}a`), j(`f${f}b`)); g.curl.push(norm(cross(v3(), d, g.palm))); }
    { const d = dir(j('f1a'), j('f1b')), t = norm(sub(v3(), j('f4a'), j('f1b'))); g.curl[0] = norm(cross(v3(), d, t)); }
    // twist that turns the thumb forwards when the arm hangs: angle from the hinge to the palm about the forearm
    const p = square(Float64Array.from(g.palm), g.f0), q = cross(v3(), g.f0, g.hf); g.t0 = -Math.atan2(dot(p, q), dot(p, g.hf)) + (i ? PI : 0); if (g.t0 > PI) g.t0 -= 2 * PI; if (g.t0 < -PI) g.t0 += 2 * PI;
    g.ankle = j('foot')[1]; g.heel = -.055 * s.k; g.ball = j('toe')[2] - j('foot')[2]; g.ballY = min(j('toe')[1], .03); g.grip = [0, 1, 2].map(k => (j('f3a')[k] + j('f1b')[k]) / 2 - j('hand')[k] + g.palm[k] * .025); s.sides.push(g);
  }
  // order and parents
  for (const [i, n] of c.bones.entries()) { const [a, b] = n.split('.'), S = b ? '.' + b : ''; P[i] = i ? B[par[a]] ?? -1 : -1; }
  s.P = P; s.hipY = J[B['thigh.L']][1]; s.legs = s.sides[0].t1 + s.sides[0].t2; s.slack = s.hipY - s.sides[0].ankle - s.legs; s.head = [0, (J[B.head][1] + c.ends.crown[1]) / 2 + .01, J[B['eye.L']][2] - .07 * s.k]; s.stride = .73 * s.legs * 2; return s;
}
const Q = new Float64Array(NB * 4 + 64), X = new Float64Array(NB * 3 + 48), E4 = q4(), E5 = q4(), TMP = v3(), TM2 = v3(), TQ = q4();
export const SIDE_OUT = { hand: [v3(), v3()], hq: [q4(), q4()], head: v3(), headq: q4() };
/** Writes the pose P of skeleton s as bone matrices: three texels a bone, at o[at]. */
export function pose(s, P, o, at) {
  const { B, J } = s, set = (b, par, dq) => { const i = b * 3, j = par * 3; qmul(Q, b * 4, Q, par * 4, dq, 0); const r = J[b], p = J[par]; rot(X, i, Q, par * 4, r[0] - p[0], r[1] - p[1], r[2] - p[2]); X[i] += X[j]; X[i + 1] += X[j + 1]; X[i + 2] += X[j + 2]; };
  const place = (b, par) => { const i = b * 3, j = par * 3, r = J[b], p = J[par]; rot(X, i, Q, par * 4, r[0] - p[0], r[1] - p[1], r[2] - p[2]); X[i] += X[j]; X[i + 1] += X[j + 1]; X[i + 2] += X[j + 2]; }, give = (b, q) => { for (let k = 0; k < 4; k++) Q[b * 4 + k] = q[k]; };
  euler(E4, P[HR + 1], P[HR], P[HR + 2]); give(0, E4); const hx = (J[s.sides[0].b.thigh][0] + J[s.sides[1].b.thigh][0]) / 2, hy = s.hipY, hz = J[s.sides[0].b.thigh][2]; rot(X, 0, Q, 0, J[0][0] - hx, J[0][1] - hy, J[0][2] - hz); X[0] += hx + P[HX]; X[1] += hy + P[HX + 1]; X[2] += hz + P[HX + 2];     // hips turn about the hip joints
  const sb = [.3, .27, .23, .2]; for (let k = 0; k < 4; k++) { const w = sb[k]; euler(E4, P[SP] * w - (k === 3 ? P[BR] * .02 : 0), P[SP + 2] * w, P[SP + 1] * w); set(k + 1, k, E4); } const ch = 4;
  euler(E4, P[NK] * .45, P[NK + 2] * .4, P[NK + 1] * .5); set(B.neck, ch, E4); euler(E4, P[NK] * .55, P[NK + 2] * .6, P[NK + 1] * .5); set(B.head, B.neck, E4); euler(E4, P[JAW] * .32, 0, 0); set(B.jaw, B.head, E4); const hb = B.head;
  for (const g of s.sides) { euler(E4, P[EYE + 1], P[EYE], 0); set(g.b.eye, hb, E4); euler(E4, P[LID] * .55 + P[EYE + 1] * .3, 0, 0); set(g.b.lid, hb, E4); }
  for (let k = 0; k < 3; k++) TMP[k] = 0; rot(TMP, 0, Q, hb * 4, s.head[0] - J[hb][0], s.head[1] - J[hb][1], s.head[2] - J[hb][2]); const HC = SIDE_OUT.head; for (let k = 0; k < 3; k++) HC[k] = X[hb * 3 + k] + TMP[k]; for (let k = 0; k < 4; k++) SIDE_OUT.headq[k] = Q[hb * 4 + k];
  for (const g of s.sides) {
    // arm
    const a = g.i ? ARM2 : ARM, m = g.m, b = g.b, F = P[a + AF], A = P[a + AA], T = P[a + AT], E = P[a + AE], up = P[a + AU] - .07 + .4 * max(0, max(abs(A), F * .8) - 1.1);
    euler(E4, 0, 0, m * up); set(b.clav, ch, E4); place(b.arm, b.clav); const S = [X[b.arm * 3], X[b.arm * 3 + 1], X[b.arm * 3 + 2]];
    // from angles: direction d of the upper arm, d2 the way the forearm folds
    const cF = cos(F), sF = sin(F), cA = cos(A), sA = sin(A), d = [m * sA * cF, -cA * cF, sF], g0 = [-m * sin(T), cos(T) * sF, cos(T) * cF], g1 = [g0[0] * cA - m * g0[1] * sA, g0[1] * cA + m * g0[0] * sA, g0[2]]; square(g1, d); const f = [0, 1, 2].map(k => d[k] * cos(E) + g1[k] * sin(E));
    rot(d, 0, Q, ch * 4, d[0], d[1], d[2]); rot(f, 0, Q, ch * 4, f[0], f[1], f[2]); rot(g1, 0, Q, ch * 4, g1[0], g1[1], g1[2]); const H = [0, 1, 2].map(k => S[k] + d[k] * g.l1 + f[k] * g.l2), pole = [-g1[0], -g1[1], -g1[2]], w = P[a + IW];
    if (w > .001) { const x = P[a + IX], y = P[a + IX + 1], z = P[a + IX + 2], hw = P[a + IH]; rot(TM2, 0, Q, hb * 4, m * x, y, z); const tx = [m * x, y, z]; for (let k = 0; k < 3; k++) { H[k] = mix(H[k], mix(tx[k], HC[k] + TM2[k], hw), w); pole[k] = mix(pole[k], k ? P[a + PX + k] : m * P[a + PX], w); } }
    const h = v3(), tw = g.t0 + m * P[a + AP], c0 = g.curl[2], hq = b.hand * 4, turn = () => { reach(S, H, g.l1, g.l2, pole, d, f, h); frame(E5, g.f0, g.hf, f, square([...h], f)); axis(E4, f[0], f[1], f[2], tw); qmul(E4, 0, E4.slice(), 0, E5, 0); axis(TQ, c0[0], c0[1], c0[2], P[a + AW]); qmul(Q, hq, E4, 0, TQ, 0); };
    turn(); if (w > .001) { const H0 = [...H]; for (let n = 0; n < 2; n++) { rot(TMP, 0, Q, hq, g.grip[0], g.grip[1], g.grip[2]); for (let k = 0; k < 3; k++) H[k] = H0[k] - TMP[k] * w; turn(); } }
    give(b.fore, E5); frame(E4, g.a0, square([...g.h0], g.a0), d, h); give(b.armb, E4);
    // the shoulder takes half of the twist
    { const q = Q, i = ch * 4; rot(TMP, 0, q, i, g.a0[0], g.a0[1], g.a0[2]); const c = cross(TM2, TMP, d), k = 1 + dot(TMP, d); const sw = [c[0], c[1], c[2], k], l = hypot(...sw) || 1; for (let n = 0; n < 4; n++) sw[n] /= l; qmul(sw, 0, sw.slice(), 0, Q, i); let D = sw[0] * E4[0] + sw[1] * E4[1] + sw[2] * E4[2] + sw[3] * E4[3]; D = D < 0 ? -1 : 1; let n2 = 0; for (let n = 0; n < 4; n++) { sw[n] = sw[n] * D * .55 + E4[n] * .45; n2 += sw[n] * sw[n]; } n2 = Math.sqrt(n2); for (let n = 0; n < 4; n++) Q[b.arm * 4 + n] = sw[n] / n2; }
    for (const [n, t] of [['armb', 0], ['fore', 0]]) { const r = J[b[n]], p = J[b.arm], L = n === 'fore' ? g.l1 : hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]); for (let k = 0; k < 3; k++) X[b[n] * 3 + k] = S[k] + d[k] * L; }
    const Lf = hypot(J[b.foreb][0] - J[b.fore][0], J[b.foreb][1] - J[b.fore][1], J[b.foreb][2] - J[b.fore][2]); axis(E4, f[0], f[1], f[2], tw * .5); qmul(Q, b.foreb * 4, E4, 0, Q, b.fore * 4); for (let k = 0; k < 3; k++) { X[b.foreb * 3 + k] = X[b.fore * 3 + k] + f[k] * Lf; X[b.hand * 3 + k] = X[b.fore * 3 + k] + f[k] * g.l2; }
    for (let n = 1; n <= 5; n++) { const c = n === 1 ? P[a + FT] : n === 2 ? P[a + FI] : P[a + FC] * (1 + (n - 3) * .06), ax = g.curl[n - 1]; axis(E4, ax[0], ax[1], ax[2], c * (n === 1 ? .5 : .85)); set(b[`f${n}a`], b.hand, E4); axis(E4, ax[0], ax[1], ax[2], c * (n === 1 ? .8 : 1.35)); set(b[`f${n}b`], b[`f${n}a`], E4); }
    rot(TMP, 0, Q, b.hand * 4, g.grip[0], g.grip[1], g.grip[2]); for (let k = 0; k < 3; k++) SIDE_OUT.hand[g.i][k] = X[b.hand * 3 + k] + TMP[k]; for (let k = 0; k < 4; k++) SIDE_OUT.hq[g.i][k] = Q[b.hand * 4 + k];
    // leg
    const l = g.i ? LEG2 : LEG, r = J[b.foot], yaw = m * P[l + LY]; place(b.thigh, 0); const Hp = [X[b.thigh * 3], X[b.thigh * 3 + 1], X[b.thigh * 3 + 2]], An = [J[b.thigh][0] * .92 + m * P[l + LX], r[1] + P[l + LX + 1], r[2] + P[l + LX + 2]], pl = [m * sin(P[l + LK]) + sin(yaw) * .5, .12, cos(P[l + LK])];
    reach(Hp, An, g.t1, g.t2, pl, d, f, h); frame(E4, g.d0, g.k0, d, h); give(b.thigh, E4); frame(E5, g.s0, g.k1, f, square([...h], f)); give(b.shin, E5); for (let k = 0; k < 3; k++) { X[b.shin * 3 + k] = Hp[k] + d[k] * g.t1; X[b.foot * 3 + k] = X[b.shin * 3 + k] + f[k] * g.t2; }
    { let D = 0, n2 = 0; for (let k = 0; k < 4; k++) D += Q[k] * E4[k]; D = D < 0 ? -1 : 1; for (let k = 0; k < 4; k++) { E5[k] = Q[k] * .55 + E4[k] * D * .45; n2 += E5[k] ** 2; } n2 = Math.sqrt(n2); for (let k = 0; k < 4; k++) Q[b.hip * 4 + k] = E5[k] / n2; place(b.hip, 0); }
    euler(E4, -P[l + LP], yaw, 0); give(b.foot, E4); euler(E4, P[l + LT], 0, 0); set(b.toe, b.foot, E4);
  }
  if (o) for (let b = 0; b < NB; b++) {                                      // turn and shift of each bone from rest
    const x = Q[b * 4], y = Q[b * 4 + 1], z = Q[b * 4 + 2], w = Q[b * 4 + 3], r = J[b], i = at + b * 12, a = 1 - 2 * (y * y + z * z), c = 2 * (x * y - w * z), d = 2 * (x * z + w * y), e = 2 * (x * y + w * z), f = 1 - 2 * (x * x + z * z), g = 2 * (y * z - w * x), h = 2 * (x * z - w * y), j = 2 * (y * z + w * x), k = 1 - 2 * (x * x + y * y);
    o[i] = a; o[i + 1] = c; o[i + 2] = d; o[i + 3] = X[b * 3] - a * r[0] - c * r[1] - d * r[2]; o[i + 4] = e; o[i + 5] = f; o[i + 6] = g; o[i + 7] = X[b * 3 + 1] - e * r[0] - f * r[1] - g * r[2]; o[i + 8] = h; o[i + 9] = j; o[i + 10] = k; o[i + 11] = X[b * 3 + 2] - h * r[0] - j * r[1] - k * r[2];
  }
}

// ---------------------------------------------------------------- gestures: each fills P
const sn = (t, s) => sin(t + s * 6.28) * .5 + sin(t * 1.73 + s * 17.1) * .3 + sin(t * .61 + s * 29.7) * .2;                                       // slow wandering, -1 to 1
export const lerpPose = (P, Q, w) => { for (let i = 0; i < NP; i++) P[i] += (Q[i] - P[i]) * w; return P; };
const arm = (P, a, o) => { for (const k in o) { const v = o[k]; if (Array.isArray(v)) for (let i = 0; i < 3; i++) P[a + PK[k] + i] = v[i]; else P[a + PK[k]] = v; } };
/** Hand at a point: right-hand side is taken from the arm, so x counts outwards. */
const grab = (P, a, w, x, y, z, head, pole = [.6, -.7, -.35]) => { P[a + IW] = w; P[a + IX] = x; P[a + IX + 1] = y; P[a + IX + 2] = z; P[a + IH] = head; for (let k = 0; k < 3; k++) P[a + PX + k] = pole[k]; };
export function stand(s, P, t = 0, sd = 0) {
  P.fill(0); for (const a of [ARM, ARM2]) arm(P, a, { AF: .02, AA: s.out, AT: .5, AE: .28, AP: .25, FC: .42, FI: .3, FT: .15 }); const w = sn(t * .23, sd), k = s.k; P[BR] = sin(t * 1.5 + sd * 9);
  P[HX] = w * .035 * k; P[HR + 2] = w * .05; P[SP + 1] = -w * .06; P[SP] = .04; P[NK] = .06 + .05 * sn(t * .3, sd + .4); P[NK + 2] = .45 * sn(t * .27, sd + .7); P[EYE] = .2 * sn(t * .9, sd + .2); P[ARM + AF] += w * .03; P[ARM2 + AF] -= w * .03;
  for (const [l, m] of [[LEG, 1], [LEG2, -1]]) { P[l + LY] = .16 + .1 * sd; P[l + LX] = .015 - .0 * m; P[l + LK] = .12; } P[LEG + LX + 2] = .04 * sin(sd * 40) * k; P[HX + 1] = -.012 * k - abs(w) * .004; blink(P, t, sd); return P;
}
const blink = (P, t, sd) => { const u = (t * .31 + sd * 7) % 1; P[LID] = max(P[LID], u < .045 ? sin(u / .045 * PI) : 0); };
/** Gaits. S stride of two steps in metres, T its time, ds share of it on the ground, lift, arm swing, sway, lean. */
export const GAIT = [{ S: 1, T: 1.08, ds: .62, lift: .02, arm: .34, sway: .10, lean: .03, el: .3 }, { S: .93, T: 1.12, ds: .63, lift: .015, arm: .26, sway: .15, lean: .02, el: .35 }, { S: .74, T: 1.22, ds: .67, lift: .01, arm: .16, sway: .07, lean: .16, el: .5 }, { S: 1.06, T: .98, ds: .61, lift: .025, arm: .44, sway: .09, lean: .05, el: .4 }, { S: 1.9, T: .72, ds: .38, lift: .17, arm: .85, sway: .16, lean: .24, el: 1.55 }];
const FT0 = { z: 0, y: 0, p: 0, t: 0 }, FT1 = { ...FT0 }, FT2 = { ...FT0 };
function plant(s, S, g, u, o) {                                                // a foot on the ground, u of a stride after it landed
  const q = s.sides[0], ds = g.ds, a = S * ds * .5, run = ds < .5, th = u < .12 ? (run ? .1 : .3) * (1 - smooth(u / .12)) : -(run ? 1.1 : 1.12) * (smooth(u, ds * (run ? .4 : .5), ds * 1.06)), z0 = a - S * u, piv = th > 0 ? q.heel : q.ball, y = q.ankle, z = -piv;
  o.y = y * cos(th) + z * sin(th) - q.ankle; o.z = z0 + piv + z * cos(th) - y * sin(th); o.p = th; o.t = th < 0 ? th * .92 : 0;
}
function foot(s, S, g, u, o) {
  if (u < g.ds) return plant(s, S, g, u, o); plant(s, S, g, g.ds, FT1); plant(s, S, g, 0, FT2); const v = (u - g.ds) / (1 - g.ds), a = v * v, b = a * v, m2 = -S * (1 - g.ds) * .55, m1 = S * (1 - g.ds) * .35;
  o.z = FT1.z * (2 * b - 3 * a + 1) + m1 * (b - 2 * a + v) + FT2.z * (3 * a - 2 * b) + m2 * (b - a); o.y = mix(FT1.y, FT2.y, smooth(v)) + g.lift * s.k * 2.2 * sin(PI * min(1, v * 1.02)) * (g.ds < .5 ? 1.35 - .7 * v : 1); o.p = mix(FT1.p, FT2.p, smooth(v * 1.18)); o.t = FT1.t * (1 - smooth(v * 2.2));
}
const drops = new Map();
function hipDrop(s, S, g) {                                                    // how high the hips may ride without a foot leaving the ground
  const key = s.name + (S * 50 | 0) + g.ds; if (drops.has(key)) return drops.get(key); let low = 9; const A = (g.ds < .5 ? .035 : .02) * s.k * S / s.stride;
  for (let i = 0; i < 40; i++) { const f = i / 40; for (const o of [0, .5]) { const u = (f + o) % 1; if (u > g.ds) continue; plant(s, S, g, u, FT0); const y = s.sides[0].ankle + FT0.y + Math.sqrt(max(.01, (s.legs * .999) ** 2 - (abs(FT0.z) - .012) ** 2)) - s.hipY; low = min(low, y - A * bob(f, g)); } }
  drops.set(key, [low, A]); return drops.get(key);
}
const bob = (f, g) => cos(4 * PI * (f - (g.ds < .5 ? .44 : .31)));
/** Walking or running. f: phase of the left foot, r: stride against the gait's own, so that short steps suit low speeds. */
export function walk(s, P, f, g, r = 1, t = 0, sd = 0) {
  stand(s, P, t, sd); const S = s.stride * g.S * r, [low, A] = hipDrop(s, S, g), c = cos(2 * PI * f), e = sin(2 * PI * (f - .06)), run = g.ds < .5, k = s.k, am = g.arm * (.4 + .6 * r);
  for (const [l, u] of [[LEG, f % 1], [LEG2, (f + .5) % 1]]) { foot(s, S, g, u, FT0); P[l + LX] = -.02 * k; P[l + LX + 1] = FT0.y; P[l + LX + 2] = FT0.z; P[l + LP] = FT0.p; P[l + LT] = FT0.t; P[l + LY] = run ? .03 : .11; P[l + LK] = .06; }
  P[HX] = .024 * k * e * (run ? .4 : 1); P[HX + 1] = low + A * bob(f, g); P[HX + 2] = 0; P[HR] = -g.sway * c; P[HR + 1] = g.lean * .5; P[HR + 2] = .045 * e * (g.sway / .1); P[SP] = g.lean * 1.1 + .02; P[SP + 1] = -.05 * e * (g.sway / .1); P[SP + 2] = g.sway * 1.9 * c;
  P[NK] = (g.lean > .1 ? -.12 : .02) + .02 * bob(f + .1, g) + .04 * sn(t * .3, sd); P[NK + 2] = -g.sway * .8 * c + .3 * sn(t * .25, sd + .3); P[NK + 1] = 0;
  for (const [a, q] of [[ARM, -c], [ARM2, c]]) { P[a + AF] = -.06 + am * q * (run ? .8 : 1) + (run ? -.1 : 0); P[a + AE] = g.el * (run ? 1 : .7) + am * .55 * max(0, q); P[a + AA] = run ? s.out + .14 : s.out + .01; P[a + AT] = run ? .5 : .4; P[a + AW] = .08 * q; P[a + FC] = run ? 1 : .45; }
  return P;
}
export const strideOf = (s, g) => s.stride * g.S;
/** Something edible in the right hand, at the breast, lifted to the mouth now and then. */
const mouthAt = (s, x = .015, y = -.02, z = .055) => [x * s.k, s.mouth[1] - s.head[1] + y * s.k, s.mouth[2] - s.head[2] + z * s.k];
export function carryArm(s, P, t, sd, bite = 1) {
  const u = (t / 7.5 + sd * 13) % 1, w = bite * smooth(u, .05, .16) * (1 - smooth(u, .26, .38)), a = ARM2, m = mouthAt(s), p = [mix(P[SP + 2] * -.1 + .12 * s.k, m[0], w), mix(s.hipY + .27 * s.k, m[1], w), mix(.30 * s.k, m[2], w)];
  arm(P, a, { AF: .35, AA: .12, AT: .5, AE: 1.7, AP: .2, AW: -.1, FC: .95, FI: .85, FT: .75 }); grab(P, a, .85, ...p, w, [.45, -.85, -.3]); P[a + IX + 1] += P[HX + 1] * (1 - w); P[NK] += .14 * w; P[JAW] = .8 * smooth(u, .10, .16) * (1 - smooth(u, .2, .25)) + (u > .28 && u < .8 ? .16 * (1 + sin(t * 9)) : 0); return P;
}
export function phoneArm(s, P, t, sd) { arm(P, ARM2, { AF: .5, AA: .1, AT: .6, AE: 1.9, AP: -.35, AW: -.1, FC: .75, FI: .55, FT: .5 }); grab(P, ARM2, .9, .05 * s.k, s.hipY + .36 * s.k + P[HX + 1], .33 * s.k, 0, [.6, -.8, -.2]); P[NK] = .42 + .04 * sn(t * .4, sd); P[NK + 2] = -.06; P[EYE + 1] = .25; P[SP] += .06; const q = (t * .4 + sd) % 1; P[ARM2 + FT] = .5 + .15 * max(0, sin(t * 7)) * (q < .4 ? 1 : 0); return P; }
export function phone(s, P, t, sd) { return phoneArm(s, stand(s, P, t, sd), t, sd); }
export function idle(s, P, t, sd) { stand(s, P, t, sd); if (sd > .55 && sd < .8) { for (const a of [ARM, ARM2]) { arm(P, a, { AF: -.1, AA: .28, AT: .5, AE: 1.1, FC: 1, AP: .3 }); grab(P, a, 1, .155 * s.k, s.hipY - .0 * s.k + P[HX + 1], .07 * s.k, 0, [.9, -.1, -.5]); } } else if (sd > .8) { const f = 1; for (const [a, h] of [[ARM, .035], [ARM2, 0]]) { grab(P, a, f, -.02 * s.k, s.hipY + (.235 + h) * s.k + P[HX + 1], .175 * s.k, 0, [.9, -.55, .1]); P[a + AP] = .5; P[a + FC] = .5; } } return P; }
/** Talking with the hands; on turns the speaker. */
export function gesture(s, P, t, sd, y0 = s.hipY + .24 * s.k, z0 = .27 * s.k) {
  const on = smooth(sin(t * .55 + sd * 6.28), -.15, .25), q = t * 2.6 + sd * 31; P[JAW] = on * max(0, .22 + .3 * sin(t * 11) * sin(t * 3.1 + sd)); P[NK] += on * .07 * sin(t * 2.9 + sd) + (1 - on) * .08 * max(0, sin(t * 3.4)) * (sin(t * .9) > .3 ? 1 : 0); P[NK + 1] += .09 * sn(t * .8, sd);
  for (const [a, h] of [[ARM, 0], [ARM2, 1.3]]) { const w = on * smooth(sin(t * .37 + h * 2 + sd * 9), -.75, -.2) * .9; if (w > 0) { P[a + AP] = mix(P[a + AP], .25 - .9 * smooth(sin(q * .5 + h)), w); P[a + FC] = mix(P[a + FC], .25 + .2 * sin(q * .7 + h), w); P[a + FI] = mix(P[a + FI], .15, w); P[a + AW] = -.25 * w * sin(q + h); grab(P, a, w, (.19 + .05 * sin(q * .8 + h)) * s.k, y0 + P[HX + 1] * (y0 > 1 ? 0 : 1) + (.05 * sin(q + h) + .02) * s.k, z0 + .05 * sin(q * .6 + h * 2) * s.k, 0, [.7, -.8, -.25]); } } return P;
}
export function talk(s, P, t, sd) { stand(s, P, t, sd); P[NK + 2] *= .25; return gesture(s, P, t, sd); }
/** Seated: hips on a seat of height h, feet on the floor, forearms on the table when there is one. */
export const SEAT = .475, TABLE = .75;
export function sit(s, P, t, sd, h = SEAT) {
  stand(s, P, t, sd); const k = s.k, y = h + s.bum, q = s.sides[0], back = sd < .4, floor = max(0, y - q.ankle - q.t2 * 1.02); P[HX] = 0; P[HX + 1] = y - s.hipY; P[HX + 2] = back ? -.07 : -.05; P[HR + 1] = back ? -.2 : -.03; P[HR + 2] = 0; P[SP] = back ? .13 : .2; P[SP + 1] = .06 * sn(t * .2, sd); P[NK] = back ? .1 : .06;
  for (const [l, m] of [[LEG, 1], [LEG2, -1]]) { const v = sin(sd * 57 + m); P[l + LX] = (s.sex === 'f' ? -.02 : .02 + .02 * v) * k; P[l + LX + 1] = floor; P[l + LX + 2] = q.t1 * .97 + (.03 * v - .02) + (back ? .08 : -.06); P[l + LY] = .12; P[l + LK] = s.sex === 'f' ? 0 : .18; P[l + LP] = floor > .02 ? -.35 : 0; }
  const by = TABLE + .03; for (const [a, m] of [[ARM, 1], [ARM2, -1]]) { arm(P, a, { AF: .45, AA: .2, AT: .55, AE: 1.2, AP: .95, FC: .35, FI: .25, FT: .2 }); if (!back || m > 0) grab(P, a, 1, (m > 0 ? .10 : .17) * k, by, .43 + .03 * m, 0, [.75, -.6, -.3]); else { grab(P, a, 1, .15 * k, h + s.bum * 2 + .03, .27 * k, 0, [.8, -.5, -.4]); P[a + AP] = 1.3; } } return P;
}
export function eat(s, P, t, sd) {
  sit(s, P, t, .4 + sd * .6); const T = 6.2, u = (t / T + sd * 7) % 1, w = smooth(u, .08, .2) * (1 - smooth(u, .3, .43)), m = mouthAt(s), a = ARM2; P[HR + 1] = .02; P[SP] = .26 + .08 * w; P[NK] = .3 - .1 * w; P[NK + 2] *= .4; P[EYE + 1] = .15;
  grab(P, a, 1, mix(.13 * s.k, m[0], w), mix(TABLE + .07, m[1], w), mix(.47, m[2], w), w, [.8, -.6, -.2]); arm(P, a, { AP: .7 - .9 * w, FC: .8, FI: .7, FT: .6, AW: .25 * w }); P[JAW] = .7 * smooth(u, .15, .2) * (1 - smooth(u, .26, .3)) + (u > .32 && u < .9 ? .14 * (1 + sin(t * 8.4)) : 0); return P;
}
export function chat(s, P, t, sd) { sit(s, P, t, sd); P[NK + 2] *= .4; return gesture(s, P, t, sd, TABLE + .2, .34); }
/** Waiter's tray on the left palm at the shoulder. */
export function tray(s, P, t) { arm(P, ARM, { AF: .7, AA: .35, AE: 2.1, AP: -1.9, AW: -1.15, FC: .12, FI: .1, FT: 0 }); grab(P, ARM, 1, .27 * s.k, s.hipY + .46 * s.k + P[HX + 1], .2 * s.k, 0, [.6, -.85, .1]); return P; }

// reactions: t seconds since it happened, dir = [turn, tilt] of the head towards the gull
const both = (P, f) => { f(ARM, 1); f(ARM2, -1); };
/** Hands over the head, knees bent. */
export function duck(s, P, t, seated) { const w = smooth(t, 0, .16), q = sin(t * 13) * .008; if (!seated) { P[HX + 1] = -.16 * s.k * w; P[HX + 2] = -.05 * w; P[HR + 1] = .25 * w; for (const l of [LEG, LEG2]) P[l + LK] = .3; } P[SP] = mix(P[SP], .85, w); P[NK] = mix(P[NK], .5, w); P[NK + 2] *= 1 - w; P[JAW] = .5 * w; P[LID] = .75 * w; both(P, (a, m) => { grab(P, a, w, .045 * s.k, (.125 + q) * s.k, (-.02 + .035 * m) * s.k, 1, [.8, -.1, .6]); P[a + AP] = 1.2; P[a + AW] = .5; P[a + FC] = .5; P[a + FI] = .4; P[a + AU] = .28 * w; }); return P; }
export function look(P, dir, w = 1) { P[NK + 2] = mix(P[NK + 2], clamp(dir[0], -1.15, 1.15), w); P[NK] = mix(P[NK], -clamp(dir[1], -.5, .85), w); P[EYE] = 0; P[EYE + 1] = -.15 * w; return P; }
/** A fist at the sky. */
export function fist(s, P, t, dir) { const j = sin(t * 15), a = ARM2; look(P, dir); P[SP + 2] = -.15 + clamp(dir[0], -.5, .5) * .5; P[SP] = -.06; P[JAW] = .45 + .45 * sin(t * 9) * sin(t * 2.3 + 1); arm(P, a, { FC: 1.35, FI: 1.35, FT: .9, AP: .35 + .15 * j, AU: .15, AW: .1 }); grab(P, a, 1, (.32 + .02 * j) * s.k, s.hipY + (.80 + .05 * j) * s.k + P[HX + 1], (.26 + .07 * j) * s.k, 0, [.75, -.7, .05]); arm(P, ARM, { AF: -.05, AA: .3, AE: .7, FC: 1 }); return P; }
/** A hand to the soiled hair, a look at it, disgust. */
export function wipe(s, P, t, seated) { const w = smooth(t, 0, .35), a = ARM2, r = smooth(t, 1.5, 1.9), rub = sin(t * 11) * (1 - r) * .025; P[NK] = mix(.12, .35, r); P[NK + 2] = mix(.15, -.2, r); P[NK + 1] = -.12 * (1 - r); P[JAW] = .35; const y0 = seated ? SEAT + s.bum + .42 * s.k : s.hipY + .42 * s.k + P[HX + 1]; grab(P, a, w, mix(.035 + rub, .10, r) * s.k, mix((.125 - abs(rub) * .3) * s.k, y0 + .06, r), mix(.03 * s.k + rub, .37 * s.k, r), 1 - r, [.95, -.05, .25]); arm(P, a, { AP: mix(1.25, -1.1, r), FC: .22, FI: .15, FT: .1, AW: mix(.75, -.2, r) }); arm(P, ARM, { AA: .3 }); return P; }
/** Giving up: arms thrown out and dropped. */
export function giveUp(s, P, t, dir) { const w = smooth(t, 0, .3) * (1 - smooth(t, .9, 1.5)); look(P, dir, 1 - smooth(t, .8, 1.6)); P[JAW] = .4 * w; both(P, a => { arm(P, a, { AP: .15 - 1.3 * w, FC: .3, FI: .2 }); grab(P, a, w, .42 * s.k, s.hipY + .3 * s.k + P[HX + 1], .22 * s.k, 0, [.3, -.9, -.4]); P[a + AU] = .2 * w; }); return P; }
/** Reaching after the thief. */
export function chase(s, P, dir) { look(P, dir); arm(P, ARM2, { FC: .15, FI: .1, FT: 0, AP: .6 }); grab(P, ARM2, .85, .16 * s.k, s.hipY + .75 * s.k, .5 * s.k, 0, [.6, -.7, 0]); P[JAW] = .7; return P; }

// ---------------------------------------------------------------- loading
export const LANES = 20;                                                       // numbers per person on the card: iA place, iB pose, iC top, iD legs, iE hair
export async function loadPeople() {
  const buf = await (await fetch(DIR + 'people.bin')).arrayBuffer(), n = new DataView(buf).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n;
  const pic = async u => createImageBitmap(await (await fetch(DIR + u)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' });
  const tex = (b, srgb) => { const t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return stream(t); };
  const chars = await Promise.all(meta.chars.map(async c => {
    const at = (k, T, l) => new T(buf, base + c.at[k], l), P = at('p', Int16Array, c.nv * 4), B = at('b', Uint8Array, c.nv * 4), W = at('w', Uint8Array, c.nv * 4), s = skeleton(c), th = [s.B['thigh.L'], s.B['hip.L'], s.B.root];
    const back = []; for (let i = 0; i < c.nv; i++) { const y = P[i * 4 + 1] / 16000, x = P[i * 4] / 16000; if (x > .02 && x < .16 && y < s.hipY - .02 * s.k && y > s.hipY - .16 * s.k && th.includes(B[i * 4])) back.push(-P[i * 4 + 2] / 16000); } back.sort((a, b) => a - b); s.bum = clamp((back[back.length * .9 | 0] || .1) * .86, .07 * s.k, .17);
    let wide = 0; for (let i = 0; i < c.nv; i++) { const y = P[i * 4 + 1] / 16000; if (y > s.hipY - .15 * s.k && y < s.hipY + .06 * s.k && [...th, s.B['hip.R'], s.B['thigh.R'], s.B.spine1].includes(B[i * 4])) wide = max(wide, P[i * 4] / 16000); } { const g = s.sides[0]; s.out = clamp(Math.asin(clamp((wide + .035 * s.k - s.J[g.b.arm][0]) / (g.l1 + g.l2 * .8), -.2, .5)), .05, .42); }
    s.attr = { aP: new THREE.BufferAttribute(P, 4), aN: new THREE.BufferAttribute(at('n', Int8Array, c.nv * 4), 4, true), aU: new THREE.BufferAttribute(at('u', Uint16Array, c.nv * 2), 2, true), aB: new THREE.BufferAttribute(B, 4), aW: new THREE.BufferAttribute(W, 4, true) }; const ix = at('i', Uint16Array, c.ni); s.index = c.lods.map(([a, l]) => new THREE.BufferAttribute(ix.subarray(a, a + l), 1));
    const [a, b] = await Promise.all([pic(c.name + '_c.webp'), pic(c.name + '_n.webp')]); [s.page, s.norm] = await Promise.all([tex(a, true), tex(b)]); return s;
  }));
  const S = 1024, sk = new Uint8Array(S * S * 4 * meta.skins), cv = new OffscreenCanvas(S, S).getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < meta.skins; i++) { cv.drawImage(await pic(`skin${i}.webp`), 0, 0); sk.set(cv.getImageData(0, 0, S, S).data, i * S * S * 4); }
  const skin = new THREE.DataArrayTexture(sk, S, S, meta.skins); skin.colorSpace = THREE.SRGBColorSpace; skin.generateMipmaps = true; skin.minFilter = THREE.LinearMipmapLinearFilter; skin.magFilter = THREE.LinearFilter; skin.anisotropy = 8; await stream(skin);
  return { chars, skin };
}

// ---------------------------------------------------------------- the look
const VS = /* glsl */`
in vec4 aP, aN, aB, aW; in vec2 aU; in vec4 iA, iB, iC, iD, iE;
uniform highp sampler2D uBake, uLive;
out vec3 vW, vN, vL, vH; out vec2 vU; uniform vec4 uHead; out float vAO; flat out int vR; flat out vec4 vC, vD, vE;
vec4 r0, r1, r2;
void rows(int y, float k){ for (int j = 0; j < BONES; j++){ float w = aW[j]*k; if (w <= 0.) continue; int x = int(aB[j] + .5)*3; if (y < 0){ int l = -1 - y; r0 += w*texelFetch(uLive, ivec2(x, l), 0); r1 += w*texelFetch(uLive, ivec2(x + 1, l), 0); r2 += w*texelFetch(uLive, ivec2(x + 2, l), 0); } else { r0 += w*texelFetch(uBake, ivec2(x, y), 0); r1 += w*texelFetch(uBake, ivec2(x + 1, y), 0); r2 += w*texelFetch(uBake, ivec2(x + 2, y), 0); } } }
void main(){
  r0 = r1 = r2 = vec4(0.); int a = int(floor(iB.x + .5)), b = int(floor(iB.y + .5)); 
#if LOD < 2
  if (a >= 0 && iB.z > .01){ rows(a, 1. - iB.z); rows(b, iB.z); } else
#endif
  rows(a, 1.);
#if BONES < 4
  float k = 1./(aW.x + aW.y); r0 *= k; r1 *= k; r2 *= k;
#endif
  vec4 p = vec4(aP.xyz/16000., 1.); vL = p.xyz; vec3 q = vec3(dot(r0, p), dot(r1, p), dot(r2, p)), n = vec3(dot(r0.xyz, aN.xyz), dot(r1.xyz, aN.xyz), dot(r2.xyz, aN.xyz));
  float c = cos(iA.w), s = sin(iA.w); mat3 R = mat3(-s, 0., -c, 0., 1., 0., c, 0., -s);           // body looks along +z with its left at +x
  vec4 w = vec4(R*(q*iB.w) + iA.xyz, 1.); vW = w.xyz; vN = R*n; { vec3 e = p.xyz - uHead.xyz; vH = R*vec3(dot(r0.xyz, e), dot(r1.xyz, e), dot(r2.xyz, e)); } vU = aU; vAO = clamp(aN.w, 0., 1.); vR = int(aP.w + .5); vC = iC; vD = iD; vE = iE;
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
const FS = /* glsl */`
in vec3 vW, vN, vL, vH; in vec2 vU; in float vAO; flat in int vR; flat in vec4 vC, vD, vE; out vec4 o;
uniform sampler2D uPage, uNorm; uniform highp sampler2DArray uSkin; uniform vec4 uHead;
vec3 hue(vec3 c, float a){ vec3 k = vec3(.57735); float n = cos(a); return max(c*n + cross(k, c)*sin(a) + k*dot(k, c)*(1. - n), 0.); }
vec3 pickShoe(float s){ return s < .3 ? vec3(.80, .79, .76) : s < .5 ? vec3(.035, .035, .04) : s < .65 ? vec3(.30, .17, .09) : s < .8 ? vec3(.06, .09, .20) : s < .9 ? vec3(.50, .10, .08) : vec3(.55, .47, .35); }
vec3 pickHat(float s){ return s < .35 ? vec3(.62, .50, .32) : s < .6 ? vec3(.72, .68, .60) : s < .8 ? vec3(.07, .08, .11) : vec3(.42, .30, .19); }
void main(){
  vec3 g = normalize(vN), v = normalize(uEye - vW); if (!gl_FrontFacing) g = -g; vec3 n = g; int r = vR; float ao = vAO*vAO*.45 + vAO*.55, al = 1., seed = vE.w, d = distance(uEye, vW), sh = shadow(vW, g); vec3 alb; vec4 t = vec4(1.);
  if (r == 0){ t = texture(uSkin, vec3(vU, vD.w)); alb = t.rgb*(.86 + .22*fract(seed*7.3)); alb *= mix(vec3(1.), vec3(.74, .69, .64), smoothstep(.08, .5, alb.g)); } else {
    t = texture(uPage, vU);
    if (r == 3 || r == 9 || r == 1 || r == 4 || r == 7 || r == 10){ vec2 lx = dFdx(vU), ly = dFdy(vU); float l = 10. + .5*log2(max(max(dot(lx, lx), dot(ly, ly)), 1e-9)); al = t.a*(1. + max(l, 0.)*.22); if (r == 3){ al = clamp((al - .10)/.42, 0., 1.); al = clamp(al + (dither() - .5)*al*(1. - al)*1.6, 0., 1.); } else al = clamp((al - .42)/max(fwidth(al), .06) + .5, 0., 1.); if (al < .1) discard; }
#if LOD < 1
    if (r != 6 && r != 8 && d < 14.){ vec3 dx = dFdx(vW), dy = dFdy(vW); vec2 ux = dFdx(vU), uy = dFdy(vU); vec3 a = cross(dy, g), b = cross(g, dx), T = a*ux.x + b*uy.x, B = a*ux.y + b*uy.y; float k = max(dot(T, T), dot(B, B)); if (k > 0.){ k = inversesqrt(k); vec3 m = texture(uNorm, vU).xyz*2. - 1.; m.xy *= gl_FrontFacing ? 1.1 : -1.1; n = normalize(mat3(T*k, B*k, g)*m); } }
#endif
    if (r == 1){ alb = t.rgb*2.*vC.rgb; float p = fract(seed*13.7); if (STRIPES > 0 && p < .16){ float s = vL.y/.042, w = fwidth(s); alb = mix(alb, t.rgb*2.*vec3(.03, .05, .13), smoothstep(.62 - w, .62 + w, abs(fract(s) - .5)*2.)*step(vL.y, uHead.w)*(1. - smoothstep(.4, 1.2, w))); } }
    else if (r == 2) alb = t.rgb*2.*vD.rgb; else if (r == 3) alb = t.rgb*2.*vE.rgb; else if (r == 4) alb = t.rgb*1.6*pickShoe(fract(seed*3.71)); else if (r == 9){ alb = hue(t.rgb, seed*6.283*3.); alb = mix(vec3(dot(alb, vec3(.33))), alb, .75)*(.8 + .5*fract(seed*5.1)); }
    else if (r == 10) alb = t.rgb*(t.r + t.g + t.b > 0. ? 1.7*pickHat(fract(seed*9.17)) : vec3(.1)); else alb = t.rgb;
  }
  vec3 S = uSunCol*sh; float nl = dot(n, uSun), nv = max(dot(n, v), 0.); vec3 h = normalize(v + uSun); float nh = max(dot(n, h), 0.), fr = pow(1. - nv, 5.); vec3 c;
  // droppings on the hair and shoulders
  float wet = 0.; if (vC.a > .01){ vec3 q = vL - uHead.xyz; float z = texture(uNoise, vL.xz*2.3).r*.6 + texture(uNoise, vL.xy*3.1 + vL.z*2.).g*.4; float a = .058 - length((q - vec3(.02, .118, .03))*vec3(1., .55, 1.)), b = .05 - length((q - vec3(-.13, -.225, -.01))*vec3(.8, .8, .6)), e = .022 - length((q - vec3(.03, .07, .095))*vec3(2., .4, .7)); float m = max(max(a, b), e) + (z - .5)*.075 + (vC.a - 1.)*.06; wet = smoothstep(-.002, .006, m); alb = mix(alb, mix(vec3(.80, .81, .76), vec3(.16, .17, .11), smoothstep(.60, .72, z)*.8), wet); }
  if (r == 0){                                                                  // skin: light creeps past the edge of shade, reddened
    float po = texture(uNoise, vL.xy*9. + vL.z*7.).g; c = pbr(alb, .44 + .16*po, 0., n, vW, sh, ao); vec3 wr = vec3(.16, .07, .05); c += alb*S*(clamp((nl + wr)/(1. + wr), 0., 1.) - max(nl, 0.))*.8;
  } else if (r == 3){                                                           // hair: a band of light across the strands
    n = normalize(normalize(vH*vec3(1., .8, 1.))*.75 + n*.45); nl = dot(n, uSun); vec3 T = normalize(vec3(0., 1., 0.) - n*n.y + vec3(1e-4)); float j = (t.g - .5)*.55, th = dot(normalize(T + n*j), h), s = sqrt(max(1. - th*th, 0.)), th2 = dot(normalize(T + n*(j + .18)), h), s2 = sqrt(max(1. - th2*th2, 0.)); c = lit(alb, normalize(n + .35*vec3(0., 1., 0.)), vW, sh, ao*.9, 0.);
    c += S*smoothstep(-.25, .35, nl)*(.045*pow(s, 90.) + (alb*1.6 + .01)*pow(s2, 22.)*.5)*ao + envSpec(reflect(-v, n), .5, vW)*(.012 + .10*fr)*ao;
  } else if (r == 6) c = pbr(alb, .09, 0., g, vW, sh, .8);
  else if (r == 8) c = pbr(alb, .3, 0., n, vW, sh*.4, .25);
  else if (r == 5 && dot(alb, vec3(1.)) < .05) c = pbr(vec3(.012), .07, 0., n, vW, sh, ao);                                      // dark glasses
  else if (r == 4 || r == 5 || r == 10) c = pbr(alb, r == 10 ? .75 : .55, 0., n, vW, sh, ao);
  else {                                                                        // cloth: a little fuzz at grazing angles
#if LOD < 1
    float f = (1. - smoothstep(2., 7., d)); if (f > 0.){ vec2 q = vL.y*vec2(0., 1.) + vec2(vL.x + vL.z*.7, 0.); alb *= 1. + f*(texture(uNoise, q*7.).a - .5)*.16 + f*(texture(uNoise, q*2.1).g - .5)*.10; }
#endif
    alb *= .86; c = pbr(alb, .88, 0., n, vW, sh, ao); c += alb*(uAmb*ao*.4 + S*max(nl + .3, 0.)*.18)*pow(1. - nv, 3.); }
  if (wet > 0.) c += wet*S*pow(nh, 60.)*.6;
  o = vec4(haze(c, vW), al);
}`;
const FD = 'in vec2 vU; flat in int vR; out vec4 o; uniform sampler2D uPage; void main(){ if ((vR == 3 || vR == 9 || vR == 1 || vR == 4 || vR == 7) && texture(uPage, vU).a < .4) discard; o = vec4(1.); }';
export function peopleMaterials(s, U) {
  const uniforms = { ...U, uPage: { value: s.page }, uNorm: { value: s.norm }, uHead: { value: new THREE.Vector4(s.head[0], s.head[1], s.head[2], s.J[s.B['arm.L']][1] - .02) } };
  return [0, 1, 2].map(l => makeMaterial({ moving: 'true', vs: VS, fs: FS, depthFs: FD, uniforms, side: THREE.DoubleSide, alphaToCoverage: true, defines: { LOD: l, BONES: l > 1 ? 2 : 4, STRIPES: s.dress || s.waiter ? 0 : 1 } }));
}
