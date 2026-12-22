// The street level of the Vieux-Port: kerbs, road paint, iron covers, street furniture, terraces, the fish market. Laid out by tools/street.py, modelled in furniture.js.
import * as THREE from 'three';
import { Kit } from './solid.js';
import { slices } from './stream.js';
import { makeMaterial } from './shading.js';
import { loadPlan, loadStrip, planAt, kerbMaterial, PLAN, PAVE, KERB } from './ground.js';
import { Shape, T, K, MODELS, SETS, PROP, propMaterial, printSheet, nameSheet, bush, cell } from './furniture.js';

export const HEAD = 'in vec3 color; in float aM; out vec3 vW; out vec3 vN; out vec3 vC; out vec3 vL; flat out int vM;';
export const VS = `${HEAD} in vec4 iA; in vec4 iC; in vec4 iS;
void main(){ float c = cos(iA.w), n = sin(iA.w), cp = cos(iS.w), sp = sin(iS.w); vec3 p = position*iS.xyz, m = normal/iS.xyz; p = vec3(cp*p.x - sp*p.y, sp*p.x + cp*p.y, p.z); m = vec3(cp*m.x - sp*m.y, sp*m.x + cp*m.y, m.z);
  mat3 R = mat3(c, 0., -n, 0., 1., 0., n, 0., c); vec4 w = vec4(R*p + iA.xyz, 1.); vW = w.xyz; vN = R*m; vM = int(aM + .5); vC = vM == 11 ? color*iC.rgb : color; vL = position*iS.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
/** Many copies of one model. Row: x, y, z, heading, colour, scale x y z, slope. */
export class Flock {
  constructor(scene, shadows, mat, geo, cap, cast = true) {
    const g = this.g = new THREE.InstancedBufferGeometry(); for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]);
    this.a = ['iA', 'iC', 'iS'].map(n => { const b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); g.setAttribute(n, b); return b; }); g.instanceCount = 0; this.cap = cap;
    const m = this.m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; scene.add(m); if (cast) shadows.add(m);
  }
  set(i, x, y, z, a, col, sx = 1, sy = 1, sz = 1, slope = 0) { this.a[0].setXYZW(i, x, y, z, a); this.a[1].setXYZW(i, col.r, col.g, col.b, 0); this.a[2].setXYZW(i, sx, sy, sz, slope); }
  done(n) { this.g.instanceCount = n; for (const b of this.a) b.needsUpdate = true; }
}
const C = h => new THREE.Color(h), WHITE = C('#ffffff'), V0 = new THREE.Vector3(1e9, 0, 0);
let seed = 77; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[rnd() * a.length | 0];

/** One model of the vehicles', people's or boats' own kit. */
export const model = f => { const k = new Kit(); f(k); return k.geometry(true); };
/** Copies of one model at up to three levels of detail. Row: x, y, z, heading, colour, cell, scale x y z. far: where each level ends. */
class Herd {
  constructor(scene, shadows, mats, make, rows, far, cast = true) {
    this.rows = rows; this.far = far; this.eye = V0.clone(); this.L = far.map((_, q) => { const k = new Shape(), g = new Shape(); make(k, g, q + 3 - far.length); const r = Math.PI * far[q] ** 2, cap = Math.max(1, rows.length);
      const f = [new Flock(scene, shadows, mats[0], k.geometry(), cap, cast)]; if (!g.empty && q < far.length - 1 || far.length === 1 && !g.empty) { const e = new Flock(scene, shadows, mats[1], g.geometry(), cap, false); e.m.renderOrder = 5; f.push(e); } return f; });
  }
  moved(eye) { return this.eye.distanceToSquared(eye) > 9; }
  update(eye) {
    this.eye.copy(eye); const n = this.far.map(() => 0), F = this.far.map(f => f * f);
    for (const r of this.rows) { const dx = r[0] - eye.x, dy = r[1] - eye.y, dz = r[2] - eye.z, d = dx * dx + dy * dy + dz * dz; let q = 0; while (q < F.length && d > F[q]) q++; if (q === F.length) continue; const i = n[q]++; for (const f of this.L[q]) { const [A, B, S] = f.a, o = i * 4; A.array[o] = r[0]; A.array[o + 1] = r[1]; A.array[o + 2] = r[2]; A.array[o + 3] = r[3]; const c = r[4]; B.array[o] = c.r; B.array[o + 1] = c.g; B.array[o + 2] = c.b; B.array[o + 3] = r[5]; S.array[o] = r[6]; S.array[o + 1] = r[7]; S.array[o + 2] = r[8]; } }
    this.L.forEach((l, q) => { for (const f of l) { f.g.instanceCount = n[q]; f.m.visible = n[q] > 0; for (const b of f.a) { b.clearUpdateRanges(); if (n[q]) { b.addUpdateRange(0, n[q] * 4); b.needsUpdate = true; } } } });
  }
}

export function makeStreet(scene, world, shadows) {
  let data = null, bag = null, built = false; const api = { colliders: [], tables: [], seats: [], walks: [], bins: [], stalls: [], perches: [], covers: [], G: null, update, get built() { return built; } }, herds = [], blocks = []; let stones = [], tried = false;
  Promise.all([fetch('./street/street.json').then(r => r.json()), fetch('./street/bag.json').then(r => r.json()), loadStrip('./street/prop_a.webp', true), loadStrip('./street/prop_n.jpg'), loadPlan()]).then(([d, b, pa, pn]) => { PROP.uPropA.value = pa; PROP.uPropN.value = pn; bag = b; data = d; }, e => console.error('street', e));
  const top = world.ground.bind(world); world.ground = (x, z) => top(x, z) - (planAt('r', x, z) < 0 ? KERB : 0);     // the carriageway lies a kerb lower than the laser's ground
  const G = api.G = (x, z) => Math.max(.6, world.ground(x, z)), solid = (x, z, r, h) => api.colliders.push({ x, z, r, top: G(x, z) + h }), perch = (x, z, h, y = G(x, z)) => api.perches.push({ x, y: y + h, z });
  function* build() {                                                   // a few milliseconds a frame, see update()
    for (let x = -420; x <= 860; x += 160) for (let z = -1060; z <= -230; z += 160) { const t = world.tile(x, z); if (t?.terrain) t.terrain.geometry.instanceCount = 2; }          // the second copy of the ground is the carriageway
    PROP.uPrint.value = printSheet(); const names = nameSheet(data.terrace.map(t => t[5] || 'Bar')); PROP.uNames.value = names.tex; yield; stones = yield* kerbs(scene, data.kerb, top); yield; marks(); yield; irons(); yield;
    const mats = [propMaterial(true, false), propMaterial(true, true)], flat = [propMaterial(false, false), propMaterial(false, true)], D = data, row = (x, z, a = 0, c = WHITE, i = 0, s = 1, sy = s, sz = s) => [x, G(x, z), z, a, c, i, s, sy, sz], herd = (m, rows, far, cast) => { if (rows.length) herds.push(new Herd(scene, shadows, mats, typeof m === 'string' ? MODELS[m] : m, rows, far, cast)); };
    yield; herd('bollard', D.bollard.map(([x, z], i) => (perch(x, z, .766), row(x, z, i * 1.7))), [14, 60, 330]); yield; herd('post', D.post.map(([x, z], i) => row(x, z, i)), [12, 45, 230]); yield; herd('bitt', D.bitt.map(([x, z]) => row(x, z)), [14, 50, 200]);
    yield; herd('mast', D.mast.map(([x, z, a]) => { solid(x, z, .28, 18); perch(x, z, 18.22); return row(x, z, a + rnd()); }), [40, 160, 1500]); yield; herd('lamp', D.lamp.map(([x, z, a]) => { solid(x, z, .12, 7.4); perch(x + Math.cos(a) * 1.32, z - Math.sin(a) * 1.32, 7.695, G(x, z)); return row(x, z, a); }), [22, 90, 500]);
    yield; herd('bench', D.bench.map(([x, z, a]) => { solid(x, z, .7, .85); return row(x, z, a); }), [18, 60, 260]); yield; herd('stop', D.stop.map(([x, z, a]) => { for (const u of [-1.5, 0, 1.5]) { solid(x + Math.cos(a) * u, z - Math.sin(a) * u, .7, 2.5); perch(x + Math.cos(a) * u, z - Math.sin(a) * u, 2.51, G(x, z)); } return row(x, z, a); }), [35, 120, 500]);
    yield; herd('light', D.light.map(([x, z, a], i) => { solid(x, z, .12, 3.4); return row(x, z, a, WHITE, i * 2.7 % 7); }), [18, 70, 320]); yield; herd('sign', D.sign.map(([x, z, a, i]) => row(x, z, a, WHITE, i)), [18, 60, 260]); yield; herd('hoop', D.hoop.map(([x, z, a]) => row(x, z, a)), [14, 50, 200]);
    yield; herd('moor', D.moor.map(([x, z]) => { solid(x, z, .22, .54); perch(x, z, .535); return row(x, z, rnd() * 6); }), [16, 55, 260]); yield; herd('ring', D.ring.map(([x, z, a]) => row(x, z, a)), [10, 40, 90]); yield; herd('kiosk', D.kiosk.map(([x, z, a]) => { solid(x, z, 1.7, 3.1); perch(x, z, 3.34); return row(x, z, a); }), [30, 120, 700]);
    const LID = ['#24382c', '#3a3d40', '#1f2a24'].map(C); yield; herd('bin', D.bin.map(([x, z, a]) => { solid(x, z, .32, .96); api.bins.push({ x, y: G(x, z), z, h: .96, kind: 'bin' }); return row(x, z, a); }), [16, 60, 260]); yield; herd('cont', D.cont.map(([x, z, a]) => { solid(x, z, .72, 1.2); api.bins.push({ x, y: G(x, z), z, h: 1.2, kind: 'container' }); return row(x, z, a, pick(LID)); }), [22, 80, 350]);
    for (const v of [0, 1, 2]) yield, herd((k, g, q) => bags(k, q, v), D.bags.filter(b => b[3] === v).map(([x, z, a]) => { api.bins.push({ x, y: G(x, z), z, h: .55, kind: 'bags' }); return row(x, z, a); }), [24, 250]);
    // plants: in the big pots, then whatever the terraces ask for
    const green = [[], [], []], leafy = () => { const g = .42 + rnd() * .24; return new THREE.Color(g * (.80 + rnd() * .25), g, g * (.95 + rnd() * .3)); }, plant = (i, x, y, z, s, h = s) => green[i].push([x, y, z, rnd() * 6.283, leafy(), 0, s, h, s]);
    yield; herd('pot', D.pot.map(([x, z, a, s]) => { solid(x, z, .5 * s, 1.5 * s); plant(rnd() < .75 ? 0 : 1, x, G(x, z) + .87 * s, z, s * (.95 + rnd() * .3), s * (.95 + rnd() * .6)); return row(x, z, a, WHITE, 0, s); }), [18, 60, 320]);
    // the fish market
    const parasols = [], TARP = ['#f2f1ec', '#35617f', '#e2e4e2', '#2c4c66'].map(C); yield; herd('stall', D.stall.map(([x, z, a], i) => { api.stalls.push({ x, y: G(x, z), z, a, top: .86 }); for (const u of [-.9, 0, .9]) solid(x + Math.cos(a) * u, z - Math.sin(a) * u, .6, .86); parasols.push(row(x - Math.sin(a) * .78, z - Math.cos(a) * .78, a + rnd() * .1, pick(['#e8e4d8', '#2c5a7c', '#8a332c', '#e8e4d8'].map(C)), 0, .92, .95)); return row(x, z, a, TARP[i % 4]); }), [30, 90, 420]);
    yield; yield* terraces(D.terrace, names, flat, { row, plant, parasols, herd });
    for (const r of parasols) api.covers.push({ x: r[0], y: r[1], z: r[2], a: r[3], w: 1.48 * r[6], d: 1.48 * r[8], k: r[7], peak: true });          // cloth a bird can stand on
    yield; herd('parasol', parasols, [26, 110, 900]); for (const [i, rows] of green.entries()) { yield; herd((k, g, q) => bush(k, [T.shrub, T.leaves, T.flowers][i], [20, 11, 5][q], 5 + i, [.34, .28, .30][i], [.98, .85, .62][i] * [1, 1.15, 1.45][q]), rows, [16, 60, 330]); }
    api.walks = data.people; api.data = data; built = true;
  }
  const bags = (k, q, v) => { const [p, n, u, x] = bag[q > 1 ? 'lo' : 'hi'], put = (X, Z, a, s, h = s, col = '#ffffff') => k.push().move(X, 0, Z).turn(a).scale(s, h, s).ink(col, T.bag).raw(p, n, u, x).pop(); put(-.18, .05, v, 1, .95); put(.26, -.04, v * 2 + 1, .9, .8); if (v !== 1) put(.02, .34, v + 3, .8, .7, '#d8e0e8'); if (v) put(.05, -.02, 4, .7, 1.15);
    if (v !== 2) k.ink('#a97c4c', T.canvas).push().move(-.5, 0, .22).turn(.4 + v).box(0, 0, 0, .42, .27, .32).ink('#8a6238', T.canvas).push().move(.21, .27, 0).roll(-.7).box(.07, 0, 0, .15, .006, .32).pop().push().move(-.21, .27, 0).roll(.9).box(-.07, 0, 0, .15, .006, .32).pop().pop(); };

  // ---------------------------------------------------------------- terraces
  const CLOTH = { cream: '#ded3ba', red: '#6e1f22', navy: '#1b2a45', green: '#21493a', black: '#24272b', white: '#f0ede4', ochre: '#c98f35', wine: '#5b1a24', blue: '#2b5f93' }, FRAME = ['#ece9e1', '#23272a', '#4a3a2c', '#ece9e1'];
  function* terraces(list, names, flat, { row, plant, parasols, herd }) {
    const cells = new Map(), tab = { marble: [], wood: [], cloth: [] }, chr = { bistro: [], folding: [], armchair: [] }, sets = SETS.map(() => []), slates = [], cols = Object.fromEntries(Object.entries(CLOTH).map(([k, v]) => [k, C(v)]));
    for (const [n, [x, z, a, w, d, name, kind, st]] of list.entries()) { yield;
      const ca = Math.cos(a), sa = Math.sin(a), at = (u, v) => [x + ca * u + sa * v, z - sa * u + ca * v], y0 = G(...at(0, .4)), key = Math.floor(x / 72) + ',' + Math.floor(z / 72); let c = cells.get(key); if (!c) cells.set(key, c = [new Shape(), new Shape()]);
      const [k, g] = c, main = pick(['navy', 'red', 'green', 'black', 'cream', 'wine', 'ochre', 'blue', 'white']), shade = rnd() < .55 ? 'cream' : rnd() < .6 ? 'white' : main, frame = FRAME[n % 4], ink = main === 'cream' || main === 'white' || main === 'ochre' ? '#2a2320' : '#efe3c4', nm = names.at[n], bar = kind === 'bar' || kind === 'pub', quick = kind === 'fast_food' || kind === 'ice_cream';
      for (const s of c) { s.base = y0; s.push().move(x, y0, z).turn(a); }
      const word = (X, Y, Z, h, max, col) => { const l = Math.min(max, h * nm.k), hh = l / nm.k; k.ink(col, 1, K.sign).panel(X, Y + (h - hh) / 2, Z, l, hh, nm.box); };
      const lift = rnd() < .28 && st === 0 && d > 4 ? .035 : 0, Y = (u, v) => G(...at(u, v)) - y0 + lift;
      if (lift) { const nu = Math.ceil(w / 1.5), nv = Math.ceil(d / 1.5); k.ink('#ffffff', T.deck).sheet((u, v) => { const X = (u - .5) * w, Z = .1 + (d - .15) * (1 - v); return [X, Y(X, Z), Z]; }, nu, nv, w, d); k.ink('#3a2d22', T.oak).sheet((u, v) => { const X = (u - .5) * w; return [X, Y(X, d - .05) - .06 * (1 - v), d - .05]; }, nu, 1, w, .06); }
      // the board over the shop, and the cloth
      const bw = Math.min(w - .2, Math.max(2.2, nm.k * .34 + .5)); k.ink(CLOTH[main], T.paint).box(0, 3.16, .09, bw, .50, .07, .012).ink(ink, T.paint).box(0, 3.20, .128, bw - .1, .008, .004).box(0, 3.61, .128, bw - .1, .008, .004); word(0, 3.24, .131, .34, bw - .3, ink);
      const lid = (hw, v0, v1, h0, h1) => { const [X, Z] = at(0, (v0 + v1) / 2); api.covers.push({ x: X, y: y0, z: Z, a, w: hw, d: (v1 - v0) / 2, h0, h1 }); };
      const awn = (dep, y1, y2, col, text) => { lid(w / 2 - .07, .14, dep, y1 + .06, y2 + .06); const A = w - .15, m = Math.max(2, Math.round(A / 1.4)); k.ink('#d9d6cd', T.paint, K.metal).box(0, y1 - .02, .10, A + .08, .13, .16, .03); k.ink(col, T.canvas, K.cloth).sheet((u, v) => [(u - .5) * A, y1 + .06 + (y2 - y1) * (1 - v) - .035 * Math.sin(Math.PI * v) - .012 * Math.abs(Math.sin(u * m * Math.PI)) * Math.sin(Math.PI * v), .14 + (dep - .14) * (1 - v)], m * 2, 5, A, dep);
        const sc = Math.round(A / .24); k.sheet((u, v) => [(u - .5) * A, y2 + .055 - v * (.24 - .05 * Math.abs(Math.cos(u * sc * Math.PI))), dep + .006 * Math.sin(u * 31)], sc * 3, 1, A, .24); k.ink('#d9d6cd', T.paint, K.metal).box(0, y2 + .02, dep - .012, A + .04, .05, .04, .01); for (const s of [-1, 1]) for (const t of m > 3 ? [.92, .3] : [.8]) k.bar([s * A / 2 * t, y1 - .06, .16], [s * A / 2 * t - s * .28, (y1 + y2) / 2 - .09, dep * .52], .02, 6).bar([s * A / 2 * t - s * .28, (y1 + y2) / 2 - .09, dep * .52], [s * A / 2 * t, y2, dep - .03], .018, 6);
        if (text) word(0, y2 - .125, dep + .012, .15, A * .8, ink); if (rnd() < .5) for (let i = 0; i < A / .8; i++) k.ink('#ffd9a0', 4, K.lamp).ball((i + .5) * .8 - A / 2, y2 - .02 - .02 * (i % 2), dep - .15, .028, 6); };
      let poles = [];
      if (st === 1) {                                      // the glazed white frames along the quai du Port
        lid(w / 2, .05, d + .13, 3.04, 2.64); const F = frame, h1 = 2.95, h2 = 2.55, m = Math.max(2, Math.round(w / 2.9)); k.ink(F, T.paint, K.metal); for (let i = 0; i <= m; i++) { const u = (i / m - .5) * (w - .12); for (const v of [d - .1, ...(d > 5 ? [d * .5] : [])]) { const h = h1 + (h2 - h1) * v / d; k.box(u, Y(u, v) - lift, v, .085, h - Y(u, v), .085, .008); poles.push([u, v]); } k.push().move(u, h1 - .04, .06).tip(Math.atan2(h1 - h2, d - .16)).box(0, 0, (d - .1) / 2, .06, .10, d - .1).pop(); }
        k.box(0, h2 - .02, d - .1, w, .16, .10, .012).box(0, h1 - .03, .06, w, .12, .09); k.ink(shade === 'cream' ? '#ece6d6' : '#f1f0ec', T.canvas, K.cloth).sheet((u, v) => [(u - .5) * w, h1 + .09 + (h2 - h1) * (1 - v) - .03 * Math.abs(Math.sin(u * m * Math.PI)) * Math.sin(Math.PI * v), .05 + (d + .08) * (1 - v)], m * 4, 4, w, d);
        k.ink(CLOTH[main], T.canvas, K.cloth).sheet((u, v) => [(u - .5) * w, h2 + .13 - v * .34, d + .04 + .004 * Math.sin(u * 40)], 12, 1, w, .34); word(0, h2 - .16, d + .05, .24, w * .8, ink);
        const gap = rnd() < .5 ? -1 : 1, open = 1.5; if (n % 3) { k.ink('#eceae3', T.paint); const u0 = gap > 0 ? -w / 2 : -w / 2 + open, u1 = u0 + w - open, c1 = Math.floor((u1 - u0) / .125); for (const h of [.22, .72]) k.box((u0 + u1) / 2, Y((u0 + u1) / 2, d) + h, d - .02, u1 - u0, .055, .02); for (let i = 0; i <= c1; i++) { const u = u0 + .04 + i * .125, y = Y(u, d); k.box(u, y + .05, d + .004, .07, .80, .018).push().move(u, y + .85, d + .004).roll(Math.PI / 4).box(0, -.025, 0, .049, .049, .018).pop(); } }
        else { const u0 = gap > 0 ? -w / 2 : -w / 2 + open; for (let u = u0 + .6; u < u0 + w - open - .3; u += 1.24) { const y = Y(u, d); k.ink(['#e9e7e0', '#5a3a28'][n % 2], n % 2 ? T.oak : T.plastic).along('x').box(u, y, d - .08, 1.12, .48, .40, .02).ink('#ffffff', T.earth).box(u, y + .43, d - .08, 1.04, .055, .32); for (const o of [-.32, 0, .32]) plant(n % 2, ...at3(at(u + o, d - .08), y0 + y + .46), .42, .45); } }
        for (const s of [1, -1]) if (rnd() < .6) { g.ink('#ffffff', 0, K.glass).box(s * (w / 2 - .06), .1, d / 2 + .2, .008, 2.1, d - .7); k.ink(F, T.paint, K.metal).box(s * (w / 2 - .06), .06, d / 2 + .2, .05, .05, d - .7).box(s * (w / 2 - .06), 1.05, d / 2 + .2, .04, .04, d - .7); }
        if (n % 3) for (let u = -w / 2 + .5; u < w / 2 - .3; u += .55 + rnd() * .5) if ((gap > 0 ? u < w / 2 - open - .2 : u > -w / 2 + open + .2) && rnd() < .7) { const s = .30 + rnd() * .16, y = Y(u, d + .28), p = at(u, d + .28); k.ink(pick(['#3a3b3c', '#a5552f', '#e4e1d8']), T.plastic).push().move(u, y, d + .28).lathe([[.10, 0], [.155, .24], [.165, .26], [.15, .26], [.14, .23], [0, .23]], 12).pop(); plant(rnd() * 3 | 0, p[0], y0 + y + .23, p[1], s * 1.3, s * 1.5); }
      } else {
        const deep = d > 5.2 ? 2.3 : d > 3.4 ? (n % 3 ? Math.min(3, d * .72) : .55) : Math.min(d * .85, 2.4), rowsN = d - deep > 2.5 ? Math.max(1, Math.round((d - deep) / 3.05)) : 0; awn(deep, 3.02, 3.02 - .20 * deep - .06, CLOTH[main], deep > 1);
        if (rowsN && (st === 0 || d > 3.4)) { const nu = Math.max(1, Math.round(w / 3.05)), sx = Math.min(1, w / nu / 3.0), sz = Math.min(1, (d - deep) / rowsN / 3.0); for (let i = 0; i < nu; i++) for (let j = 0; j < rowsN; j++) { const u = (i + .5) / nu * w - w / 2, v = deep + (j + .5) * (d - deep) / rowsN; poles.push([u, v]); } poles.s = [sx, sz]; }
        if (d > 2.7) { const gap = rnd() < .5 ? -1 : 1, open = Math.min(1.7, w * .4), kd = rnd() * 3 | 0, wood = n % 2, u0 = gap > 0 ? -w / 2 : -w / 2 + open; for (let u = u0 + .6; u < u0 + w - open - .4; u += 1.24) { const y = Y(u, d - .22); k.ink(['#2f3133', '#7b5535', '#5b3a2a'][n % 3], n % 3 ? T.oak : T.paint).along('x').box(u, y, d - .22, 1.14, .46, .38, .012).ink('#ffffff', T.earth).box(u, y + .42, d - .22, 1.06, .045, .30); for (const o of [-.36, -.02, .34]) { const p = at(u + o, d - .22); plant(rnd() < .8 ? kd : 2, p[0], y0 + y + .44, p[1], .40 + rnd() * .14, .42 + rnd() * .22); } } }
        if (st === 0 && rnd() < .55) for (const s of [1, -1]) { const m = Math.max(1, Math.floor((d - .8) / 1.25)), l = (d - .9) / m; for (let j = 0; j < m; j++) { const v = .35 + (j + .5) * l, y = Y(s * w / 2, v), X = s * (w / 2 - .04); k.ink(frame, T.paint, K.metal).box(X, y, v - l / 2 + .03, .05, 1.42, .05, .006).box(X, y, v + l / 2 - .03, .05, 1.42, .05, .006).box(X, y + .06, v, .035, .42, l - .1).box(X, y + 1.38, v, .04, .04, l - .06); g.ink('#ffffff', 0, K.glass).box(X, y + .50, v, .008, .88, l - .1); } }
      }
      k.pop(); g.pop();
      // tables and chairs
      const tk = bar ? pick(['wood', 'marble']) : quick ? 'wood' : pick(['marble', 'cloth', 'cloth', 'wood']), ck = bar ? pick(['folding', 'armchair', 'bistro']) : quick ? 'folding' : pick(['bistro', 'bistro', 'armchair', 'folding']), cc = ck === 'folding' ? pick(['#a8322a', '#2f5d50', '#d8d4c8', '#33383c', '#c99a2e'].map(C)) : ck === 'armchair' ? C(pick(['#6b5a48', '#3a3634', '#8d8578'])) : C(pick(['#7c1f24', '#22443a', '#1f3353', '#2a2422'])), tc = tk === 'cloth' ? C(pick(['#a01f26', '#a01f26', '#274b74', '#3c6a4a'])) : tk === 'wood' ? C(pick(['#ffffff', '#8a6a50', '#d9c2a0'])) : WHITE;
      const nu = Math.max(1, Math.floor((w - .15) / 1.92)), pu = (w - .15) / nu, v0 = .82, v1 = d - (st === 1 ? .62 : d > 2.7 ? .95 : .5), nv = Math.max(1, Math.floor((v1 - v0) / 1.28) + 1), pv = nv > 1 ? (v1 - v0) / (nv - 1) : 0; const spots = [];
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { if (rnd() < .07) continue; const u = (i + .5) * pu - w / 2 + .075 + (rnd() - .5) * .08, v = Math.max(v0, Math.min(v1, v0 + j * pv + (rnd() - .5) * .08)); if (st === 1 && poles.some(p => Math.hypot(p[0] - u, p[1] - v) < .5 || Math.abs(Math.abs(p[0] - u) - .64) < .3 && Math.abs(p[1] - v) < .3)) continue; spots.push([u, v]); }
      if (poles.s) for (const [u, v] of poles) { let b = null; for (let o = 0; o < 9 && !b; o++) for (const e of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const U = u + e[0] * o * .14, V = v + e[1] * o * .14; if (spots.every(([p, q]) => Math.hypot(p - U, q - V) > .46 && Math.min(Math.hypot(p + .64 - U, q - V), Math.hypot(p - .64 - U, q - V)) > .34)) { b = [U, V]; break; } } if (!b) { spots.splice(spots.reduce((m, q, i) => Math.hypot(q[0] - u, q[1] - v) < Math.hypot(spots[m][0] - u, spots[m][1] - v) ? i : m, 0), 1); b = [u, v]; } const r = row(...at(...b), a, cols[shade], 0, 1); r[1] += lift; r[6] = poles.s[0]; r[8] = poles.s[1]; parasols.push(r); }
      for (const [u, v] of spots) { const p = at(u, v), b = a + (rnd() - .5) * .10, y = G(...p) + lift, id = api.tables.length, set = rnd() < .66 ? bar || quick ? 1 + (rnd() * 2 | 0) : rnd() * 4 | 0 : -1; api.tables.push({ x: p[0], y, z: p[1], a: b, top: .75, set }); tab[tk].push([p[0], y, p[1], b, tc, 0, 1, 1, 1]); if (set >= 0) sets[set].push([p[0], y + .75, p[1], b + (rnd() < .5 ? Math.PI : 0), WHITE, 0, 1, 1, 1]);
        for (const s of [1, -1]) { const X = p[0] + Math.cos(b) * .64 * s, Z = p[1] - Math.sin(b) * .64 * s, h = (s > 0 ? b + Math.PI : b) + (rnd() - .5) * .16; api.seats.push({ x: X, y: G(X, Z) + lift, z: Z, a: h, table: id }); chr[ck].push([X, G(X, Z) + lift, Z, h, cc, 0, 1, 1, 1]); } }
      if (d > 2.2 && rnd() < .75) { const p = at((rnd() < .5 ? -1 : 1) * (w / 2 - .45), d + .12); if (planAt('r', ...p) > .65) slates.push(row(...p, a + (rnd() - .5) * .5, WHITE, 2 * (rnd() * 4 | 0))); }
    }
    for (const [k, g] of cells.values()) for (const [s, m, i] of [[k, flat[0], 0], [g, flat[1], 1]]) { if (s.empty) continue; yield; const M = new THREE.Mesh(s.geometry(true), m); M.matrixAutoUpdate = false; if (i) M.renderOrder = 5; else shadows.add(M); scene.add(M); blocks.push([M, i ? 160 : 1100]); }
    for (const k in tab) { yield; herd(k, tab[k], [15, 55, 210]); } for (const k in chr) { yield; herd(k, chr[k], [13, 42, 190]); } for (const [i, r] of sets.entries()) { yield; herd((k, g, q) => SETS[i](k, g, q ? 1 : 0), r, [9, 38], false); } yield; herd('slate', slates, [16, 55, 200]);
  }
  const at3 = ([x, z], y) => [x, y, z];

  // iron in the ground: covers, gratings, plates, studded strips at the crossings
  function irons() {
    const p = [], u = [], ix = [], put = (x, z, a, l, w, kind) => { const c = Math.cos(a), s = -Math.sin(a), road = planAt('r', x, z) < 0, b = p.length / 3; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const X = x + (c * i * l - s * j * w) / 2, Z = z + (s * i * l + c * j * w) / 2; if (planAt('r', X, Z) < 0 !== road) return; p.push(X, top(X, Z) - (road ? KERB : 0) + .009, Z); u.push(i * l / 2, j * w / 2, kind, l, w); } ix.push(b, b + 2, b + 1, b, b + 3, b + 2); };
    for (const [x, z, a] of data.grate) put(x, z, a, .62, .56, 0); for (const [x, z, a] of data.hole) put(x, z, a, .84, .84, 1); for (const [x, z, a, l, w] of data.plate) put(x, z, a, l, w, 2); for (const [x, z, a] of data.tact) { const n = [Math.sin(a), Math.cos(a)], s = planAt('r', x + n[0] * .3, z + n[1] * .3) > planAt('r', x, z) ? 1 : -1; put(x + n[0] * .52 * s, z + n[1] * .52 * s, a, 3.4, .58, 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const I = new THREE.InterleavedBuffer(new Float32Array(u), 5); g.setAttribute('aU', new THREE.InterleavedBufferAttribute(I, 3, 0)); g.setAttribute('aL', new THREE.InterleavedBufferAttribute(I, 2, 3)); g.setIndex(ix); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, makeMaterial({ uniforms: PLAN, side: THREE.DoubleSide, alphaToCoverage: true, vs: 'in vec3 aU; in vec2 aL; out vec3 vW; out vec3 vU; out vec2 vL; void main(){ vec4 w = vec4(position, 1.); vW = w.xyz; vU = aU; vL = aL; gl_Position = projectionMatrix*viewMatrix*w; }', fs: PAVE + `in vec3 vW; in vec3 vU; in vec2 vL; out vec4 o;
      float H(vec2 p, int k, vec2 l){ vec2 e = l*.5 - abs(p); float d = min(e.x, e.y);
        if (k == 0){ if (d < .045) return d < .006 ? -.5 : 1.; vec2 q = vec2(p.x/.105 + .5*mod(floor(p.y/.036), 2.), p.y/.036); vec2 f = abs(fract(q) - .5); return f.x < .40 && f.y < .30 ? -1. : .9; }
        if (k == 1){ float r = length(p); if (r > .415) return -2.; if (r > .36) return r > .405 || r < .368 ? -.4 : 1.; vec2 q = fract(p*mat2(.707, .707, -.707, .707)/.052) - .5; return max(abs(q.x), abs(q.y)) < .33 ? 1. : .35; }
        if (k == 2){ if (d < .028) return d < .005 || d > .023 ? -.4 : 1.; vec2 q = p/.034, i = floor(q), f = fract(q) - .5; float s = mod(i.x + i.y, 2.) < .5 ? 1. : -1.; f = mat2(.707, .707*s, -.707*s, .707)*f; return abs(f.x) < .42 && abs(f.y) < .13 ? 1. : .45; }
        vec2 q = p/.0725; q.x += .5*mod(floor(q.y), 2.); float r = length(fract(q) - .5); return r < .19 ? 1. : r < .28 ? .7 : .3; }
      void main(){ int k = int(vU.z + .5); vec2 p = vU.xy; float px = max(length(dFdx(p)), length(dFdy(p))), h = 0., e = max(px*.33, .0015); vec2 g = vec2(0.); for (int i = 0; i < 4; i++){ vec2 q = p + (vec2(i & 1, i >> 1) - .5)*e; float v = H(q, k, vL); h += v*.25; g += (vec2(i & 1, i >> 1) - .5)*v; } float far_ = smoothstep(.012, .035, px); if (h < -1.4) discard;
        h = mix(h, k == 0 ? .1 : .7, far_); vec4 n1 = texture(uNoise, vW.xz*.7), n2 = texture(uNoise, vW.xz*5.); vec3 a = k == 3 ? vec3(.085, .080, .085) : mix(vec3(.105, .098, .09), vec3(.13, .085, .055), smoothstep(.55, .8, n1.r)*.7); a *= .75 + .5*n2.g; a = mix(vec3(.010, .009, .008), a, smoothstep(-.7, .5, h)); a = mix(a, a*1.45, smoothstep(.8, 1., h)*(1. - far_)*(k == 3 ? .3 : 1.)); if (h > .2 && h < .6) a = mix(a, vec3(.10, .09, .075), .5);
        float c = cos(0.), rough = k == 3 ? .85 : mix(.75, .38, smoothstep(.6, 1., h)); vec2 d1 = normalize(dFdx(vW.xz)*1. + 1e-6); mat2 J = mat2(dFdx(p), dFdy(p)); vec2 w = vec2(0.); float det = J[0][0]*J[1][1] - J[1][0]*J[0][1]; if (abs(det) > 1e-12){ mat2 W = mat2(dFdx(vW.xz), dFdy(vW.xz)); w = W*(inverse(J)*(-g*(1. - far_)*.55)); }
        vec3 n = normalize(vec3(w.x, 1., w.y)); float sh = shadow(vW, n); o = vec4(haze(pbr(a, rough, k == 3 ? 0. : .35, n, vW, sh, .95) + a*lamps(vW.xz, 0.), vW), 1.); }` })); m.matrixAutoUpdate = false; scene.add(m);
  }
  // paint on the road: worn thermoplastic, thin over the joints of the setts
  function marks() {
    const p = [], ix = []; const quad = (x, z, a, l, w, poly) => { const c = Math.cos(a), s = -Math.sin(a), at = (u, v) => [x + c * u - s * v, z + s * u + c * v]; if (planAt('r', x, z) > -.25) return; const n = Math.max(1, Math.ceil(l / 1.6)), b = p.length / 3;
      for (let i = 0; i <= n; i++) for (const v of [-w / 2, w / 2]) { const [X, Z] = at(l * (i / n - .5), v * (poly ? poly(i / n) : 1)); p.push(X, top(X, Z) - KERB + .012, Z); } for (let i = 0; i < n; i++) { const k = b + i * 2; ix.push(k, k + 3, k + 2, k, k + 1, k + 3); } };
    for (const [x, z, a, w] of data.cross) for (let o = -w / 2 + .45; o < w / 2 - .2; o += 1) quad(x + Math.sin(a) * o, z + Math.cos(a) * o, a, 3.4, .5); for (const [x, z, a] of data.dash) quad(x, z, a, 2.4, .13); for (const [x, z, a] of data.line) quad(x, z, a, 3.02, .14);
    for (const [x, z, a] of data.arrow) { const c = Math.cos(a), s = -Math.sin(a); quad(x - c * .9, z - s * .9, a, 2.4, .17); quad(x + c * 1.15, z + s * 1.15, a, 1.7, .85, t => 1 - t + .01); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, makeMaterial({ uniforms: PLAN, vs: 'out vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }', alphaToCoverage: true, fs: PAVE + `in vec3 vW; out vec4 o; void main(){ gX = dFdx(vW.xz); gY = dFdy(vW.xz); float px = max(length(gX), length(gY)), ao; vec4 pl = texture(uPlan, (vW.xz - uBox.xy)/uBox.zw)*255.; pl = vec4((pl.rg - 128.)/40., pl.b/40., pl.a/100.); if (pl.r > -.05) discard;
      Mat m = paved(vW.xz, pl, true, 0., 0., px, ao); float hump = exp(-pow((pl.a - .80)/.3, 2.)), bare = texture(uNoise, vW.xz*.23).g*.55 + texture(uNoise, vW.xz*1.7).g*.45, grit = texture(uNoise, vW.xz*6.).a; float cover = smoothstep(.20, .42, bare - .10*hump + .10*(grit - .5)); float joint = smoothstep(.80, .88, m.r + .12*hump); cover *= 1. - .75*joint*step(.5, hump*.2 + bare);
      vec3 pt = vec3(.60, .585, .55)*(.66 + .42*bare)*(1. - .28*hump); vec3 a = mix(m.a, pt, cover); vec3 n = normalize(vec3(m.n.x, 1., m.n.y)*vec3(1. - .5*cover, 1., 1. - .5*cover)); float sh = shadow(vW, n); o = vec4(haze(pbr(a, clamp(mix(m.r, .55, cover), .2, 1.), 0., n, vW, sh, ao) + a*lamps(vW.xz, 0.), vW), smoothstep(.02, .10, cover)); }` })); m.matrixAutoUpdate = false; scene.add(m);
  }
  const ready = () => { for (let x = -420; x <= 860; x += 160) for (let z = -1060; z <= -230; z += 160) { const t = world.tile(x, z); if (t && t.land && !t.H) return false; } return true; };
  let turn = 0; const mid = new THREE.Vector3();
  function update(eye, dt) {
    if (!built) { if (!tried) { if (!data || !ready()) return; tried = slices(build(), 12); } if (!tried()) return; }
    for (let i = 0, n = 0; i < herds.length && n < 5; i++) { const h = herds[turn = (turn + 1) % herds.length]; if (h.eye === V0 || h.eye.x === 1e9 || h.moved(eye)) { h.update(eye); if (h.fresh) n++; h.fresh = true; } }
    if (!(update.n = (update.n || 0) + 1 & 15) || !update.on) { update.on = true; for (const m of stones) { const s = m.geometry.boundingSphere; m.visible = mid.copy(s.center).distanceTo(eye) - s.radius < 190; } for (const [m, d] of blocks) { const s = m.geometry.boundingSphere; m.visible = mid.copy(s.center).distanceTo(eye) - s.radius < d; } }
  }
  return api;
}

/** Kerb stones, modelled: [style, x, z, x, z ...] with the pavement to the left of the walk. */
function* kerbs(scene, list, top) {
  const PRO = [[[0, -.14], [0, -.03], [.012, -.004], [.032, .007], [.18, .007], [.18, -.02]], [[0, -.14], [0, -.022], [.008, 0], [.022, .007], [.365, .007], [.365, -.02]]], cells = new Map(), mat = kerbMaterial(), out = [];
  for (const l of list) { yield;
    const st = l[0], pr = PRO[st], n = (l.length - 1) / 2, X = i => l[1 + i * 2], Z = i => l[2 + i * 2], loop = Math.hypot(X(0) - X(n - 1), Z(0) - Z(n - 1)) < .05; let run = 0; const row = [];
    for (let i = 0; i < n; i++) { const a = i ? i - 1 : loop ? n - 2 : 0, b = i < n - 1 ? i + 1 : loop ? 1 : n - 1, u = [X(i) - X(a), Z(i) - Z(a)], v = [X(b) - X(i), Z(b) - Z(i)], q = (w) => { const h = Math.hypot(...w) || 1; return [w[0] / h, w[1] / h]; }; let d = q(u), e = q(v); if (!i && !loop) d = e; if (i === n - 1 && !loop) e = d; const t = q([d[0] + e[0], d[1] + e[1]]), k = 1 / Math.max(.5, t[0] * e[0] + t[1] * e[1]); if (i) run += Math.hypot(...u); row.push({ x: X(i), z: Z(i), t, k, run, y: top(X(i), Z(i)) }); }
    for (let i = 0; i < n - 1; i++) { const A = row[i], B = row[i + 1], key = Math.floor(A.x / 96) + ',' + Math.floor(A.z / 96); let c = cells.get(key); if (!c) cells.set(key, c = { p: [], n: [], k: [], d: [], x: [] });
      for (let j = 0; j < pr.length - 1; j++) { const [o0, y0] = pr[j], [o1, y1] = pr[j + 1], h = Math.hypot(o1 - o0, y1 - y0), no = -(y1 - y0) / h, ny = (o1 - o0) / h, b = c.p.length / 3;
        for (const R of [A, B]) for (const [o, y] of [pr[j], pr[j + 1]]) { const nx = -R.t[1], nz = R.t[0]; c.p.push(R.x + nx * o * R.k, R.y + y, R.z + nz * o * R.k); c.n.push(nx * no, ny, nz * no); c.k.push(R.run, o - Math.min(0, y) * 1, st); c.d.push(R.t[0], R.t[1]); } c.x.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } } }
  for (const [key, c] of cells) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(c.n, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(c.k, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(c.d, 2)); g.setIndex(c.x); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.material.side = THREE.DoubleSide; scene.add(m); out.push(m); }
  return out;
}
