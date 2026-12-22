// The people of the Vieux-Port: walkers on the quays, friends chatting, diners and waiters on the terraces.
// Everyone is simulated here; those close by get a pose of their own each frame, the others play baked ones.
import * as THREE from 'three';
import { U } from './shading.js';
import { outside } from './zone.js';
import { P as PAT, Kit, solidMaterial } from './solid.js';
import * as M from './peoplemodel.js';
import { slices } from './stream.js';

const { NP, NB, WIDE, LANES, PK, GAIT } = M, { min, max, hypot, atan2, sin, cos, PI, abs } = Math, TAU = PI * 2;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, smooth = (x, a = 0, b = 1) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, wrap = a => a - TAU * Math.round(a / TAU);
let seed = 41; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[rnd() * a.length | 0], C = h => new THREE.Color(h);
const TOPS = ['#f4f2ec', '#f4f2ec', '#e9e4d6', '#1c2027', '#23262c', '#6f7b87', '#8e2f2b', '#2b4a78', '#9fb6cf', '#c9b98f', '#4c5f45', '#d3a443', '#7b5563', '#b9c7cd', '#c77a5c', '#e2c3bd', '#5b8a93', '#35506e'].map(C), LEGS = ['#22304a', '#1b1c1f', '#3a4252', '#8d8069', '#c2b593', '#4c4a47', '#5d6f86', '#d5cdb9', '#59604a'].map(C), DENIM = ['#bfbfbf', '#a8a8ac', '#77777c', '#d8d6d2', '#4a4a50', '#5a5a66'].map(C);
const HAIRS = { b: ['#120e0c', '#0e0c0b', '#1b1411'], d: ['#1a120d', '#2a1a11', '#38241a', '#120e0c'], m: ['#2a1a11', '#4a3120', '#1a120d', '#6d4c2f', '#8d6b42'], f: ['#3a2417', '#5b3a22', '#8a6136', '#b08a55', '#1c130e', '#6b3a20'], g: ['#a7a39c', '#8b8883', '#c9c6c0', '#75716b'] };
for (const k in HAIRS) HAIRS[k] = HAIRS[k].map(C);
const FOOD = ['fries', 'icecream', 'sandwich', 'pizza', 'croissant'], N_WALK = 900, N_DINE = 350, LIVE = 120, NEAR = [11, 42];
// what a body can be doing
const WALK = 0, STAND = 1, PHONE = 2, TALK = 3, SIT = 4, EAT = 5, CHAT = 6;
const BAKES = [['walk', 24, 0], ['walk', 24, 1], ['walk', 24, 2], ['walk', 24, 3], ['carry', 24, 0], ['stand', 40, 13], ['phone', 24, 9], ['talk', 40, 11], ['sit', 32, 13], ['eat', 40, 6.2], ['chat', 40, 11]], BK = { walk: 0, carry: 4, 1: 5, 2: 6, 3: 7, 4: 8, 5: 9, 6: 10 };
const AT0 = []; { let n = 0; for (const b of BAKES) { AT0.push(n); n += b[1]; } AT0.push(n); }
const POSES = AT0[BAKES.length];

export function makePeople(scene, shadows, world, street) {
  const api = { n: 0, built: false, update, get, near, react, carry, take, hand, chars: null }, eyeWas = new THREE.Vector3(); let A = null, making = null, bakeT, liveT, live, L = [], props = null, frame = 0, view = null, grid = null, solid = null, loading = false;
  const F = []; api.folk = F;
  function load() { loading = true; M.loadPeople().then(a => { A = a; api.chars = a.chars; }, e => console.error('people', e)); }

  // ---------------------------------------------------------------- the crowd
  const free = (x, z, r) => { let ok = true; solid.near(x, z, r + 1, o => { if (hypot(o.x - x, o.z - z) < r + o.r) ok = false; }); return ok; };
  function person(kind, x, z, a, o = {}) {
    const c = o.c ?? cast(o), s = A.chars[c], g = s.old ? 2 : s.sex === 'f' ? 1 : pick([0, 0, 3]), i = F.length, sd = rnd();
    const p = { i, c, s, sd, kind, base: kind, x, z, y: street.G(x, z), a, want: a, v: 0, v0: 0, g, f: rnd(), t: rnd() * 60, size: 1 + (rnd() - .5) * .09, w: null, act: null, slot: -1, splat: 0, food: null, seat: null, blend: 1, Pa: null, tilt: 0, home: { x, z, a }, turn: 0, wait: 0, off: 0, ...o };
    p.v0 = M.strideOf(s, GAIT[g]) * p.size / GAIT[g].T * (.86 + rnd() * .24);
    const top = pick(TOPS), leg = s.denim ? pick(DENIM) : pick(LEGS), hair = pick(HAIRS[s.hair]), q = p.look = new Float32Array(12); q.set([top.r, top.g, top.b, 0, leg.r * (s.denim ? .8 : 1), leg.g * (s.denim ? .8 : 1), leg.b * (s.denim ? .8 : 1), pick(s.skins), hair.r, hair.g, hair.b, sd]);
    if (s.waiter) { q.set([.80, .80, .78], 0); q.set([.014, .014, .016], 4); } F.push(p); return p;
  }
  const cast = o => { const l = o.waiter ? A.waiters : o.child ? A.kids : A.adults; return pick(l); };
  function* build() {
    if (!A || !street.built) return; const G = street.G; A.waiters = []; A.kids = []; A.adults = []; A.chars.forEach((s, i) => (s.waiter ? A.waiters : s.child ? A.kids : A.adults).push(i));
    solid = new Cells(2.5); grid = new Cells(2.5); const posts = new Set(); for (const c of street.colliders) { solid.add({ x: c.x, z: c.z, r: min(c.r, 1.5) }); posts.add((c.x * 2 | 0) + ',' + (c.z * 2 | 0)); }
    for (const [x, z] of street.data?.bollard || []) if (!posts.has((x * 2 | 0) + ',' + (z * 2 | 0))) solid.add({ x, z, r: .14 });
    street.tables.forEach((t, k) => solid.add({ x: t.x, z: t.z, r: .42, table: k })); street.seats.forEach((s, k) => solid.add({ x: s.x, z: s.z, r: .27, seat: k, table: s.table })); for (const b of street.bins || []) solid.add({ x: b.x, z: b.z, r: b.kind === 'container' ? .9 : .35 }); for (const [x, z] of street.data?.bench || []) solid.add({ x, z, r: .5 });
    // walkers
    const W = street.walks, inz = W.filter(w => outside((w[0] + w[2]) / 2, (w[1] + w[3]) / 2) < 5), use = W.slice(0, N_WALK); let k = 0;
    yield; for (const w of use) { if (!(k & 31)) yield;
      const [x1, z1, x2, z2] = w, len = hypot(x2 - x1, z2 - z1), u = rnd(), x = mix(x1, x2, u), z = mix(z1, z2, u), r = k++ % 20;
      if (len < 3) { stander(x1, z1); continue; }
      if (r < 3 && free(x, z, .5)) { const a = rnd() * TAU, d = .46 + rnd() * .08, bx = x + cos(a) * d * 2, bz = z - sin(a) * d * 2; if (free(bx, bz, .4) && world.sea(bx, bz) >= 0) { const p = person(TALK, x, z, a), q = person(TALK, bx, bz, a + PI); p.mate = q; q.mate = p; q.t = p.t; q.sd = (p.sd + .5) % 1; continue; } }
      if (r === 3) { stander(x, z); continue; }
      if (r === 4 && free(x, z, .4)) { const p = person(PHONE, x, z, rnd() * TAU); if (rnd() < .5) p.path = w; continue; }
      const dir = rnd() < .5 ? 1 : 0, p = person(WALK, x, z, atan2(-(z2 - z1), x2 - x1) + (dir ? 0 : PI), { path: w, dir, off: (rnd() - .5) * 1.6, child: rnd() < .07 }); p.v = p.v0; if (rnd() < .06 && !p.s.child) p.phone = true;
    }
    function stander(x, z) { let a = rnd() * TAU, best = 1e9; for (let q = 0; q < 12; q++) { const b = q / 12 * TAU, d = world.sea(x + cos(b) * 9, z - sin(b) * 9); if (d < best) { best = d; a = b; } } if (free(x, z, .35)) person(STAND, x, z, a + (rnd() - .5) * .5); else person(PHONE, x + .5, z + .3, a); }
    F.forEach((p, i) => { if (!p.s.waiter && !p.phone && (p.kind === WALK || p.kind === STAND) && rnd() < .21) p.food = pick(FOOD); });
    // diners, two by two
    const at = new Map(); street.seats.forEach((s, k) => { if (!at.has(s.table)) at.set(s.table, []); at.get(s.table).push(k); }); const tabs = [...at.keys()].filter(t => { const s = street.tables[t]; return outside(s.x, s.z) < 0; }); { const near = new Map(), cell = t => { const s = street.tables[t], k = (s.x / 9 | 0) + ',' + (s.z / 9 | 0); if (!near.has(k)) near.set(k, max(0, world.sea(s.x, s.z)) + rnd() * 45); return near.get(k); }, key = new Map(tabs.map(t => [t, cell(t) + (rnd() < .3 ? 1e4 : rnd() * 8)])); tabs.sort((a, b) => key.get(a) - key.get(b)); }
    let d = 0; for (const t of tabs) { if (d >= N_DINE) break; const l = at.get(t), alone = rnd() < .22, first = rnd() < .5 ? 0 : 1; let mate = null; l.forEach((k, j) => { if (d >= N_DINE || alone && j !== first % l.length || l.length > 2 && rnd() < .15) return; const s = street.seats[k], q = person(alone ? pick([EAT, SIT, PHONE]) === EAT ? EAT : SIT : pick([CHAT, CHAT, EAT, SIT]), s.x, s.z, s.a, { seat: s, seated: true, child: !alone && rnd() < .06 }); q.y = s.y; if (mate) { q.mate = mate; mate.mate = q; q.t = mate.t; q.sd = (mate.sd + .5) % 1; } else mate = q; d++; }); }
    yield; yield* waiters(); api.n = F.length;
    yield; yield* meshes(); yield; makeProps(); api.built = true;
  }
  /** One waiter for every big terrace: he goes from table to table round the chairs. */
  function* waiters() {
    const left = new Set(street.tables.map((_, i) => i).filter(i => outside(street.tables[i].x, street.tables[i].z) < 0)), sets = []; for (const i of left) { yield; left.delete(i); const g = [i]; for (let k = 0; k < g.length; k++) for (const j of left) if (hypot(street.tables[g[k]].x - street.tables[j].x, street.tables[g[k]].z - street.tables[j].z) < 2.6) { left.delete(j); g.push(j); } if (g.length > 4) sets.push(g); }
    sets.sort((a, b) => b.length - a.length); for (const g of sets.slice(0, 48)) { const T = g.map(i => street.tables[i]), x0 = min(...T.map(t => t.x)) - 2.2, x1 = max(...T.map(t => t.x)) + 2.2, z0 = min(...T.map(t => t.z)) - 2.2, z1 = max(...T.map(t => t.z)) + 2.2; if (x1 - x0 > 30 || z1 - z0 > 30) continue;
      const st = .25, w = Math.ceil((x1 - x0) / st), h = Math.ceil((z1 - z0) / st), open = new Uint8Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = x0 + (i + .5) * st, z = z0 + (j + .5) * st; open[j * w + i] = free(x, z, .2) && world.sea(x, z) > .5 && world.roof(x, z) < street.G(x, z) + 1.8 ? 1 : 0; }
      // the largest open area
      const mark = new Int32Array(w * h), size = [0]; for (let s = 0; s < w * h; s++) if (open[s] && !mark[s]) { const id = size.length, q = [s]; mark[s] = id; for (let k = 0; k < q.length; k++) { const c = q[k], i = c % w; for (const e of [i > 0 ? c - 1 : -1, i < w - 1 ? c + 1 : -1, c - w, c + w]) if (e >= 0 && e < w * h && open[e] && !mark[e]) { mark[e] = id; q.push(e); } } size.push(q.length); }
      const big = size.indexOf(max(...size)); if (size[big] < 30) continue; const net = { x0, z0, st, w, h, open: mark.map(v => v === big ? 1 : 0), stops: [], lift: max(0, T[0].y - street.G(T[0].x, T[0].z)) };   // some terraces stand on a deck
      for (const t of T) { let b = -1, bd = 1.4; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (net.open[j * w + i]) { const d = hypot(x0 + (i + .5) * st - t.x, z0 + (j + .5) * st - t.z); if (d < bd) { bd = d; b = j * w + i; } } if (b >= 0) net.stops.push([b, atan2(-(t.z - (z0 + ((b / w | 0) + .5) * st)), t.x - (x0 + (b % w + .5) * st))]); }
      if (net.stops.length < 2) continue; const s = pick(net.stops), p = person(STAND, x0 + (s[0] % w + .5) * st, z0 + ((s[0] / w | 0) + .5) * st, s[1], { waiter: true, net, cell: s[0] }); p.tray = true; p.wait = rnd() * 6; p.v0 *= .85; p.y += net.lift; }
  }
  /** Shortest way over the open cells of a terrace. */
  function route(net, from, to) { const { w, h, open } = net, prev = new Int32Array(w * h).fill(-1), q = [from]; prev[from] = from; for (let k = 0; k < q.length; k++) { const c = q[k]; if (c === to) break; const i = c % w; for (const e of [i > 0 ? c - 1 : -1, i < w - 1 ? c + 1 : -1, c - w, c + w]) if (e >= 0 && e < w * h && open[e] && prev[e] < 0) { prev[e] = c; q.push(e); } } if (prev[to] < 0) return null; const r = []; for (let c = to; c !== from; c = prev[c]) r.push(c); r.reverse(); const pts = r.map(c => [net.x0 + (c % w + .5) * net.st, net.z0 + ((c / w | 0) + .5) * net.st]); for (let k = 0; k < 2; k++) for (let i = 1; i < pts.length - 1; i++) pts[i] = [(pts[i - 1][0] + pts[i][0] * 2 + pts[i + 1][0]) / 4, (pts[i - 1][1] + pts[i][1] * 2 + pts[i + 1][1]) / 4]; return pts.filter((_, i) => i % 2 || i === pts.length - 1); }

  // ---------------------------------------------------------------- on the graphics card
  function* meshes() {
    const H = POSES * A.chars.length, bake = new Float32Array(H * WIDE * 4), half = new Uint16Array(H * WIDE * 4), P = new Float32Array(NP); api.palms = new Float32Array(H * 3); for (const [c, s] of A.chars.entries()) { yield; for (const [k, [, n]] of BAKES.entries()) for (let f = 0; f < n; f++) { clip(s, P, k, f / n); const r = c * POSES + AT0[k] + f; M.pose(s, P, bake, r * WIDE * 4); api.palms.set(M.SIDE_OUT.hand[1], r * 3); } } yield; for (let i = 0; i < bake.length; i++) half[i] = THREE.DataUtils.toHalfFloat(bake[i]);
    const data = (d, w, h, t) => { const x = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, t); x.minFilter = x.magFilter = THREE.NearestFilter; x.generateMipmaps = false; x.needsUpdate = true; return x; }; bakeT = data(half, WIDE, H, THREE.HalfFloatType); live = new Float32Array(WIDE * LIVE * 4); liveT = data(live, WIDE, LIVE, THREE.FloatType);
    const count = A.chars.map(() => 0); F.forEach(p => count[p.c]++); A.chars.forEach((s, c) => { const mats = M.peopleMaterials(s, { uBake: { value: bakeT }, uLive: { value: liveT }, uSkin: { value: A.skin } }); L.push(mats.map((m, l) => {
      const g = new THREE.InstancedBufferGeometry(); for (const k in s.attr) g.setAttribute(k, s.attr[k]); g.setIndex(s.index[l]); const cap = max(1, count[c]), b = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * LANES), LANES); b.setUsage(THREE.DynamicDrawUsage); ['iA', 'iB', 'iC', 'iD', 'iE'].forEach((n, k) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, 4, k * 4))); g.instanceCount = 0;
      const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.matrixAutoUpdate = false; x.visible = false; x.onBeforeRender = (r, sc, cam) => { if (cam.isPerspectiveCamera) (view ||= new THREE.Matrix4()).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), fov = cam.projectionMatrix.elements[5]; }; scene.add(x); shadows.add(x); return { g, b, x, n: 0 }; })); });
    free_ = [...Array(LIVE).keys()];
  }
  let free_ = [], fov = 1.66;
  /** Pose number k of the baked set at phase f. */
  function clip(s, P, k, f) { const [n, , a] = BAKES[k]; if (n === 'walk' || n === 'carry') { M.walk(s, P, f, GAIT[a], 1, f * GAIT[a].T, .3); if (n === 'carry') M.carryArm(s, P, 3.9, 0, 0); } else { const t = f * a, sd = n === 'stand' ? .2 : .6; ({ stand: M.idle, phone: M.phone, talk: M.talk, sit: M.sit, eat: M.eat, chat: M.chat })[n](s, P, t, sd); } return P; }

  // ---------------------------------------------------------------- phones and trays
  const PHONE_GEO = () => { const k = new Kit(); k.ink('#0c0d10', PAT.metal).box(0, -.075, 0, .072, .15, .009); k.ink('#cfe0f0', PAT.sheet).box(0, -.068, .0048, .064, .136, .0012); return k.geometry(); }, TRAY_GEO = () => { const k = new Kit(); k.ink('#3a3d40', PAT.metal).cyl(0, 0, 0, .17, .185, .012, 24); k.ink('#1e1f21').cyl(0, .0125, 0, .165, .165, .002, 24); for (const [x, z, c, h] of [[.07, .05, '#d9952c', .12], [-.06, .07, '#7b2d1d', .11], [.01, -.08, '#e9e2c9', .09]]) { k.ink(c, PAT.paint).cyl(x, .015, z, .021, .027, h * .72, 14); k.ink('#f0eee6', PAT.paint).cyl(x, .015 + h * .72, z, .027, .028, .012, 14); } return k.geometry(); };
  function makeProps() {
    const vs = 'in vec3 color; in float aM; in vec4 iX, iY, iZ; out vec3 vW; out vec3 vN; out vec3 vC; out vec3 vL; flat out int vM; void main(){ vec4 p = vec4(position, 1.), w = vec4(dot(iX, p), dot(iY, p), dot(iZ, p), 1.); vW = w.xyz; vN = vec3(dot(iX.xyz, normal), dot(iY.xyz, normal), dot(iZ.xyz, normal)); vC = color; vL = position; vM = int(aM + .5); gl_Position = projectionMatrix*viewMatrix*w; }', mat = solidMaterial({ vs, side: THREE.DoubleSide });
    props = [PHONE_GEO(), TRAY_GEO()].map(b => { const g = new THREE.InstancedBufferGeometry(); for (const k in b.attributes) g.setAttribute(k, b.attributes[k]); const a = new THREE.InstancedInterleavedBuffer(new Float32Array(LIVE * 12), 12); a.setUsage(THREE.DynamicDrawUsage); ['iX', 'iY', 'iZ'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(a, 4, i * 4))); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; scene.add(m); shadows.add(m); return { g, a, n: 0 }; });
  }
  const M4 = new THREE.Matrix4(), M5 = new THREE.Matrix4(), QT = new THREE.Quaternion(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
  const body = p => { const c = cos(p.a), s = sin(p.a), k = p.size; return M4.set(-s * k, 0, c * k, p.x, 0, k, 0, p.y, -c * k, 0, -s * k, p.z, 0, 0, 0, 1); };
  function prop(q, p, m) { const e = m.elements, a = q.a.array, i = q.n++ * 12; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) a[i + r * 4 + c] = e[c * 4 + r]; }
  /** Things held: the palm's turn decides how a phone lies in it, the tray stays level. */
  function held(p) {
    const O = M.SIDE_OUT, phone = p.kind === PHONE || p.phone && !p.act; if (phone && !p.act && props[0].n < LIVE) { const h = O.hand[1], hd = O.head; body(p); V1.set(h[0], h[1] + .045, h[2] + .005); V2.set(hd[0], hd[1], hd[2] + .06); M5.lookAt(V2, V1, new THREE.Vector3(0, 1, 0)); M5.setPosition(V1); prop(props[0], p, M4.multiply(M5)); }
    if (p.tray && !p.act && props[1].n < LIVE) { const h = O.hand[0]; body(p); M5.makeTranslation(h[0], h[1] + .035, h[2]); prop(props[1], p, M4.multiply(M5)); }
  }

  // ---------------------------------------------------------------- behaviour
  const near_ = [];
  function steer(p, dt, gx, gz, speed, own) {                                    // towards (gx, gz) at some speed, keeping clear of things
    let dx = gx - p.x, dz = gz - p.z; const L = hypot(dx, dz) || 1; dx /= L; dz /= L; let px = 0, pz = 0, slow = 1; const fx = cos(p.a), fz = -sin(p.a), look = .5 + speed * 1.1;
    const push = (ox, oz, r, vx, vz) => { const rx = ox - p.x, rz = oz - p.z, along = rx * dx + rz * dz; if (along < -.1 || along > look + r) return; const side = rx * dz - rz * dx, gap = r + .30, s = abs(side); if (s > gap + .25) return; const u = (1 - clamp(along / (look + r))) * (1 - clamp((s - gap) / .25)), g = side > 0 || side === 0 && p.i & 1 ? 1 : -1; px -= g * dz * u * 1.5; pz += g * dx * u * 1.5; if (along < r + .55 && s < gap * .7) slow = min(slow, .45); };
    solid.near(p.x, p.z, look + 1, o => { if (!own || o.table !== own.table) push(o.x, o.z, o.r); }); grid.near(p.x, p.z, look + .6, o => { if (o !== p) push(o.x + (o.vx || 0) * .4, o.z + (o.vz || 0) * .4, .24); });
    let wx = dx + px, wz = dz + pz; const wl = hypot(wx, wz) || 1; wx /= wl; wz /= wl; p.want = atan2(-wz, wx); const da = wrap(p.want - p.a), w = clamp(da * 5, -3.4, 3.4); p.a += w * dt; p.turn = w; const v = speed * slow * clamp(1.25 - abs(da) * .8, .12, 1); p.v += clamp(v - p.v, -3.5 * dt, 2.6 * dt); p.vx = cos(p.a) * p.v; p.vz = -sin(p.a) * p.v; let nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
    solid.near(nx, nz, 1.6, o => { if (own && o.table === own.table) return; const rx = nx - o.x, rz = nz - o.z, d = hypot(rx, rz), m = o.r + .2; if (d < m && d > .001) { nx = o.x + rx / d * m; nz = o.z + rz / d * m; } }); if (world.sea(nx, nz) < -.4) { p.v = 0; return L; } p.x = nx; p.z = nz; return L;
  }
  const halt = (p, dt, face) => { p.v = max(0, p.v - 3 * dt); p.vx = cos(p.a) * p.v; p.vz = -sin(p.a) * p.v; p.x += p.vx * dt; p.z += p.vz * dt; if (face !== undefined) { const w = clamp(wrap(face - p.a) * 4, -2.6, 2.6); p.a += w * dt; p.turn = w; } else p.turn = 0; };
  const set = (p, k) => { if (p.kind !== k) { p.from = p.kind; p.kind = k; p.fresh = 1; } };
  function live_(p, dt) {                                                         // the daily round
    if (p.net) { if (p.way) { const q = p.way[0]; if (steer(p, dt, q[0], q[1], p.v0 * (p.way.length < 3 ? .6 : 1), ANY) < .22) { p.way.shift(); if (!p.way.length) { p.way = null; p.wait = 3 + rnd() * 6; set(p, STAND); } } } else { halt(p, dt, p.face ?? p.a); if ((p.wait -= dt) < 0) { const s = pick(p.net.stops), r = s[0] !== p.cell && route(p.net, p.cell, s[0]); if (r && r.length) { p.way = r; p.cell = s[0]; p.face = s[1]; p.tray = rnd() < .7; set(p, WALK); } else p.wait = 1; } } return; }
    if (p.base === WALK) {
      if (p.wait > 0) { p.wait -= dt; halt(p, dt, p.face); if (p.wait <= 0) set(p, WALK); return; } const [x1, z1, x2, z2] = p.path, L = hypot(x2 - x1, z2 - z1), nx = -(z2 - z1) / L * p.off, nz = (x2 - x1) / L * p.off, gx = (p.dir ? x2 : x1) + nx, gz = (p.dir ? z2 : z1) + nz, d = steer(p, dt, gx, gz, p.v0); p.stuck = p.v < .15 ? (p.stuck || 0) + dt : 0;
      if (d < .8 || p.stuck > 2.5) { p.dir ^= 1; p.stuck = 0; p.off = clamp(p.off + (rnd() - .5), -1.1, 1.1); if (rnd() < .3) { p.wait = 4 + rnd() * 12; p.face = p.a + (rnd() - .5); set(p, p.phone ? PHONE : STAND); } }
    } else if (p.act || p.away) { const h = p.home, d = hypot(h.x - p.x, h.z - p.z); if (d > .15) { set(p, WALK); steer(p, dt, h.x, h.z, p.v0 * min(1, .3 + d)); } else { halt(p, dt, h.a); if (abs(wrap(h.a - p.a)) < .06) { p.away = false; set(p, p.base); } } }
  }
  const ANY = { table: -1 };
  /** What someone does about the gull. Times in seconds. */
  function acting(p, dt, eye) {
    const a = p.act, t = a.t += dt, dx = eye.x - p.x, dz = eye.z - p.z, D = hypot(dx, dz); a.dir[0] = wrap(atan2(-dz, dx) - p.a); a.dir[1] = atan2(eye.y - p.y - p.s.head[1] * p.size, max(D, .3)); const to = p.a + a.dir[0], up = !p.seated;
    if (a.kind === 'startled') { halt(p, dt); if (t > 2.5) p.act = null; return; }
    if (a.kind === 'pooped') { halt(p, dt, up && t > 3.3 ? to : undefined); if (t > 1.6 && t < 3) p.splat = max(.62, p.splat - dt * .3); if (t > 7) p.act = null; return; }
    // robbed: up, after it, no use
    if (p.seated && t > .45) { p.seated = false; p.away = true; p.rise = 0; } if (t < .55) { halt(p, dt); return; } if (p.seat && t < 1.05) { p.x -= sin(a.side) * 1.3 * dt; p.z -= cos(a.side) * 1.3 * dt; a.go = p.a + a.turn; return; }
    if (t < 2.5) { set(p, WALK); p.run = true; steer(p, dt, p.x + cos(a.go) * 4, p.z - sin(a.go) * 4, 3.4, p.seat ? { table: p.seat.table } : null); a.go += clamp(wrap(to - a.go), -1.2 * dt, 1.2 * dt); } else { p.run = p.v > 2; halt(p, dt, to); if (t > 7.4) { p.act = null; p.run = false; p.away = p.base !== WALK; if (p.base === WALK) set(p, WALK); } }
  }

  // ---------------------------------------------------------------- one body's pose
  const PA = new Float32Array(NP), PB = new Float32Array(NP), PC = new Float32Array(NP);
  function posture(p, P, kind) {
    const { s, t, sd } = p; if (kind === WALK) { const g = GAIT[p.run ? 4 : p.g], full = M.strideOf(s, g) * p.size / g.T, r = clamp(Math.sqrt(p.v / full), .22, 1.12); M.walk(s, P, p.f, g, r, t, sd); if (!p.run) { if (p.food) M.carryArm(s, P, t, sd); else if (p.phone) M.phoneArm(s, P, t, sd); } }
    else if (kind === STAND) { M.idle(s, P, t, p.food || p.tray ? .2 : sd); if (p.food) M.carryArm(s, P, t, sd); } else if (kind === PHONE) M.phone(s, P, t, sd); else if (kind === TALK) M.talk(s, P, t, sd); else (kind === EAT ? M.eat : kind === CHAT ? M.chat : M.sit)(s, P, t, sd);
    if (p.tray && kind < 2) M.tray(s, P, t); return P;
  }
  function solve(p, dt) {
    const a = p.act; let k = p.kind; if (p.base >= SIT && !p.seated && k >= SIT) k = STAND; if (p.seated) k = p.base; posture(p, PA, k); if ((k === STAND || k === TALK || k === PHONE) && !a && abs(p.turn) > .5) { M.walk(p.s, PB, p.f, GAIT[p.g], .22, p.t, p.sd); p.f = (p.f + dt * .9) % 1; for (const l of [PK.LEG, PK.LEG2]) for (let i = 0; i < 8; i++) PA[l + i] = PB[l + i]; }
    if (p.watch > .01) { const w = smooth(p.watch); M.look(PA, p.gaze, w * (p.kind === PHONE ? .7 : .85)); }
    if (a) { const t = a.t, seat = p.seated; PC.set(PA); let w = 1;
      if (a.kind === 'startled') { M.duck(p.s, PC, t, seat); w = smooth(t, 0, .06) * (1 - smooth(t, 1.1, 1.6)); if (t > 1.2) M.look(PA, a.dir, smooth(t, 1.2, 1.6) * (1 - smooth(t, 2.1, 2.5))); }
      else if (a.kind === 'pooped') { if (t < .9) { M.duck(p.s, PC, t, seat); w = smooth(t, 0, .1) * .55 * (1 - smooth(t, .5, .9)); if (t > .4) M.look(PA, a.dir, smooth(t, .4, .7)); } else if (t < 3.6) { M.look(PA, a.dir); M.wipe(p.s, PC, t - .9, seat); w = smooth(t, .9, 1.3); if (t > 3.1) { M.fist(p.s, PB.set(PA) || PB, t, a.dir); M.lerpPose(PC, PB, smooth(t, 3.1, 3.6)); } } else { M.fist(p.s, PC, t, a.dir); w = 1 - smooth(t, 6.4, 7); } }
      else if (t < .55) { if (seat) M.look(PC, a.dir); M.chase(p.s, PC, a.dir); w = smooth(t, 0, .25) * .8; } else if (t < 2.6) { M.chase(p.s, PC, a.dir); w = .8; } else if (t < 4.1) M.giveUp(p.s, PC, t - 2.6, a.dir); else { M.fist(p.s, PC, t, a.dir); w = smooth(t, 4.1, 4.4) * (1 - smooth(t, 6.8, 7.4)); }
      M.lerpPose(PA, PC, w); }
    // from one posture to the next without a jump
    if (!p.last) { p.last = new Float32Array(NP); p.last.set(PA); p.mixT = 1; } const key = (p.seated ? 8 : 0) + k + (p.run ? 16 : 0) + (p.tray ? 32 : 0) + (p.food ? 64 : 0); if (p.key !== undefined && p.key !== key) { p.old = p.old || new Float32Array(NP); p.old.set(p.last); p.mixT = 0; } p.key = key; if (p.mixT < 1) { p.mixT = min(1, p.mixT + dt / .38); PB.set(p.old); M.lerpPose(PB, PA, smooth(p.mixT)); PA.set(PB); } p.last.set(PA);
    if (!p.seated && p.gy) { PA[PK.LEG + 1] += clamp(p.gy[0], -.12, .12); PA[PK.LEG2 + 1] += clamp(p.gy[1], -.12, .12); PA[PK.HX + 1] += min(0, p.gy[0], p.gy[1]) * .8; }
    M.pose(p.s, PA, live, p.slot * WIDE * 4); held(p);
  }
  const slopes = p => { const g = p.gy || (p.gy = [0, 0]), c = cos(p.a), s = sin(p.a), h = .1; for (const [i, m] of [[0, -1], [1, 1]]) { const l = PA0(p, i), x = p.x + s * h * m + c * l, z = p.z + c * h * m - s * l; g[i] = (street.G(x, z) - p.y) / p.size; if (p.net?.lift || p.seat) g[i] = 0; } }, PA0 = (p, i) => p.last ? p.last[(i ? PK.LEG2 : PK.LEG) + 2] : 0;
  const row = (p, o) => { const k = p.kind === WALK ? p.food ? BK.carry : p.g : BK[p.kind], [, n, T] = BAKES[k], f = p.kind === WALK ? p.f * n : (p.t / T + p.sd) % 1 * n, i = f | 0, b = p.c * POSES + AT0[k]; o[0] = b + i % n; o[1] = b + (i + 1) % n; o[2] = f - i; };
  const R3 = [0, 0, 0], PL = new Float32Array(24);

  function draw(eye, dt) {
    // who is seen, how well
    if (view) { const e = view.elements; for (let k = 0; k < 4; k++) { PL[k] = e[k * 4 + 3] + e[k * 4]; PL[4 + k] = e[k * 4 + 3] - e[k * 4]; PL[8 + k] = e[k * 4 + 3] + e[k * 4 + 1]; PL[12 + k] = e[k * 4 + 3] - e[k * 4 + 1]; } for (let q = 0; q < 4; q++) { const l = hypot(PL[q * 4], PL[q * 4 + 1], PL[q * 4 + 2]) || 1; for (let k = 0; k < 4; k++) PL[q * 4 + k] /= l; } }
    const seen = (p, r) => { if (!view) return true; const y = p.y + .9; for (let q = 0; q < 4; q++) if (PL[q * 4] * p.x + PL[q * 4 + 1] * y + PL[q * 4 + 2] * p.z + PL[q * 4 + 3] < -r) return false; return true; }, zoom = clamp(fov / 1.66, .6, 6);
    near_.length = 0; for (const p of F) { p.d = hypot(p.x - eye.x, p.y + 1.2 - eye.y, p.z - eye.z) / zoom; p.vis = p.d < 700 && seen(p, p.d < 60 ? 5 : 2.5); if (p.vis && (p.d < 34 || p.act && p.d < 120)) near_.push(p); else if (p.slot >= 0) { free_.push(p.slot); p.slot = -1; } }
    near_.sort((a, b) => a.d - b.d); for (let i = LIVE; i < near_.length; i++) if (near_[i].slot >= 0) { free_.push(near_[i].slot); near_[i].slot = -1; } for (let i = 0; i < min(LIVE, near_.length); i++) if (near_[i].slot < 0) { near_[i].slot = free_.pop(); near_[i].fresh = 1; }
    for (const q of props) q.n = 0; let any = false; for (const p of near_) if (p.slot >= 0) { if (p.fresh !== 1 && p.d > 16 && (frame + p.i) % 2 && !p.tray && !p.phone && p.kind !== PHONE && p.kind !== WALK) continue; if (p.d < 14) slopes(p); else p.gy = null; solve(p, p.fresh || p.kind === WALK ? dt : p.d > 16 ? dt * 2 : dt); p.fresh = 0; p.palm = p.palm || new Float32Array(3); p.palm.set(M.SIDE_OUT.hand[1]); any = true; } if (any) liveT.needsUpdate = true;
    for (const q of props) { q.g.instanceCount = q.n; if (q.n) { q.a.clearUpdateRanges(); q.a.addUpdateRange(0, q.n * 12); q.a.needsUpdate = true; } }
    for (const c of L) for (const l of c) l.n = 0;
    for (const p of F) { if (!p.vis) continue; const l = p.d < NEAR[0] ? 0 : p.d < NEAR[1] ? 1 : 2, m = L[p.c][l], a = m.b.array, i = m.n++ * LANES; a[i] = p.x; a[i + 1] = p.y; a[i + 2] = p.z; a[i + 3] = p.a; if (p.slot >= 0) { a[i + 4] = a[i + 5] = -1 - p.slot; a[i + 6] = 0; } else { row(p, R3); a[i + 4] = R3[0]; a[i + 5] = R3[1]; a[i + 6] = R3[2]; } a[i + 7] = p.size; a.set(p.look, i + 8); a[i + 11] = p.splat; }
    for (const c of L) for (const l of c) { l.g.instanceCount = l.n; l.x.visible = l.n > 0; if (l.n) { l.b.clearUpdateRanges(); l.b.addUpdateRange(0, l.n * LANES); l.b.needsUpdate = true; } }
  }

  function update(eye, dt = 1 / 60) {
    if (!loading) load(); if (!api.built) { if (!A || !street.built) return; making ||= slices(build(), 10); if (!making()) return; } dt = min(dt, .1); frame++; const vy = dt ? (eye.y - eyeWas.y) / dt : 0, ev = dt ? hypot(eye.x - eyeWas.x, vy * dt, eye.z - eyeWas.z) / dt : 0; eyeWas.copy(eye);
    if (frame % 4 === 1) { grid.clear(); for (const p of F) if (!p.seated && (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 < 110 ** 2) grid.add(p); }
    for (const p of F) {
      const d2 = (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2; p.t += dt; if (p.splat > 0) p.splat = max(0, p.splat - dt * .006); const x = p.x, z = p.z, far = d2 > 110 ** 2;
      // a gull this close is worth a look
      const dy = eye.y - p.y - 1.6, close = d2 + dy * dy < 36 && dy > -1.8, w = p.watch || 0; p.watch = clamp(w + (close ? dt * 2.2 : -dt * 1.2)); if (p.watch > 0) { const g = p.gaze || (p.gaze = [0, 0]), ga = wrap(atan2(-(eye.z - p.z), eye.x - p.x) - p.a), k = min(1, dt * 7), q = abs(ga) > 1.9 ? 0 : ga; g[0] += (q - g[0]) * k; g[1] += (atan2(dy, Math.sqrt(d2) + .3) * (q ? 1 : .2) - g[1]) * k; }
      if (p.act) acting(p, dt, eye); else if (p.seated) { /* stays */ } else if (p.away && p.seat) { const h = p.home, d = hypot(h.x - p.x, h.z - p.z); if (d > .12) { set(p, WALK); steer(p, dt, h.x, h.z, p.v0 * min(1, .35 + d), p.seat); p.back = (p.back || 0) + dt; if (p.back > 25 && far) { p.x = h.x; p.z = h.z; } } else { halt(p, dt, h.a); p.x += (h.x - p.x) * min(1, dt * 4); p.z += (h.z - p.z) * min(1, dt * 4); if (abs(wrap(h.a - p.a)) < .08) { p.seated = true; p.y = p.seat.y; p.away = false; p.back = 0; p.kind = p.base; p.a = h.a; p.x = h.x; p.z = h.z; p.v = 0; } } }
      else if (!far) live_(p, dt); else if (p.path && p.base === WALK) { if (p.wait > 0) { if ((p.wait -= dt) <= 0) set(p, WALK); p.v = 0; } else { const [x1, z1, x2, z2] = p.path, L = hypot(x2 - x1, z2 - z1), gx = (p.dir ? x2 : x1) - (z2 - z1) / L * p.off, gz = (p.dir ? z2 : z1) + (x2 - x1) / L * p.off, d = hypot(gx - p.x, gz - p.z); if (d < .8) p.dir ^= 1; else { p.v = p.v0; p.a = atan2(-(gz - p.z), gx - p.x); p.x += cos(p.a) * p.v * dt; p.z -= sin(p.a) * p.v * dt; } } } else p.v = 0;
      const mv = hypot(p.x - x, p.z - z); if (mv > 0) { if (p.kind === WALK) { const g = GAIT[p.run ? 4 : p.g], full = M.strideOf(p.s, g) * p.size, r = p.slot >= 0 ? clamp(Math.sqrt(p.v / (full / g.T)), .22, 1.12) : 1; p.f = (p.f + mv / (full * r)) % 1; } if (!far || (frame + p.i) % 12 === 0) p.y = street.G(p.x, p.z) + (p.net ? p.net.lift : p.seat ? max(0, p.seat.y - street.G(p.seat.x, p.seat.z)) * clamp(2 - hypot(p.x - p.seat.x, p.z - p.seat.z)) : 0); }
    }
    draw(eye, dt);
  }

  // ---------------------------------------------------------------- for the game
  /** Where person i is and which way he faces. */
  function get(i, o = {}) { const p = F[i]; o.i = i; if (!p) return o; o.x = p.x; o.y = p.y; o.z = p.z; o.dx = cos(p.a); o.dz = -sin(p.a); o.seated = !!p.seated; o.h = (p.seated ? p.s.head[1] - p.s.hipY + M.SEAT + p.s.bum + .12 : p.s.head[1] + .12) * p.size; return o; }
  /** Calls f(person) for everyone within r of (x, z). */
  function near(x, z, r, f) { const o = {}; for (let i = 0; i < F.length; i++) { const p = F[i]; if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) f(get(i, o)); } }
  const RANK = { startled: 1, robbed: 2, pooped: 3 };
  function react(i, kind, from) {
    const p = F[i]; if (!p || !RANK[kind]) return; if (kind === 'pooped') p.splat = 1; if (p.act && (RANK[p.act.kind] > RANK[kind] || p.act.kind === kind && p.act.t < 2)) return; const g = from || eyeWas; p.act = { kind, t: 0, dir: [0, 0], go: atan2(-(g.z - p.z), g.x - p.x) }; if (p.seat) { const l = wrap(p.act.go - p.a) > 0 ? 1 : -1, r = k => free(p.x - sin(p.a) * .75 * k, p.z - cos(p.a) * .75 * k, .15), k = r(l) || !r(-l) ? l : -l; p.act.side = k > 0 ? p.a : p.a + PI; p.act.turn = k * PI * .55; } p.run = false; if (kind === 'robbed') take(i); if (p.base !== WALK && !p.seat) p.away = true;
  }
  function carry(i) { return F[i]?.food || null; }
  function take(i) { const p = F[i]; if (!p) return null; const f = p.food; p.food = null; return f; }
  /** The right palm in the world: food lies there. */
  function hand(i, o = {}) { const p = F[i]; if (!p) return o; let h = p.palm; if (p.slot < 0 || !h) { row(p, R3); h = api.palms.subarray(R3[0] * 3, R3[0] * 3 + 3); } const c = cos(p.a), s = sin(p.a), k = p.size; o.x = p.x + (-s * h[0] + c * h[2]) * k; o.y = p.y + h[1] * k; o.z = p.z + (-c * h[0] - s * h[2]) * k; return o; }
  return api;
}
/** Things sorted into square cells, to find those near a point. */
class Cells {
  constructor(s) { this.s = s; this.m = new Map(); }
  key(x, z) { return (Math.floor(x / this.s) + 2000) * 4096 + Math.floor(z / this.s) + 2000; }
  add(o) { const k = this.key(o.x, o.z), l = this.m.get(k); if (l) l.push(o); else this.m.set(k, [o]); }
  clear() { for (const l of this.m.values()) l.length = 0; }
  near(x, z, r, f) { const s = this.s, a = Math.floor((x - r) / s), b = Math.floor((x + r) / s), c = Math.floor((z - r) / s), d = Math.floor((z + r) / s); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = this.m.get((i + 2000) * 4096 + j + 2000); if (l) for (const o of l) f(o); } }
}
