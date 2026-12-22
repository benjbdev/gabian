// The vehicles of the city: who drives where comes from vehicletraffic.js, what they look like from vehiclemodel.js. Here they are chosen, parked, posed and drawn.
import * as THREE from 'three';
import { makeMaterial, U } from './shading.js';
import { loadFleet, Batch, ROW } from './vehiclemodel.js';
import { makeRoads, makeDrivers, blocked, touch, light } from './vehicletraffic.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { slices } from './stream.js';
let seed = 177; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, { hypot, sin, cos, atan2, abs, min, max, PI, exp } = Math;
const by = (l, k) => { let r = rnd() * l.reduce((a, q) => a + q[k], 0); for (const q of l) if ((r -= q[k]) <= 0) return q; return l[0]; };
// red, green, blue (linear), flakes, share: what French streets show, mostly white, grey and black
const PAINT = [[.60, .60, .585, 0, 20], [.40, .41, .42, .48, 12], [.17, .178, .185, .5, 14], [.055, .058, .062, .5, 10], [.016, .016, .018, .4, 13], [.012, .030, .095, .45, 7], [.035, .10, .23, .4, 4], [.24, .008, .010, 0, 5], [.11, .007, .012, .4, 3], [.34, .29, .215, .45, 4], [.11, .13, .11, .3, 2], [.42, .17, .014, 0, 1], [.24, .33, .35, .3, 3], [.06, .04, .03, .45, 2]].map(c => ({ c, n: c[4] }));
// name, share in traffic, share among the parked, livery: 2 police, 3 taxi, 4 to 7 lettered vans, 8 the town bus
const FLEET = [['mini', 15, 18], ['city', 11, 15], ['hatch', 11, 13], ['estate', 8, 11], ['duster', 8, 9], ['tucson', 8, 8], ['country', 7, 8], ['partner', 7, 7], ['ducato', 6, 5], ['estate', 4, 0, 3], ['duster', 1.6, 0, 2], ['scooter', 9, 0], ['classic', 4, 0], ['courier', 4, 0], ['bus', 3.6, 0, 8]];
const N = 320, R = 560, LOD0 = 17, LOD1 = 62, CAST = 170, CAPS = [18, 110, 420];

export function makeVehicles(scene, world, shadows, city, street) {
  const api = { cars: [], parked: [], people: null, stainCar, update, ready: false, get overlaps() { return D ? [D.clashes(), D.against()] : null; } }; let F = null, D = null, roads = null, lamp = null, posts = null, turn = 0, begun = null;
  const G = (x, z) => max(.6, world.ground(x, z)), draw = new Map(), frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere();
  loadFleet().then(f => { F = f; }, e => console.error('vehicles', e));
  /** What a vehicle looks like, fixed when it first appears. */
  function dress(c, name, liv = 0) {
    const K = F[name], P = by(PAINT, 'n').c, van = name === 'ducato' || name === 'partner'; c.kind = K; c.name = name; c.len = K.len; c.top = K.hei; c.row = new Float32Array(ROW); let col = P, l = liv; if (van && rnd() < .72) { col = PAINT[0].c; if (name === 'ducato' && rnd() < .55) l = 4 + (rnd() * 4 | 0); } if (liv === 2 || liv === 8) col = PAINT[0].c; if (liv === 3) col = rnd() < .6 ? PAINT[4].c : PAINT[1].c;
    if (name === 'classic') col = [[.26, .009, .011, 0], [.27, .40, .34, 0], [.56, .52, .40, 0], [.03, .09, .21, 0]][rnd() * 4 | 0]; c.col = new THREE.Color(col[0], col[1], col[2]); c.row.set([col[0], col[1], col[2], l + col[3]], 8); c.row.set([rnd(), rnd() * 96 | 0, liv === 2 || liv === 8 ? .18 : .15 + rnd() * rnd() * .8, 0], 16); c.sp = 0; return c; }
  /** The road's height and slope under a vehicle. */
  function rest(c) { const h = c.len * .32, w = c.kind.wid * .38, C = cos(c.a), S = sin(c.a), f = G(c.x + C * h, c.z - S * h), b = G(c.x - C * h, c.z + S * h), r = G(c.x + S * w, c.z + C * w), l = G(c.x - S * w, c.z - C * w); return [(f + b) / 2 * .5 + (l + r) / 4, max(-.3, min(.3, atan2(f - b, 2 * h))), max(-.16, min(.16, atan2(l - r, 2 * w)))]; }
  // ---------------------------------------------------------------- parked
  function* park() {
    const d = street.data, box = c => ({ x: c.x, z: c.z, a: c.a, hl: c.len / 2, hw: .92, c }); let list = [];
    d.park.forEach(([x, z, a], i) => { if (roads.gone.has(i)) return; const [name, , , liv] = by(FLEET.filter(f => f[2]), 2), flip = roads.nearest(x, z)?.e.way ? 0 : rnd() < .12 ? PI : 0, c = dress({}, name, liv), s = (rnd() - .5) * .5, o = (rnd() - .5) * .16; Object.assign(c, { x: x + cos(a) * s + sin(a) * o, z: z - sin(a) * s + cos(a) * o, a: a + flip + (rnd() - .5) * .055, v: 0, parked: true }); c.row[13] = rnd() < .4 ? (rnd() - .5) * .7 : 0; list.push(c); });
    yield; let b = list.map(box); const bad = blocked(roads, b, 215, -650, 1200); b = b.filter(q => !bad.has(q)); yield;
    b = b.filter((q, i) => !b.some((p, j) => j < i && !p.off && abs(p.x - q.x) < 8 && abs(p.z - q.z) < 8 && touch(p, q, .12) && (q.off = true)));     // no two in one place
    list = []; for (const q of b) { const c = q.c; if (c.name === 'mini' && rnd() < .3) { for (const o of [-1.5, -.5, .5, 1.5]) if (rnd() < .85) { const m = dress({}, rnd() < .7 ? 'scooter' : 'classic'); Object.assign(m, { x: c.x + cos(c.a) * o * .95, z: c.z - sin(c.a) * o * .95, a: c.a + PI / 2 + (rnd() - .5) * .16, v: 0, parked: true, stand: true }); m.row[13] = .38; list.push(m); } } else list.push(c); }
    for (const c of list) settle(c); api.parked = list; return list.map(box).map((q, i) => { if (list[i].stand) q.hw = .4; return q; });
  }
  function settle(c) { const [y, p, r] = rest(c); c.y = y; c.row.set([c.x, y, c.z, c.a, p, c.stand ? -.13 : r, 0, 0]); }
  // ---------------------------------------------------------------- driving
  const KN = FLEET.map(([name, share, , liv]) => ({ name, share, liv }));
  function* begin() {
    const r = yield* makeRoads(city.sec, street.data.park, street.data.cross); yield; roads = r; const still = yield* park(); yield; const two = new Set(['scooter', 'classic', 'courier']);
    D = makeDrivers(roads, KN.filter(k => k.share).map(k => { const K = F[k.name]; return { ...k, len: K.len, hw: k.name === 'bus' ? 1.3 : two.has(k.name) ? .36 : k.name === 'ducato' ? 1.02 : .93, two: two.has(k.name), big: k.name === 'bus', wheel: K.wheel }; }), still, rnd); api.cars = D.cars; yield; for (const _ of ahead()) yield; posts = signals(scene, shadows, roads, G); api.signals = posts.list; lamp = headlights(scene); api.roads = roads; api.ready = true;
  }
  const people = () => api.people || window.M?.people; let walker = null;
  /** Is anyone on this crossing, or within r of this spot? Remembered for a moment. */
  function folk(q) {
    if (walker && hypot(walker.x - q.x, walker.z - q.z) < (q.r || 2.6)) return true; const P = people(); if (!P?.near) return false; if (q.r) { let hit = false; P.near(q.x, q.z, q.r, () => { hit = true; }); return hit; }
    const t = U.uTime.value; if (q.t !== undefined && t - q.t < .3 && t >= q.t) return q.full; q.t = t; q.full = false; const C = cos(q.a), S = sin(q.a); P.near(q.x, q.z, q.w / 2 + 1.6, o => { const dx = o.x - q.x, dz = o.z - q.z; if (abs(dx * C - dz * S) < 2 && abs(dx * S + dz * C) < q.w / 2 + .25) q.full = true; }); return q.full;
  }
  const seen = (x, z, y, r) => { ball.center.set(x, y, z); ball.radius = r; return frustum.intersectsSphere(ball); };
  function pose(c, eye, dt) {
    if (!c.kind) dress(c, c.K.name, c.K.liv); const d = hypot(c.x - eye.x, c.z - eye.z), r = c.row, K = c.K, k = c.fresh ? 1 : 1 - exp(-dt * 9); if (c.fresh) { c.py = c.pp = c.pr = c.ba = c.br = 0; }
    if (d < 300 || c.fresh) { const [y, p, q] = rest(c); c.py += (y - c.py) * (c.fresh ? 1 : 1 - exp(-dt * 14)); c.pp += (p - c.pp) * k; c.pr += (q - c.pr) * k; } else c.py += (G(c.x, c.z) - c.py) * k; c.y = c.py; c.fresh = false;
    // the body nods when braking and leans out of a bend; two wheels lean in
    const g = c.v * (c.yaw || 0), s = 1 - exp(-dt * 6); c.ba += (max(-.034, min(.022, c.acc * .0062)) - c.ba) * s; c.br += ((K.two ? -atan2(g, 9.8) : max(-.03, min(.03, g * .007))) - c.br) * s;
    r[0] = c.x; r[1] = c.y; r[2] = c.z; r[3] = c.a; r[4] = c.pp; r[5] = K.two ? c.br : c.pr; r[6] = K.two ? 0 : c.ba; r[7] = K.two ? 0 : c.br; r[12] = c.spin % 6.2831853; c.ste = (c.ste || 0) + ((c.steer || 0) - (c.ste || 0)) * min(1, dt * 10); r[13] = c.ste; r[14] = c.brake; r[15] = K.liv === 2 && c.seed < .35 ? 3 : c.blink ? -c.blink : 0; r[19] = 1; }
  // ---------------------------------------------------------------- drawing
  const batch = (n, l, cast) => { const k = n + l + (cast ? 's' : ''); let b = draw.get(k); if (!b) draw.set(k, b = new Batch(scene, shadows, F[n], l, CAPS[l], cast)); return b; }, ahead = function* () { for (const n of new Set(FLEET.map(f => f[0]))) for (const [l, c] of [[0], [1], [2], [1, true], [2, true]]) { batch(n, l, !!c); yield; } };      // all made at the start, so that no car brings a shader with it
  function show(c, eye) {
    const dx = c.x - eye.x, dy = c.y - eye.y, dz = c.z - eye.z, d = hypot(dx, dy, dz); if (d < CAST) batch(c.name, d < 26 ? 1 : 2, true).add(c.row); if (d > 1500 || !seen(c.x, c.z, c.y + 1, c.len * .5 + 1.5)) return;
    const big = c.len > 9 ? 1.5 : c.len < 2.6 ? .8 : 1, near = d / big; let l = near < LOD0 ? 0 : near < LOD1 ? 1 : 2; while (l < 2 && batch(c.name, l, false).n >= CAPS[l]) l++; batch(c.name, l, false).add(c.row); if (lamp && c.K && U.uNight.value > .05 && d < 160 && c.K.name !== 'courier') lamp.add(c); }
  function update(eye, dt) {
    if (!F) return; if (!lamp) { if (!street.built || !street.data) return; begun ||= slices(begin(), 12); if (!begun()) return; }
    const cam = window.M?.cam; if (cam) { cam.updateMatrixWorld(); pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(pv, cam.coordinateSystem, cam.reversedDepth); }
    if (world.tile(eye.x, eye.z)?.H || eye.y > 50) { walker = eye.y - G(eye.x, eye.z) < 2.6 ? eye : null; D.step(min(dt, .1), eye, { n: N, R, folk, hidden: (x, z) => { const d = hypot(x - eye.x, z - eye.z, eye.y); return d > 330 || d > 60 && !seen(x, z, G(x, z) + 1, 6); } }); for (const c of D.cars) if (c.on) pose(c, eye, dt); }
    for (let i = 0; i < 6 && api.parked.length; i++) settle(api.parked[turn = (turn + 1) % api.parked.length]);                   // finer ground may have arrived since
    if (eye.y < 900) { for (const c of D.cars) if (c.on && c.row) show(c, eye); for (const c of api.parked) show(c, eye); } for (const b of draw.values()) b.done(); lamp.done(); posts.update(D.time, eye);
  }
  /** Leaves a dropping on a vehicle: at a place in the world if given, else somewhere on its roof or bonnet. */
  function stainCar(c, where = null) {
    if (!c?.row) return; const K = c.kind; let x, y, z; if (where) { const dx = where.x - c.x, dz = where.z - c.z; x = dx * cos(c.a) - dz * sin(c.a); z = dx * sin(c.a) + dz * cos(c.a); } else { x = (rnd() - .45) * c.len * .7; z = (rnd() - .5) * K.wid * .6; }
    x = max(-c.len * .47, min(c.len * .47, x)); z = max(-K.wid * .42, min(K.wid * .42, z)); y = K.topAt(x, z) || K.hei * .6; if (where?.y !== undefined && where.y - c.y < y - .25) { y = max(.35, where.y - c.y); } const o = 20 + (c.sp++ % 2) * 4; c.row.set([x, y, z, .15 + rnd() * .05], o); }
  return api;
}
/** Headlights on the road at night: two overlapping fans of light laid just over the asphalt. */
function headlights(scene) {
  const cap = 90, a = new Float32Array(cap * 8), b = new THREE.InstancedInterleavedBuffer(a, 8, 1), g = new THREE.InstancedBufferGeometry(); let n = 0; b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, 1, 0, -1, 1, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 2, 1, 0, 3, 2]); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(b, 4, 4)); g.instanceCount = 0;
  const m = new THREE.Mesh(g, makeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vs: `in vec4 iA, iB; out vec2 vQ; flat out float vT; out vec3 vW; void main(){ vec2 q = vec2(position.x*17., position.z*5.5); vQ = q; vT = iB.z; float c = cos(iA.w), s = sin(iA.w); vec2 p = vec2(iB.x + q.x, q.y); vec3 w = iA.xyz + vec3(c*p.x + s*p.y, sin(iB.y)*p.x + .06, -s*p.x + c*p.y); vW = w; vec4 v = viewMatrix*vec4(w, 1.); v.xyz *= .992; gl_Position = projectionMatrix*v; }`,
    fs: `in vec2 vQ; flat in float vT; in vec3 vW; out vec4 o; void main(){ float l = 0.; for (int i = 0; i < 2; i++){ float z = vQ.y - (vT > .5 ? 0. : i == 0 ? -.62 : .62), w = .35 + vQ.x*.21; l += exp(-z*z/(w*w))*(vT > .5 ? .5 : 1.); } l *= smoothstep(0., 1.6, vQ.x)*smoothstep(17., 6., vQ.x)/(1. + vQ.x*vQ.x*.035)*smoothstep(5.5, 3.5, abs(vQ.y)); o = vec4(vec3(1., .90, .74)*.085*l*uNight*(.8 + .4*texture(uNoise, vW.xz*.7).r), 0.); }` }));
  m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 4; scene.add(m);
  return { add(c) { if (n < cap) a.set([c.x, c.y, c.z, c.a, c.len / 2 - .1, c.pp || 0, c.K.two ? 1 : 0, 0], n++ * 8); }, done() { g.instanceCount = n; m.visible = n > 0; if (n) b.needsUpdate = true; n = 0; } };
}
/** Traffic lights at the kerb by each stop line: a post, a black head with three hooded lamps, and a small one lower down for the first driver. */
function signals(scene, shadows, roads, G) {
  const list = [], seen = new Set(); for (const J of roads.sig) for (const N of J.nodes) for (const c of N.c) { const l = c.a; if (seen.has(l.e.id = l.e.id ?? l.id) || l.j !== l.n - 1) continue; seen.add(l.e.id); if (l.len < 9) continue; const p = l.p[l.p.length - 1], o = l.e.half - l.o + .55, a = l.h1; list.push({ J, a, x: p[0] + Math.sin(a) * o, z: p[1] + Math.cos(a) * o, s: -1 }); }
  const part = (g, t, x, y, z, ry = 0) => { g = g.toNonIndexed(); if (ry) g.rotateZ(ry); g.translate(x, y, z); g.setAttribute('aT', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(t), 1)); g.deleteAttribute('uv'); return g; };
  const full = () => { const geo = [part(new THREE.CylinderGeometry(.048, .055, 3.3, 14), 0, 0, 1.65, 0), part(new THREE.CylinderGeometry(.10, .12, .14, 14), 0, 0, .07, 0), part(new THREE.SphereGeometry(.05, 12, 6), 0, 0, 3.3, 0)];
  for (const [y0, k] of [[2.98, 1], [1.62, .42]]) { geo.push(part(new THREE.BoxGeometry(.20 * k, .86 * k, .27 * k), 0, -.13 - .02 * k, y0, 0)); for (let i = 0; i < 3; i++) { const y = y0 + (1 - i) * .27 * k; geo.push(part(new THREE.CylinderGeometry(.098 * k, .098 * k, .02, 24), i + 1, -.13 - .125 * k, y, 0, PI / 2)); const h = new THREE.CylinderGeometry(.112 * k, .112 * k, .16 * k, 20, 1, true, -.3, PI + .6); h.rotateX(0); h.rotateY(PI / 2); geo.push(part(h, 0, -.13 - .19 * k, y, 0, PI / 2)); } } return geo; };
  const plain = () => { const geo = [part(new THREE.CylinderGeometry(.048, .055, 3.3, 5, 1, true), 0, 0, 1.65, 0)]; for (const [y0, k] of [[2.98, 1], [1.62, .42]]) { geo.push(part(new THREE.BoxGeometry(.20 * k, .86 * k, .27 * k), 0, -.13 - .02 * k, y0, 0)); for (let i = 0; i < 3; i++) geo.push(part(new THREE.CircleGeometry(.105 * k, 8).rotateY(-PI / 2), i + 1, -.14 - .125 * k, y0 + (1 - i) * .27 * k, 0)); } return geo; };
  const Y = new Float32Array(list.length), make = (geo, cap) => { const g = new THREE.InstancedBufferGeometry(), m0 = mergeGeometries(geo); for (const k in m0.attributes) g.setAttribute(k, m0.attributes[k]); const b = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 5), 5); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('iS', new THREE.InterleavedBufferAttribute(b, 1, 4)); g.instanceCount = 0; return { g, b, cap, n: 0, far: [] }; };
  const near = make(full(), 60), rest = make(plain(), list.length);
  const mat = makeMaterial({ side: THREE.DoubleSide, vs: 'in float aT, iS; in vec4 iP; out vec3 vW, vN; flat out float vT, vS; out vec3 vL; void main(){ float c = cos(iP.w), s = sin(iP.w); mat3 r = mat3(c, 0., -s, 0., 1., 0., s, 0., c); vec4 w = vec4(r*position + iP.xyz, 1.); vW = w.xyz; vL = position; vN = r*normal; vT = aT; vS = iS; gl_Position = projectionMatrix*viewMatrix*w; }',
    fs: `in vec3 vW, vN, vL; flat in float vT, vS; out vec4 o; void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; float sh = shadow(vW, n); vec3 a = vec3(.018), e = vec3(0.); if (vT > .5){ int i = int(vT + .5); vec3 c = i == 1 ? vec3(1., .03, .015) : i == 2 ? vec3(1., .42, .02) : vec3(.03, .95, .38); vec2 f = abs(fract(vL.yz*70.) - .5); a = c*.05; if (abs(vS - (3. - float(i))) < .1) e = c*(2.6 - 1.*uNight)*(1. - .35*smoothstep(.3, .5, max(f.x, f.y))); } o = vec4(haze(pbr(a, .42, 0., n, vW, sh, 1.) + e, vW), 1.); }` });
  for (const q of [near, rest]) { const m = q.m = new THREE.Mesh(q.g, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.userData.far = q.far; shadows.add(m); scene.add(m); } let turn = 0, at = null;
  return { list, update(t, eye) { let ch = !at || at.distanceToSquared(eye) > 9; list.forEach((q, i) => { const s = light(q.J, q.a, t); if (s !== q.s) { q.s = s; if ((q.d ?? 0) < 900) ch = true; } }); for (let k = 0; k < 3 && list.length; k++) { const i = turn = (turn + 1) % list.length, y = G(list[i].x, list[i].z); if (abs(y - Y[i]) > .01) { Y[i] = y; ch = true; } }
    if (!ch) return; (at ||= new THREE.Vector3()).copy(eye); for (const q of [near, rest]) q.n = q.far.length = 0; list.forEach((q, i) => { q.i = i; q.d = hypot(q.x - eye.x, q.z - eye.z, eye.y - Y[i]); });
    for (const q of list.filter(q => q.d < 900).sort((a, b) => a.d - b.d)) { const w = q.d < 60 && near.n < near.cap ? near : rest; w.b.array.set([q.x, Y[q.i], q.z, q.a, q.s], w.n++ * 5); w.far.push(q.d); }          // nearest first, for the shadow maps
    for (const q of [near, rest]) { q.g.instanceCount = q.n; q.m.visible = q.n > 0; q.b.needsUpdate = true; } } };
}
