// The air over Marseille: Rayleigh, Mie and ozone scattering worked out on the CPU for one hour of the day.
// Gives the sky as a small table with a rough-reflection mip chain, the sky's diffuse light as spherical harmonics, and the sun's colour.
import * as THREE from 'three';
const RG = 6360, RT = 6460, PI = Math.PI, exp = Math.exp, sqrt = Math.sqrt, HAZY = 2.5;                 // kilometres; HAZY: summer dust and salt over clean air
const BR = [5.802e-3, 13.558e-3, 33.1e-3], MS = 3.996e-3 * HAZY, MA = .44e-3 * HAZY, BO = [.65e-3, 1.881e-3, .085e-3], G = .78, ALB = .22;
export const E0 = [3.06, 3.00, 2.96];                                                                      // sunlight above the air, over pi: a white wall square to the sun would show this
const dens = h => [exp(-h / 8), exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)];
const top = (r, mu) => -r * mu + sqrt(Math.max(0, r * r * (mu * mu - 1) + RT * RT));
const hits = (r, mu) => { const d = r * r * (mu * mu - 1) + RG * RG; return mu < 0 && d > 0 ? -r * mu - sqrt(d) : -1; };

// light left after crossing the air, by height and slope
const TW = 128, TH = 32, TL = new Float32Array(TW * TH * 3);
for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
  const h = 100 * (j / (TH - 1)) ** 2, u = i / (TW - 1), mu = -.2 + 1.2 * u * u, r = RG + h, L = top(r, mu), od = [0, 0, 0], N = 40;
  for (let k = 0; k < N; k++) { const t = ((k + .5) / N) ** 2 * L, dt = (((k + 1) / N) ** 2 - (k / N) ** 2) * L, d = dens(sqrt(r * r + t * t + 2 * r * mu * t) - RG); for (let c = 0; c < 3; c++) od[c] += (BR[c] * d[0] + (MS + MA) * d[1] + BO[c] * d[2]) * dt; }
  const s = Math.min(1, Math.max(0, (mu + sqrt(1 - (RG / r) ** 2) + .006) / .012)); for (let c = 0; c < 3; c++) TL[(j * TW + i) * 3 + c] = exp(-od[c]) * s;        // the ground's edge covers the sun softly
}
function trans(h, mu, o) {
  const y = sqrt(Math.min(1, Math.max(0, h / 100))) * (TH - 1), x = sqrt(Math.min(1, Math.max(0, (mu + .2) / 1.2))) * (TW - 1), i = Math.min(TW - 2, x | 0), j = Math.min(TH - 2, y | 0), a = x - i, b = y - j, k = (j * TW + i) * 3, n = TW * 3;
  for (let c = 0; c < 3; c++) o[c] = (TL[k + c] * (1 - a) + TL[k + 3 + c] * a) * (1 - b) + (TL[k + n + c] * (1 - a) + TL[k + n + 3 + c] * a) * b; return o;
}
// light scattered more than once, taken as equal from all sides
const PW = 24, PH = 10, PL = new Float32Array(PW * PH * 3), T = [0, 0, 0];
for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) {
  const h = 60 * (j / (PH - 1)) ** 2 + .01, mus = -.3 + 1.3 * i / (PW - 1), r = RG + h, L2 = [0, 0, 0], F = [0, 0, 0], ND = 32;
  for (let q = 0; q < ND; q++) {
    const y = 1 - 2 * (q + .5) / ND, a = q * 2.39996, s = sqrt(1 - y * y), g = hits(r, y), L = g > 0 ? g : top(r, y), od = [0, 0, 0], N = 14;
    for (let k = 0; k < N; k++) { const dt = L / N, t = (k + .5) * dt, R = sqrt(r * r + t * t + 2 * r * y * t), d = dens(R - RG); trans(R - RG, (r * mus + t * (y * mus + s * Math.cos(a) * sqrt(1 - mus * mus))) / R, T);
      for (let c = 0; c < 3; c++) { const sc = BR[c] * d[0] + MS * d[1], ex = sc + MA * d[1] + BO[c] * d[2], w = exp(-od[c]) * (1 - exp(-ex * dt)) / Math.max(ex, 1e-9) * sc; L2[c] += w * T[c] / (4 * PI) / ND; F[c] += w / ND; od[c] += ex * dt; } }
    if (g > 0) { trans(0, mus, T); for (let c = 0; c < 3; c++) L2[c] += exp(-od[c]) * T[c] * Math.max(mus, 0) * ALB / PI / ND; }
  }
  for (let c = 0; c < 3; c++) PL[(j * PW + i) * 3 + c] = L2[c] / (1 - F[c]);
}
const multi = (h, mus, c) => { const y = sqrt(Math.min(1, h / 60)) * (PH - 1), x = Math.min(1, Math.max(0, (mus + .3) / 1.3)) * (PW - 1), i = Math.min(PW - 2, x | 0), j = Math.min(PH - 2, y | 0), a = x - i, b = y - j, k = (j * PW + i) * 3 + c, n = PW * 3; return (PL[k] * (1 - a) + PL[k + 3] * a) * (1 - b) + (PL[k + n] * (1 - a) + PL[k + n + 3] * a) * b; };

// The table: across, the turn away from the sun (finer near it); up, the height above or below the horizon (finer near it).
export const NA = 48, NE = 96;
const LUT = new Float32Array(NA * NE * 4), LEV = [[NA, NE], [24, 48], [12, 24], [6, 12], [3, 6]], ROUGH = [0, .22, .42, .68, 1];
const half = new Uint16Array(65536); for (let i = 0; i < 65536; i++) half[i] = THREE.DataUtils.toHalfFloat(i < 1024 ? i / 1024 * .0625 : 2 ** ((i - 1024) / 64512 * 12 - 4));                       // a table: the library's own conversion is slow
const toHalf = v => half[v < .0625 ? Math.max(0, v * 16384) | 0 : Math.min(65535, (Math.log2(v) + 4) / 12 * 64512 + 1024.5) | 0];
export const skyTex = new THREE.DataTexture(new Uint16Array(NA * NE * 4), NA, NE, THREE.RGBAFormat, THREE.HalfFloatType);
skyTex.mipmaps = LEV.map(([width, height]) => ({ data: new Uint16Array(width * height * 4), width, height })); skyTex.magFilter = THREE.LinearFilter; skyTex.minFilter = THREE.LinearMipmapLinearFilter; skyTex.generateMipmaps = false;
const el = (j, n) => { const v = (j + .5) / n * 2 - 1; return Math.sign(v) * v * v * PI / 2; }, az = (i, n) => ((i + .5) / n) ** 2 * PI;
function look(x, y, z, o) {                                                                               // z: towards the sun
  const e = Math.asin(Math.max(-1, Math.min(1, y))), a = Math.acos(Math.max(-1, Math.min(1, z / Math.max(1e-6, Math.hypot(x, z)))));
  const u = Math.max(0, Math.min(NA - 1.001, sqrt(a / PI) * NA - .5)), v = Math.max(0, Math.min(NE - 1.001, (.5 + .5 * Math.sign(e) * sqrt(Math.abs(e) / (PI / 2))) * NE - .5)), i = u | 0, j = v | 0, p = u - i, q = v - j, k = (j * NA + i) * 4, n = NA * 4;
  for (let c = 0; c < 3; c++) o[c] = (LUT[k + c] * (1 - p) + LUT[k + 4 + c] * p) * (1 - q) + (LUT[k + n + c] * (1 - p) + LUT[k + n + 4 + c] * p) * q; return o;
}
const DIRS = Array.from({ length: 400 }, (_, i) => { const y = 1 - 2 * (i + .5) / 400, a = i * 2.39996, s = sqrt(1 - y * y); return [Math.cos(a) * s, y, Math.sin(a) * s]; });

/** sy: sine of the sun's height; night 0..1. Returns { sun, cloud, sh (9 x rgb, sun towards +z), up, down, hor, zen } and refills skyTex. */
export function airLight(sy, night) { const g = airSteps(sy, night); let q; while (!(q = g.next()).done); return q.value; }
/** The same in small steps, for a generator to be run a little each frame. */
export function* airSteps(sy, night) {
  const r = RG + .06, sc = sqrt(Math.max(0, 1 - sy * sy)), sun = trans(.06, sy, [0, 0, 0]).map((v, c) => v * E0[c]), cloud = trans(2.5, sy, [0, 0, 0]).map((v, c) => v * E0[c] * (1 + (1 - Math.min(1, Math.max(0, sy / .11))) * [0, .16, -.10][c])), N = 18;
  const st = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, low = 1 - st(.015, .115, sy);            // a low sun over the sea: orange beside it, rose higher up, blue overhead and behind
  const moon = [.0075, .0135, .0300], town = [.060, .038, .024];
  for (let j = NE / 2; j < NE; j++) { yield; for (let i = 0; i < NA; i++) {
    const e = el(j, NE), a = az(i, NA), y = Math.sin(e), s = Math.cos(e), cg = y * sy + s * sc * Math.cos(a), L = top(r, y), pr = 3 / (16 * PI) * (1 + cg * cg), pm = 3 / (8 * PI) * (1 - G * G) * (1 + cg * cg) / ((2 + G * G) * (1 + G * G - 2 * G * cg) ** 1.5), od = [0, 0, 0], q = [0, 0, 0];
    for (let k = 0; k < N; k++) { const t = ((k + .4) / N) ** 2 * L, dt = (((k + 1) / N) ** 2 - (k / N) ** 2) * L, R = sqrt(r * r + t * t + 2 * r * y * t), h = R - RG, d = dens(h), ms = (r * sy + t * cg) / R; trans(h, ms, T);
      for (let c = 0; c < 3; c++) { const ra = BR[c] * d[0], mi = MS * d[1], ex = ra + mi + MA * d[1] + BO[c] * d[2], S = (ra * pr + mi * pm) * T[c] + (ra + mi) * multi(h, ms, c); q[c] += exp(-od[c]) * S * (1 - exp(-ex * dt)) / Math.max(ex, 1e-9); od[c] += ex * dt; } }
    const k = (j * NA + i) * 4, lo = exp(-e * 5.5), hi = low * st(.10, .75, e + .22 * (1 - cg)), by = low * (1 - hi) * (.35 + .65 * st(-.2, .9, cg)) * exp(-e * 1.6), g = [(1 - .34 * hi) * (1 + .04 * by), (1 + .02 * hi) * (1 + .13 * by), (1 + .30 * hi) * (1 - .34 * by)]; for (let c = 0; c < 3; c++) LUT[k + c] = g[c] * (q[c] * E0[c] * .88 + (q[0] + q[1] + q[2]) * .12) * 1.12 * PI + night * (moon[c] * (.7 + .5 * exp(-e * 3)) + town[c] * lo);
  } } yield;
  const acc = (f) => { const o = [0, 0, 0], v = [0, 0, 0]; for (const [x, y, z] of DIRS) { if (y <= 0) continue; look(x, y, z, v); const w = f(x, y, z) * 4 * PI / 400; for (let c = 0; c < 3; c++) o[c] += v[c] * w; } return o; };
  // irradiance over pi of the upper half, so that light = albedo * E, as for the sun
  const K = [.282095, .488603, .488603, .488603, 1.092548, 1.092548, .315392, 1.092548, .546274], A = [1, 2 / 3, 2 / 3, 2 / 3, .25, .25, .25, .25, .25];
  const Y = [() => 1, (x, y) => y, (x, y, z) => z, x => x, (x, y) => x * y, (x, y, z) => y * z, (x, y, z) => 3 * z * z - 1, (x, y, z) => x * z, (x, y) => x * x - y * y];
  const sh = Y.map((f, i) => acc((x, y, z) => f(x, y, z) * K[i]).map(v => v * K[i] * A[i])), up = acc((x, y) => y / PI);
  // the ground and the walls: sunlit and shaded paving taken together
  const tint = [1.06, 1, .90], down = sun.map((v, c) => (v * Math.max(sy, 0) * .62 + up[c] * .75) * ALB * tint[c] + night * [.055, .036, .020][c]);
  const v = [0, 0, 0]; for (let j = 0; j < NE / 2; j++) for (let i = 0; i < NA; i++) { const e = el(j, NE), a = az(i, NA), k = (j * NA + i) * 4, m = Math.min(1, -e * 9); look(Math.sin(a), .004, Math.cos(a), v); for (let c = 0; c < 3; c++) LUT[k + c] = v[c] * (1 - m) + down[c] * m; }
  // rougher and rougher reflections of it
  for (let l = 0; l < LEV.length; l++) { const [w, h] = LEV[l];
    const D = skyTex.mipmaps[l].data, m = Math.max(2e-3, ROUGH[l] ** 2), n = l ? 16 + l * 10 : 1, o = [0, 0, 0];
    for (let j = 0; j < h; j++) { yield; for (let i = 0; i < w; i++) {
      const k = (j * w + i) * 4; if (!l) { for (let c = 0; c < 3; c++) D[k + c] = toHalf(LUT[k + c]); continue; }
      const e = el(j, h), a = az(i, w), y = Math.sin(e), s = Math.cos(e), x = s * Math.sin(a), z = s * Math.cos(a), ux = Math.cos(a), uz = -Math.sin(a), vx = -y * Math.sin(a), vy = s, vz = -y * Math.cos(a); o[0] = o[1] = o[2] = 0; let W = 0;
      for (let q = 0; q < n; q++) { const u = (q + .5) / n, ct = sqrt((1 - u) / (1 + (m * m - 1) * u)), st = sqrt(1 - ct * ct), p = q * 2.39996, A = st * Math.cos(p), B = st * Math.sin(p), nl = 2 * ct * ct - 1; if (nl <= 0) continue;
        const f = 2 * ct; look(f * (x * ct + ux * A + vx * B) - x, f * (y * ct + vy * B) - y, f * (z * ct + uz * A + vz * B) - z, v); for (let c = 0; c < 3; c++) o[c] += v[c] * nl; W += nl; }
      for (let c = 0; c < 3; c++) D[k + c] = toHalf(o[c] / W);
    } }
  }
  skyTex.needsUpdate = true;
  const hor = [0, 0, 0], zen = look(0, 1, 0, [0, 0, 0]); for (let i = 0; i < 12; i++) { look(Math.sin(i / 11 * PI), .03, Math.cos(i / 11 * PI), v); for (let c = 0; c < 3; c++) hor[c] += v[c] / 12; }
  return { sun, cloud, sh, up, down, hor, zen };
}
