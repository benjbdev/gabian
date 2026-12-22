// The player's gull: flight, walking, swimming, the chase camera; and the other gulls of the port.
import * as THREE from 'three';
import { makeMaterial } from './shading.js';
import { minHeight, outside, keepIn } from './zone.js';
import { Gulls, gullMaterial, pose, beat, headPoint, tipPoint, RIG } from './gullmodel.js';
const { min, max, abs, sin, cos, PI, hypot, sqrt, exp, atan2, sign } = Math, clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, wrap = a => atan2(sin(a), cos(a)), ease = (dt, k) => 1 - exp(-dt * k);
const SEA = .5, SIZE = 1.25, STAND = .176, FOOT = .13, PLAYER = { pos: new THREE.Vector3(0, -99, 0), speed: 0, active: false }, E = new THREE.Euler(0, 0, 0, 'YZX');
let MAT; const material = () => MAT ||= gullMaterial();

// ---------------------------------------------------------------- what one can stand on
/** Exact roof heights near the port, from the building meshes. Their arrays are dropped once on the GPU, so each tile is indexed (4 m cells) as it arrives. */
const ROOFS = new Map(), N = 128;
function indexRoofs(world, t) {
  if (!t.build || ROOFS.has(t) || abs(t.x + 256 - 215) > 1000 || abs(t.z + 256 + 650) > 850) return; const g = t.build.geometry, P = g.attributes.position.array, X = g.index?.array; if (!P || !X) return; const head = new Int32Array(N * N).fill(-1), next = [], tri = [], R = [];
  for (let k = 0; k < X.length; k += 3) { const a = X[k] * 3, b = X[k + 1] * 3, c = X[k + 2] * 3, ax = P[a], az = P[a + 2], bx = P[b], bz = P[b + 2], cx = P[c], cz = P[c + 2], den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (abs(den) < 1e-3) continue; const y = P[c + 1], e = P[a + 1] - y, f = P[b + 1] - y, o = R.length; // two barycentric planes and the height
    R.push((bz - cz) / den, (cx - bx) / den, (cz - az) / den, (ax - cx) / den, cx, cz, y, e, f); const cl = v => clamp(v / 4 | 0, 0, N - 1), i0 = cl(min(ax, bx, cx)), i1 = cl(max(ax, bx, cx)), j0 = cl(min(az, bz, cz)), j1 = cl(max(az, bz, cz)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { next.push(head[j * N + i]); tri.push(o); head[j * N + i] = next.length - 1; } }
  ROOFS.set(t, { R: Float32Array.from(R), head, next: Int32Array.from(next), tri: Int32Array.from(tri) });
}
const LISTEN = new WeakSet(), listen = world => { if (LISTEN.has(world)) return; LISTEN.add(world); for (const t of world.tiles.values()) if (t.state === 2) indexRoofs(world, t); world.addEventListener('tile', e => indexRoofs(world, e.detail)); };
/** The roof over a point, or -99. */
export function roofAt(world, x, z) {
  const t = world.tile(x, z); if (!t || !t.T) return -99; const q = ROOFS.get(t); if (!q) return world.roof(x, z); const { R, head, next, tri } = q, u = x - t.x, v = z - t.z; let y = -99;
  for (let e = head[clamp(v / 4 | 0, 0, N - 1) * N + clamp(u / 4 | 0, 0, N - 1)]; e >= 0; e = next[e]) { const o = tri[e], dx = u - R[o + 4], dz = v - R[o + 5], m = R[o] * dx + R[o + 1] * dz, n = R[o + 2] * dx + R[o + 3] * dz; if (m >= -1e-4 && n >= -1e-4 && m + n <= 1.0001) { const h = R[o + 6] + m * R[o + 7] + n * R[o + 8]; if (h > y) y = h; } }
  return y;
}
/** Metres from the shore, negative over water: from the 1 m ground map where it is loaded, which is what the terrain is drawn with. */
export function shore(world, x, z) {
  const t = world.tile(x, z), g = t?.gm; if (!g) return world.sea(x, z); const u = clamp(x - t.x, 0, 511.99), v = clamp(z - t.z, 0, 511.99), i = u | 0, j = v | 0, a = u - i, b = v - j, k = (j * 513 + i) * 4 + 2; return ((g[k] * (1 - a) + g[k + 4] * a) * (1 - b) + (g[k + 2052] * (1 - a) + g[k + 2056] * a) * b - 128) / 8;
}
/** Tops of bollards and lamps: [{x, y, z}]. */
function perches(street) {
  if (street.perches?.length) return street.perches; const d = street.data, G = street.G, out = []; if (!d || !G) return out;
  for (const [x, z] of d.bollard || []) out.push({ x, y: G(x, z) + .82, z, k: 'bollard' }); for (const [x, z, a] of d.lamp || []) out.push({ x: x + cos(a) * 1.5, y: G(x, z) + 7.22, z: z - sin(a) * 1.5, k: 'lamp' }); return out;
}
/** The cloth over the terraces: awnings (a slope from h0 at the wall to h1) and parasols (a low pyramid). Thin things: solid from above, a ceiling from below. */
class Covers {
  constructor(l) { this.m = new Map(); this.n = l.length; for (const c of l) { const r = hypot(c.w, c.d); c.C = cos(c.a); c.S = sin(c.a); for (let i = Math.floor((c.x - r) / 4); i <= Math.floor((c.x + r) / 4); i++) for (let j = Math.floor((c.z - r) / 4); j <= Math.floor((c.z + r) / 4); j++) { const k = i * 65536 + j; (this.m.get(k) || this.m.set(k, []).get(k)).push(c); } } }
  /** Calls f with the height of every cloth over a point. */
  at(x, z, f) { const l = this.m.get(Math.floor(x / 4) * 65536 + Math.floor(z / 4)); if (!l) return; for (const c of l) { const dx = x - c.x, dz = z - c.z, u = (dx * c.C - dz * c.S) / c.w, v = (dx * c.S + dz * c.C) / c.d, m = max(abs(u), abs(v)); if (m <= 1) f(c.y + (c.peak ? (2.29 + .56 * (1 - m)) * c.k : mix(c.h0, c.h1, v * .5 + .5))); } }
}
class Cells { constructor(s, l) { this.s = s; this.m = new Map(); for (const p of l) { const k = this.key(p.x, p.z); (this.m.get(k) || this.m.set(k, []).get(k)).push(p); } } key(x, z) { return Math.floor(x / this.s) * 65536 + Math.floor(z / this.s); }
  near(x, z, f) { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const l = this.m.get(this.key(x + i * this.s, z + j * this.s)); if (l) for (const p of l) f(p); } } }

// ---------------------------------------------------------------- drops, rings and loose feathers
class Spray {
  constructor(scene) {
    this.n = 900; this.i = 0; const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.a = ['iA', 'iB'].map(k => { const b = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4).fill(-99), 4); g.setAttribute(k, b); return b; }); g.instanceCount = this.n; this.t = 0;
    const m = this.m = new THREE.Mesh(g, makeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: this.u = { value: 0 } }, vs: `uniform float uT; in vec4 iA, iB; out vec2 vU; out vec3 vW; out float vA; flat out float vK; // iA start, time; iB velocity, kind: 0 drop, 1 ring, 2 feather, 3 mist
      void main(){ float t = uT - iA.w, k = iB.w; vU = position.xy; vK = k; vec4 w; if (k > .5 && k < 1.5){ float r = iB.x*(.25 + t*1.1); vA = smoothstep(1.8, 0., t); w = vec4(iA.xyz + vec3(position.x*r, .015, position.y*r), 1.); gl_Position = projectionMatrix*viewMatrix*w; }
        else if (k > 2.5){ float q = t/.7, r = mix(.10, .52, sqrt(clamp(q, 0., 1.)))*(.7 + .6*fract(iB.x*5.3 + iB.z*3.1)); vec3 p = iA.xyz + iB.xyz*(1. - exp(-t*3.))/3.; p.y += r*.25; vA = step(t, .7)*(1. - q)*smoothstep(0., .08, q); vW = p; w = viewMatrix*vec4(p, 1.); w.xy += position.xy*r*vec2(1.25, .8); gl_Position = projectionMatrix*w; if (t < 0. || t > .7) gl_Position = vec4(2., 2., 2., 1.); return; }
        else { float life = k > 1.5 ? 3.2 : 1.1; vec3 p = iA.xyz; float s; if (k > 1.5){ float q = 1. - exp(-t*2.5); p += iB.xyz*q*.4; p.y -= t*.35; p.xz += vec2(sin(t*3. + iB.x*9.), cos(t*2.6 + iB.z*9.))*.09; s = .020; } else { p += iB.xyz*t; p.y -= 4.9*t*t; s = .009 + .010*fract(iB.x*7.); } vA = step(t, life)*smoothstep(life, life*.6, t); w = viewMatrix*vec4(p, 1.); if (k < .5){ vec3 m = mat3(viewMatrix)*(iB.xyz - vec3(0., 9.8*t, 0.)); float ml = length(m.xy); vec2 d = ml > .01 ? m.xy/ml : vec2(0., 1.); w.xy += (d*position.y*(1. + min(ml*.5, 3.)) + vec2(-d.y, d.x)*position.x)*s*.62; vW = p; gl_Position = projectionMatrix*w; return; } float a = t*3.*step(1.5, k) + iB.x*9.; vec2 c = position.xy*vec2(1., k > 1.5 ? .38 : 1.6); w.xy += vec2(cos(a)*c.x - sin(a)*c.y, sin(a)*c.x + cos(a)*c.y)*s*(k > 1.5 ? 1. : 1.); vW = p; gl_Position = projectionMatrix*w; return; } vW = w.xyz; if (t < 0. || t > 9.) gl_Position = vec4(2., 2., 2., 1.); }`,
      fs: `in vec2 vU; in vec3 vW; in float vA; flat in float vK; out vec4 o; void main(){ float r = length(vU), a; vec3 c = vec3(.78)*(uAmb*1.1 + uSunCol*.45); if (vK > .5 && vK < 1.5){ float n = texture(uNoise, vU*.35 + .2).g; a = (smoothstep(.82, .93, r)*smoothstep(1., .95, r) + .5*smoothstep(.50, .60, r)*smoothstep(.72, .62, r))*(.35 + .5*n); } else if (vK > 2.5) a = exp(-r*r*3.2)*smoothstep(1., .2, r)*.045*smoothstep(.8, 2.6, distance(vW, uEye))*(.45 + texture(uNoise, vU*.22 + vW.xz*.13).g); else a = vK > 1.5 ? smoothstep(1., .85, r)*.95 : smoothstep(1., .3, r)*.75; a *= vA; if (a < .0015) discard; o = vec4(haze(c, vW), a); }` })); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 5; scene.add(m);
  }
  put(x, y, z, vx, vy, vz, k) { const i = this.i++ % this.n; this.a[0].setXYZW(i, x, y, z, this.t); this.a[1].setXYZW(i, vx, vy, vz, k); this.dirty = true; }
  splash(p, v, f) { const R = Math.random; this.put(p.x, SEA + .01, p.z, .5 + f * .8, 0, 0, 1); for (let i = 0; i < 12 + f * 40; i++) { const a = R() * 6.283, s = .3 + R() * (.6 + f * 1.4); this.put(p.x + cos(a) * .1, SEA + .02, p.z + sin(a) * .1, cos(a) * s + v.x * .12, .8 + R() * (1 + f * 3), sin(a) * s + v.z * .12, 0); } }
  feathers(p, n) { for (let i = 0; i < n; i++) this.put(p.x, p.y, p.z, Math.random() * 2 - 1, Math.random() * .8, Math.random() * 2 - 1, 2); }
  update(dt) { this.u.value = this.t += dt; if (this.dirty) { for (const a of this.a) a.needsUpdate = true; this.dirty = false; } }
}

/** Vapour drawn off the wing tips when the bird surges: two ribbons that hang in the air for a moment. */
class Trails {
  constructor(scene) {
    const N = this.N = 200, g = this.g = new THREE.BufferGeometry(), idx = []; this.p = new Float32Array(N * 4 * 3); this.d = new Float32Array(N * 4 * 3); this.k = new Float32Array(N * 4 * 3); this.pts = [[], []]; this.t = 0;
    for (let r = 0; r < 2; r++) for (let i = 0; i < N - 1; i++) { const a = (r * N + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aD', new THREE.BufferAttribute(this.d, 3)); g.setAttribute('aK', new THREE.BufferAttribute(this.k, 3));
    const m = this.m = new THREE.Mesh(g, makeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vs: `in vec3 aD, aK; out vec3 vW, vK; // aK: side, age 0 to 1, strength
      void main(){ vec3 c = cross(aD, normalize(cameraPosition - position)); float l = length(c); vec3 w = position + c/max(l, 1e-4)*aK.x*mix(.004, .050, aK.y); vW = w; vK = aK; gl_Position = projectionMatrix*viewMatrix*vec4(w, 1.); }`,
      fs: `in vec3 vW, vK; out vec4 o; void main(){ float e = 1. - vK.x*vK.x, n = texture(uNoise, vec2(vW.x + vW.z, vW.y)*.21).g, a = vK.z*e*e*smoothstep(1., .15, vK.y)*smoothstep(0., .10, vK.y)*mix(.35, 1.3, n)*.12*smoothstep(1.2, 3.2, distance(vW, uEye)); if (a < .004) discard; o = vec4(haze(vec3(.86)*(uAmb*1.1 + uSunCol*.5), vW), min(a, 1.)); }` })); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 6; m.visible = false; scene.add(m);
  }
  update(dt, tips, k) {
    const L = .55, N = this.N; this.t += dt; let any = false;
    for (let r = 0; r < 2; r++) { const q = this.pts[r]; if (dt > 0) q.unshift([tips[r].x, tips[r].y, tips[r].z, this.t, k]); if (q.length > 1 && Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1], q[0][2] - q[1][2]) > 4) q.length = 1; while (q.length > N || q.length && this.t - q[q.length - 1][3] > L) q.pop();
      const C = this.c ||= [], M = 4, at = (i, k) => (q[clamp(i, 0, q.length - 1)] || [0, -99, 0, 0, 0])[k], n = min(N, (q.length - 1) * M + 1);   // a smooth curve through the points
      for (let i = 0; i < N; i++) { const o = C[i] ||= [0, 0, 0, 0, 0], u = max(0, min(i, n - 1)) / M, a = min(u | 0, max(0, q.length - 2)), t = u - a, t2 = t * t, t3 = t2 * t; for (let k = 0; k < 5; k++) { const p0 = at(a - 1, k), p1 = at(a, k), p2 = at(a + 1, k), p3 = at(a + 2, k); o[k] = k > 2 ? mix(p1, p2, t) : .5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3); } }
      for (let i = 0; i < N; i++) { const a = C[i], b = C[min(i + 1, N - 1)], c = C[max(0, i - 1)], dx = c[0] - b[0], dy = c[1] - b[1], dz = c[2] - b[2], l = hypot(dx, dy, dz) || 1, age = clamp((this.t - a[3]) / L, 0, 1), st = i < n - 1 ? a[4] : 0; any ||= st > .01;
        for (let s = 0; s < 2; s++) { const o = ((r * N + i) * 2 + s) * 3; this.p[o] = a[0]; this.p[o + 1] = a[1]; this.p[o + 2] = a[2]; this.d[o] = dx / l; this.d[o + 1] = dy / l; this.d[o + 2] = dz / l; this.k[o] = s * 2 - 1; this.k[o + 1] = age; this.k[o + 2] = st; } } }
    this.m.visible = any; if (any) for (const n of ['position', 'aD', 'aK']) this.g.attributes[n].needsUpdate = true;
  }
  clear() { this.pts = [[], []]; this.m.visible = false; }
}

/** Soft contact shade under birds on their feet; the sun's own shadow map is too coarse for toes. */
class Shade {
  constructor(scene, cap) { const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); g.setIndex([0, 2, 1, 0, 3, 2]); this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.instanceCount = this.n = 0; this.cap = cap;
    const m = this.m = new THREE.Mesh(g, makeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vs: 'in vec4 iA; in vec2 iB; out vec2 vU; flat out float vS; void main(){ vU = position.xz; vS = iB.y; float c = cos(iA.w), s = sin(iA.w); vec2 p = position.xz*vec2(.20, .115)*iB.x; gl_Position = projectionMatrix*viewMatrix*vec4(iA.x + c*p.x + s*p.y, iA.y + .012, iA.z - s*p.x + c*p.y, 1.); }',
      fs: 'in vec2 vU; flat in float vS; out vec4 o; void main(){ float r = length(vU); vec2 f = (vU - vec2(.12, 0.))*vec2(1.9, 2.6); f.y = abs(f.y) - .62; float a = .42*pow(max(0., 1. - r), 1.4) + .42*smoothstep(.75, .1, length(f)); o = vec4(vec3(.012, .014, .02), a*vS); }' })); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 4; scene.add(m); }
  add(x, y, z, h, size, k) { if (this.n >= this.cap || k < .02) return; this.a.setXYZW(this.n, x, y, z, h); this.b.setXY(this.n++, size, k); }
  done() { this.g.instanceCount = this.n; this.m.visible = this.n > 0; this.a.needsUpdate = this.b.needsUpdate = true; this.n = 0; }
}

// ---------------------------------------------------------------- the player
export function makeGull({ scene, shadows, world, street, ctl, cam, el }) {
  listen(world); const g = new EventTarget(), V = () => new THREE.Vector3(), body = new Gulls(scene, shadows, material(), 0, 1), P = pose(SIZE, .37), spray = new Spray(scene), trails = new Trails(scene), tips = [V(), V()], shade = new Shade(scene, 1), send = (t, d) => g.dispatchEvent(new CustomEvent(t, { detail: d }));
  Object.assign(g, { active: false, pos: V(), vel: V(), dir: new THREE.Vector3(1, 0, 0), heading: 0, pitch: 0, speed: 0, bank: 0, state: 'fly', on: null, surfaces: [], stick: { x: 0, y: 0, flap: false, dive: false, brake: false, look: null }, beak: V(), vent: V(), pecking: 0, height: 0, rush: 0, scale: SIZE, pose: P, start, stop, update, peck, cry, poop, look, floor: (x, z) => floor(x, z), screened: (x, y, z) => { let c = false; for (let k = 0; k <= 8 && !c; k++) { const t = k / 8, Y = mix(g.pos.y, y, t) + (k < 8 ? .4 : 0); covers?.at(mix(g.pos.x, x, t), mix(g.pos.z, z, t), h => { if (above(h) && (k === 8 || Y > h)) c = true; }); } return c; } });          // screened: a cloth lies between that place and a bird above it, or only just leaves room
  let aimYaw = 0, aimPitch = 0, mouse = 9, camYaw = 0, camPitch = 0, camK = 1, camD = 3.4, camH = .6, camRoll = 0, fov = 60, amp = 0, ph = 0, phLast = 0, T = {}, vy = 0, air = false, stepv = 0, edge = 0, tables = null, posts = null, tableN = -1, yawRate = 0, time = 0, look0 = { t: 0, y: 0, h: 0 }, skim = 0, still = 0, hold = false, surge = 0, wasGo = false, lag = 0, mist = 0, covers = null, onCloth = false, clothAt = -9, goal = null, ban = null, braking = 0, far = null, ride = null, posted = 0; const glide = V(), kick = V(), pad = { b: [] };
  const tmp = V(), F = { h: 0, kind: 'ground', i: -1 };

  // ---- surfaces
  /** The cloth above a bird under it, or Infinity; and whether it counts as being above one: decided at the edge, by its height. */
  const above = y => g.pos.y > y - (onCloth ? .30 : .15), lidOver = (x, z) => { let l = Infinity; covers?.at(x, z, y => { if (y < l && !above(y)) l = y; }); return l; };
  /** The highest thing under (x, z), as { h, kind, i }. */
  function floor(x, z) {
    let h = world.ground(x, z), kind = 'ground', i = -1; if (h < 3 && shore(world, x, z) < 0) { h = SEA; kind = 'water'; } else h = max(h, SEA); const r = roofAt(world, x, z); if (r > h) { h = r; kind = 'roof'; }
    if (tables) tables.near(x, z, t => { const y = t.y + (t.top ?? .75); if (y > h && (t.x - x) ** 2 + (t.z - z) ** 2 < .17) { h = y; kind = 'table'; i = t.i; } }); if (posts) posts.near(x, z, p => { if (p.y > h && (p.x - x) ** 2 + (p.z - z) ** 2 < .06) { h = p.y; kind = 'post'; } });
    for (const f of g.surfaces) { const y = f(x, z, g.pos.y); if (y > h) { h = y; kind = 'surface'; } } covers?.at(x, z, y => { if (y > h && above(y)) { h = y; kind = 'cloth'; } }); F.h = h; F.kind = kind; F.i = i; return F;
  }
  const solid = (x, y, z) => floor(x, z).h > y;
  /** Away from whatever stands higher than y round (x, z). */
  function away(x, y, z, r) { let nx = 0, nz = 0; for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * PI, c = cos(a), s = sin(a); if (solid(x + c * r, y, z + s * r)) { nx -= c; nz -= s; } } const l = hypot(nx, nz); return l > .3 ? [nx / l, nz / l] : null; }
  function gather() { if (street.tables?.length && tableN !== street.tables.length) { tableN = street.tables.length; tables = new Cells(2, street.tables.map((t, i) => ({ x: t.x, y: t.y, z: t.z, top: t.top, i }))); } const boats = scene.userData.harbour?.perches; if (street.built && (!posts || posted !== (boats?.length || 0))) { posted = boats?.length || 0; posts = new Cells(2, [...perches(street), ...(boats || [])]); far = null; } if (street.covers?.length && covers?.n !== street.covers.length) covers = new Covers(street.covers);
    if (!far && tables && posts) { const l = []; for (const c of tables.m.values()) for (const t of c) l.push({ x: t.x, y: t.y + (t.top ?? .75), z: t.z, table: true }); for (const c of posts.m.values()) for (const p of c) l.push({ x: p.x, y: p.y, z: p.z }); far = new Cells(9, l); } }

  // ---- input
  const locked = () => document.pointerLockElement === el; let drag = null;
  /** Aim by dx, dy pixels. */
  function look(dx, dy, k = .0026) { dx = clamp(dx, -260, 260); dy = clamp(dy, -260, 260); aimYaw -= dx * k; aimPitch = clamp(aimPitch - dy * k * .8, -1.15, .85); mouse = 0; if (g.state === 'fly') aimYaw = g.heading + clamp(wrap(aimYaw - g.heading), -1.7, 1.7); }
  el.addEventListener('pointerdown', e => { if (!g.active || e.pointerType === 'touch') return; if (locked()) { if (e.button === 0) poop(); return; } drag = { id: e.pointerId, x: e.clientX, y: e.clientY, m: 0, b: e.button, t: performance.now() }; });
  addEventListener('pointermove', e => { if (!g.active) return; if (locked()) look(e.movementX, e.movementY); else if (drag && e.pointerId === drag.id) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.m += abs(dx) + abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (drag.m > 4) look(dx, dy, .0046); } });
  addEventListener('pointerup', e => { if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; if (!g.active || d.m > 6 || d.b !== 0) return; let p; try { p = g.noLock ? null : el.requestPointerLock?.(); } catch { p = null; } if (!p) { poop(); g.noLock = true; } else Promise.resolve(p).catch(() => { g.noLock = true; poop(); }); });
  ctl.addEventListener('key', e => { if (!g.active) return; const c = e.detail.code; if (c === 'KeyE') cry(); if (c === 'KeyF') poop(); });
  function input() {
    const k = (...c) => c.some(q => ctl.keys.has(q)) ? 1 : 0, s = g.stick, o = { x: k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + (s.x || 0), go: k('KeyW', 'ArrowUp'), back: k('KeyS', 'ArrowDown'), up: k('Space'), dive: k('ShiftLeft', 'ShiftRight'), y: s.y || 0, touch: abs(s.x || 0) + abs(s.y || 0) > .05 };
    if (s.flap) o.up = 1; if (s.dive) o.dive = 1; if (s.brake) o.back = 1; const p = navigator.getGamepads?.()[0]; if (p) { const d = v => abs(v || 0) < .16 ? 0 : v, b = i => p.buttons[i]?.pressed || p.buttons[i]?.value > .3, hit = i => { const n = b(i), w = pad.b[i]; pad.b[i] = n; return n && !w; }; o.x += d(p.axes[0]); o.y -= d(p.axes[1]); if (b(7)) o.go = 1; if (b(6)) o.back = 1; if (b(0)) o.up = 1; if (b(5) || b(1)) o.dive = 1; if (hit(2)) poop(); if (hit(3)) cry(); const lx = d(p.axes[2]), ly = d(p.axes[3]); if (lx || ly) look(lx * 11, ly * 8); }
    o.x = clamp(o.x, -1, 1); o.y = clamp(o.y, -1, 1); return o;
  }

  // ---- acts
  function peck() { if (T.peck > 0) return false; T.peck = .46; return true; }
  function cry() { if (T.cryWait > 0) return false; T.cry = g.state === 'fly' ? .75 : 1.25; T.cryWait = .55; send('cry'); return true; }
  function poop() { if (T.poopWait > 0) return false; T.poopWait = .32; T.poop = .3; aim(); send('poop', { pos: g.vent.clone(), vel: g.vel.clone() }); return true; }
  function start(x, y, z, h = 0) { gather(); g.pos.set(x, y, z); g.heading = aimYaw = camYaw = h; aimPitch = 0; g.pitch = 0; g.speed = 14; g.bank = 0; g.rush = surge = lag = 0; wasGo = false; trails.clear(); yawRate = 0; g.state = 'fly'; g.on = null; g.active = true; onCloth = false; clothAt = -9; goal = ban = ride = null; braking = 0; vy = 0; air = false; kick.set(0, 0, 0); camPitch = -.12; camK = 1; amp = 0; T = { peck: 0, cry: 0, cryWait: 0, poop: 0, poopWait: 0, bonk: 0, land: 0 }; P.tuck = P.legs = P.lean = 0; ctl.cancelTrip?.(); ctl.enabled = false; const f = floor(x, z); if (y < f.h + .6) { g.pos.y = f.h + STAND * SIZE; settle(f, true); } velocity(); show(0, input()); camera(0, true); }
  function stop() { g.active = false; g.rush = 0; trails.clear(); PLAYER.active = false; body.done(); shade.done(); drag = null; cam.fov = 62; cam.rotation.z = 0; if (locked()) document.exitPointerLock?.(); }
  function settle(f, quiet) { goal = null; ride = null; if (f.kind === 'surface') { let m = 1e9; for (const e of scene.userData.boats || []) { const d = hypot(e.x - g.pos.x, e.z - g.pos.z); if (d < e.r && d < m) { m = d; ride = { e, x: e.x, z: e.z, a: e.d[2] }; } } } const hard = g.speed; g.state = f.kind === 'water' ? 'water' : f.kind === 'ground' ? 'ground' : 'perch'; g.on = f.kind; g.table = f.i; T.land = .35; stepv = f.kind === 'table' || f.kind === 'post' ? 0 : min(4.5, g.speed * .42); if (f.kind === 'post') { posts.near(g.pos.x, g.pos.z, p => { if (hypot(p.x - g.pos.x, p.z - g.pos.z) < .3) { g.pos.x = p.x; g.pos.z = p.z; } }); } g.speed = stepv; g.pitch = 0; vy = 0; air = false; hold = true; aimPitch = clamp(aimPitch, -.4, .2); if (quiet) return; if (f.kind === 'water') { const q = clamp(hard / 26 + abs(g.vel.y) / 20, .15, 1); spray.splash(g.pos, g.vel, q); send('splash', { strength: q }); } send('land', { on: f.kind, speed: hard, table: f.i }); }
  function leave(s, up) { const water = g.state === 'water'; g.state = 'fly'; g.on = null; g.table = -1; g.speed = max(s, stepv); g.pitch = up; vy = 0; air = false; amp = 1; ph = phLast = PI * 1.9; kick.set(0, water ? 1.6 : 2.6, 0); T.off = .7; T.land = 0; if (water) { spray.splash(g.pos, g.vel, .2); } send('takeoff'); }
  function velocity() { g.dir.set(cos(g.heading) * cos(g.pitch), sin(g.pitch), -sin(g.heading) * cos(g.pitch)); }

  // ---- flight
  /** S held near something to stand on: picks the table, post or mast one is heading for and brings the bird down on it. True when it has taken over. */
  function home(dt, I) {
    if (!I.back || I.up || I.dive || T.off > 0) { goal = null; braking = 0; if (!I.back) ban = null; return false; } braking += dt; if (braking < .10 || g.speed > 19 || !far) return false; const p = g.pos;
    if (abs(I.x) > .4 && goal && hypot(goal.x - p.x, goal.z - p.z) > 1.2) goal = null;
    if (!goal) { let m = 1e9; far.near(p.x, p.z, q => {
      const dx = q.x - p.x, dz = q.z - p.z, d = hypot(dx, dz), u = p.y - q.y; if (q === ban || d > (q.table || q.y > 5 ? 8.5 : 4.5) || u < -.5 || u > 1.4 + d * 1.2) return; const e = abs(wrap(atan2(-dz, dx) - (abs(I.x) > .4 ? g.heading - I.x * .5 : mouse < 1 ? aimYaw : g.heading))); if (e > (q.table ? .95 : .6) && d > 1.3) return; const s = d + e * 6 + abs(u) * .3; if (s >= m) return;
      for (const k of [.35, .7]) if (floor(p.x + dx * k, p.z + dz * k).h > p.y - u * k + .15) return; let lid = false; covers?.at(q.x, q.z, y => { if (above(y) && y > q.y) lid = true; }); if (lid) return; m = s; goal = q; });
      if (!goal && g.vel.y < 1) { const C = cos(g.heading), N = -sin(g.heading), w = clamp(g.speed * .5 + (p.y - SEA) * .5, 2, 6); for (let t = 1.2; t < 8.5; t += .4) { const x = p.x + C * t, z = p.z + N * t, f = floor(x, z), h = f.h, u = p.y - h; if (f.kind !== 'surface' || u < .1 || u > 1.4 + t * 1.1 || abs(t - w) >= m) continue; let flat = true; for (const [a, b] of [[.4, 0], [-.4, 0], [0, .4], [0, -.4]]) if (abs(floor(x + a, z + b).h - h) > .16) flat = false; if (flat) { m = abs(t - w); goal = { x, y: h, z }; } } }          // a deck or a jetty with room to stand
      if (goal) { goal.t = 0; glide.copy(g.vel); } }
    if (!goal) return false; if ((goal.t += dt) > 3.2) { ban = goal; goal = null; return false; }
    const dx = goal.x - p.x, dz = goal.z - p.z, d = hypot(dx, dz), top = goal.y + FOOT * SIZE, v = g.vel.copy(glide), s = min(max(g.speed, 3), .5 + d * 1.9), rise = clamp((top + min(.45, d * .30) - p.y) * 4, -4.5, 3), k = ease(dt, 7);
    if (d < .16 && p.y < top + .14 && floor(goal.x, goal.z).h < goal.y - .35) { ban = goal; goal = null; return false; }          // it has sailed on
    if (d < .16 && p.y < top + .14) { p.set(goal.x, top, goal.z); onCloth = false; settle(floor(p.x, p.z)); return true; }
    v.x += (dx / (d || 1) * s - v.x) * k; v.z += (dz / (d || 1) * s - v.z) * k; v.y += (rise - v.y) * k; kick.set(0, 0, 0); g.speed = max(2.5, hypot(v.x, v.z)); if (d > .35) g.heading += clamp(wrap(atan2(-dz, dx) - g.heading) * 5, -4, 4) * dt; aimYaw = g.heading + wrap(aimYaw - g.heading) * exp(-dt * 3); g.pitch += (clamp(v.y / max(g.speed, 4), -.4, .3) - g.pitch) * ease(dt, 6); g.bank *= exp(-dt * 5); yawRate *= exp(-dt * 6); glide.copy(v); return true;
  }
  function fly(dt, I) {
    const p = g.pos, v = g.speed, fast = smooth(10, 38, v), f0 = floor(p.x, p.z), high = g.height = p.y - f0.h, over = f0.kind;
    // turning: keys bank the bird; the mouse sets a heading it banks towards
    let x = -I.x, e = wrap(aimYaw - g.heading); if (abs(I.x) < .05) x = clamp(e * 2.1, -1, 1) * smooth(0, .04, abs(e)); const maxB = mix(.80, 1.18, fast), want = x * maxB; g.bank += (want - g.bank) * ease(dt, abs(want) > abs(g.bank) ? 5.2 : 6.5); yawRate = g.bank / maxB * mix(2.35, 1.30, fast) * (I.back ? 1.25 : 1); g.heading += yawRate * dt; if (abs(I.x) >= .05) { aimYaw += yawRate * dt; aimYaw = g.heading + wrap(aimYaw - g.heading) * exp(-dt * 5); }
    // pitch: Space climbs, Shift dives, the mouse aims, and otherwise it levels out
    if (!locked() && mouse > .5 && !drag || mouse > 4) aimPitch *= exp(-dt * 1.6); let tp = aimPitch + I.y * (I.y < 0 ? .9 : .6); if (I.up) tp = max(tp, 0) * .5 + .60; if (I.dive) tp = min(tp, 0) * .4 - .98; if (I.back && !I.dive) tp = clamp(tp, -.55, .25) + (high > 6 ? 0 : -.05); tp = clamp(tp, -1.25, .95);
    if (tp > 0) tp = min(tp, max(.02, (v - 6.5) * .13)); const sink = max(.01, -g.vel.y), tts = high / sink; if (!I.back && v > 15 && tts < .62 && !(over === 'water' && (I.dive || aimPitch < -.4)) && over !== 'table') tp = max(tp, mix(.10, g.pitch, smooth(.15, .62, tts)));
    g.pitch += (tp - g.pitch) * ease(dt, tp > g.pitch ? 3.6 + v * .03 : 3.3);
    // speed: weight along the path, drag, and the beat of the wings
    if (I.go > .5 && !wasGo && !(T.surgeWait > 0) && !I.back) { T.surge = 1.15; T.surgeWait = 1.7; ph = phLast = PI * 1.85; send('rush', { speed: v }); if (over === 'water' && high < 3) spray.splash(p, g.vel, .5); } wasGo = I.go > .5; if (I.back) T.surge = 0;
    { const u = 1.15 - (T.surge || 0); surge = T.surge > 0 ? smooth(.04, .26, u) * smooth(1.15, .62, u) : 0; } const work = max(I.up, I.go), slow = I.back, dive = I.dive && !slow; let gl = .075 * (1 - .85 * work) + (slow ? .05 : 0), path = g.pitch - gl * (g.pitch > -.4 ? 1 : 0), a = -9.81 * sin(path) - .0040 * v * v * (dive ? .92 : 1); if (I.go) a += 1.85 + 6 * clamp((22 - v) / 7, -.3, 1); a += surge * 19 * smooth(40, 27, v); if (I.up) a += 6.6 * clamp((17 - v) / 3.4, 0, 1); if (slow) a -= 2.5 + .028 * v * v; if (v < 9 && !slow) a += (9 - v) * 1.4; g.speed = clamp(v + a * dt, slow ? 4.2 : 5, 44);
    const mush = max(0, 8.2 - g.speed) * (slow ? .50 : .22) * (I.up ? 0 : 1); g.pitch = clamp(g.pitch, -1.25, .95); velocity(); g.vel.set(cos(g.heading) * cos(path), sin(path), -sin(g.heading) * cos(path)).multiplyScalar(g.speed); g.vel.y -= mush; g.vel.add(kick); kick.multiplyScalar(exp(-dt * 2.4));
    if (home(dt, I) && g.state !== 'fly') return;
    // wings
    const hover = g.speed < 9.5, beatWant = I.up || I.go && g.speed < 23.5 || T.off > 0 || T.surge > .25 || hover && !dive ? 1 : 0, rate = T.surge > 0 ? 4.3 : I.up ? 3.7 : hover ? 4.1 : 3.0; amp += (beatWant * (1 + .14 * surge) - amp) * ease(dt, T.surge > 0 ? 14 : beatWant ? 7 : 4); if (amp > .06) { ph += dt * 2 * PI * rate; if (Math.floor(ph / (2 * PI)) > Math.floor(phLast / (2 * PI)) && amp > .4) send('flap', { strength: clamp(amp * (hover || I.up ? 1 : .7), 0, 1) }); phLast = ph; }
    move(dt, I); bounds(dt);
  }
  function move(dt, I) {
    const p = g.pos, n = max(1, Math.ceil(g.vel.length() * dt / .3)), h = dt / n; for (let i = 0; i < n; i++) {
      let ny = p.y + g.vel.y * h; const vx = g.vel.x, vz = g.vel.z, l = hypot(vx, vz) || 1, nx = p.x + vx * h, nz = p.z + vz * h, a = floor(nx + vx / l * .34, nz + vz / l * .34), ah = a.h, low = p.y - FOOT * SIZE;
      // a wall: a step too high to skip over
      if (ah > ny - FOOT * SIZE && ah - low > .75) { let w = away(p.x, max(low + .7, p.y), p.z, .75) || [-vx / l, -vz / l], into = vx * w[0] + vz * w[1]; if (into > -.2) { w = [-vx / l, -vz / l]; into = -l; }
        if (ah - low < 1.7 && g.vel.y > -4) { p.y += min(ah - low, 9 * h + .02); g.vel.y = max(g.vel.y, 2.5); continue; }                     // help over a parapet
        bounce(w[0], w[1], into); continue; }
      let hit = false; for (const c of ctl.colliders || street.colliders || []) { const dx = nx - c.x, dz = nz - c.z, r = c.r + .24; if (abs(dx) < r && abs(dz) < r && ny < c.top && dx * dx + dz * dz < r * r) { const d = hypot(dx, dz) || 1, into = (vx * dx + vz * dz) / d; if (into < 0) { bounce(dx / d, dz / d, into); hit = true; } break; } } if (hit) continue;
      const top = g.ceiling?.(nx, nz, p.y) ?? 1e9; if (ny > top - .42) { ny = min(ny, max(p.y, top - .42)); g.vel.y = min(g.vel.y, 0); } { const lid = lidOver(nx, nz) - .30; if (ny > lid) { ny = max(lid, min(ny, p.y - 5 * h)); g.vel.y = min(g.vel.y, 0); } } p.set(nx, ny, nz); const f = floor(nx, nz), gap = p.y - f.h - FOOT * SIZE; if (f.kind === 'cloth') clothAt = time; onCloth = time - clothAt < .22; if (gap < 0) { touch(f, I); if (g.state !== 'fly') return; }
    }
  }
  function bounce(nx, nz, into) {
    const hard = -into, v = g.vel, p = g.pos; v.x -= nx * into * 1.35; v.z -= nz * into * 1.35; const s = max(hypot(v.x, v.z), 3.5); g.heading = atan2(-v.z, v.x); g.speed = max(5, s); g.pitch *= .5; aimYaw = g.heading + wrap(aimYaw - g.heading) * .15; mouse = min(mouse, 1); kick.x += nx * min(2.5, .6 + hard * .12); kick.z += nz * min(2.5, .6 + hard * .12); p.x += nx * .04; p.z += nz * .04; g.bank *= .4;
    if (hard > 4.5 && T.bonk <= 0) { T.bonk = .5; spray.feathers(p, 3 + min(8, hard * .4 | 0)); send('bonk', { strength: clamp(hard / 25, .1, 1) }); }
  }
  function touch(f, I) {
    const v = g.speed, down = -g.vel.y, water = f.kind === 'water'; g.pos.y = f.h + FOOT * SIZE;
    if (f.kind === 'cloth' && !I.back && v > 7.5) { g.speed *= .985; g.pitch = max(g.pitch, .04); g.vel.y = max(g.vel.y, .3); if (down > 5) kick.y = max(kick.y, 1.8); if (aimPitch < 0) aimPitch *= .8; return; }                     // cloth gives, and lets one slide over
    if ((f.kind === 'table' || f.kind === 'post') && !I.back && v > 6.5 && down < 7) { g.speed *= .998; g.pitch = max(g.pitch, .03); g.vel.y = max(g.vel.y, .3); if (aimPitch < 0) aimPitch *= .8; return; }          // passing over tables without braking is no landing: the feet brush them
    if (water ? v < 15.5 || I.back || down > 6 : v < 15.5 || I.back) { if (T.off > .35) { kick.y = max(kick.y, 1.5); return; } settle(f); return; }
    if (down > 7 && T.bonk <= 0) { T.bonk = .5; g.speed *= .72; kick.y = 2.5; spray.feathers(g.pos, 5); send('bonk', { strength: clamp(down / 25, .1, 1) }); } else { g.speed *= .996; if (water && time - skim > .16) { skim = time; spray.splash(g.pos, g.vel, .08); } } g.pitch = max(g.pitch, .07); g.vel.y = max(g.vel.y, .4); if (aimPitch < 0) aimPitch *= .6;
  }
  function bounds(dt) {
    const p = g.pos, lo = max(world.ground(p.x, p.z), SEA) + minHeight(p.x, p.z), out = outside(p.x, p.z); if (out > 0 && p.y < lo) { p.y += min(lo - p.y, min(15, 2 + (lo - p.y) * 1.5) * dt); g.pitch = max(g.pitch, mix(g.pitch, .22, ease(dt, 4))); if (aimPitch < 0) aimPitch *= exp(-dt * 3); if (time - edge > 2.5) { edge = time; send('edge'); } }
    if (p.y > 900) { p.y = 900; g.pitch = min(g.pitch, 0); } p.x = clamp(p.x, -5000, 5000); p.z = clamp(p.z, -5000, 5900);
  }

  // ---- on foot and afloat
  function walk(dt, I) {
    if (ride) { const { e } = ride, da = e.d[2] - ride.a, c = cos(da), s = sin(da), x = g.pos.x - ride.x, z = g.pos.z - ride.z; if (da || e.x !== ride.x || e.z !== ride.z) { g.pos.x = e.x + c * x + s * z; g.pos.z = e.z - s * x + c * z; g.heading += da; aimYaw += da; } ride.x = e.x; ride.z = e.z; ride.a = e.d[2]; if (hypot(x, z) > e.r + 1) ride = null; }        // aboard something that sails
    const p = g.pos, water = g.state === 'water', post = g.on === 'post', off = water ? .045 * SIZE : STAND * SIZE, go = I.go - (hold ? 0 : I.back * .45) + (I.touch ? I.y : 0), run = I.dive ? 2.4 : 1; if (!I.back) hold = false; if (T.land <= .1 && I.up) { const sp = p.y - floor(p.x, p.z).h > 3 ? 8 : 6.2; leave(sp, .42); return; }
    const turn = -I.x * (water ? 1.9 : 2.9); g.heading += turn * dt; aimYaw += turn * dt; yawRate = turn; if (abs(I.x) < .05 && go > .1) { const e = wrap(aimYaw - g.heading); g.heading += clamp(e * 6, -4, 4) * dt; } else if (mouse > 3 && abs(go) > .1) aimYaw = g.heading + wrap(aimYaw - g.heading) * exp(-dt * 2);
    const top = water ? 1.35 : 1.25; stepv += ((post ? 0 : go * top * run) - stepv) * ease(dt, water ? 1.8 : abs(stepv) > 1.8 * run ? 3.4 : 9); let vx = cos(g.heading) * stepv, vz = -sin(g.heading) * stepv; const at = floor(p.x, p.z), here = at.h, feet = p.y - off;
    if (abs(stepv) > .02) { const s = sign(stepv), ax = p.x + vx * dt + cos(g.heading) * .16 * s, az = p.z + vz * dt - sin(g.heading) * .16 * s, f = floor(ax, az), rise = f.h - feet, reach = water ? 1.0 : .62;
      if (rise > reach) { const n = away(p.x, feet + reach, p.z, .34) || [-cos(g.heading) * s, sin(g.heading) * s], into = vx * n[0] + vz * n[1]; if (into < 0) { vx -= n[0] * into; vz -= n[1] * into; } p.x += n[0] * dt * .4; p.z += n[1] * dt * .4; if (floor(p.x + vx * dt, p.z + vz * dt).h - feet > reach) { vx = vz = 0; stepv *= exp(-dt * 12); } }
      else if (rise > .07 && !air) { air = true; vy = sqrt(2 * 9.81 * (rise + .10)); send('hop'); } }
    for (const c of ctl.colliders || street.colliders || []) { const dx = p.x - c.x, dz = p.z - c.z, r = c.r + .12, d = hypot(dx, dz); if (d < r && feet < c.top - .05 && d > 1e-4) { p.x = c.x + dx / d * r; p.z = c.z + dz / d * r; } }
    p.x += vx * dt; p.z += vz * dt; const kept = !!keepIn(p); if (kept && time - edge > 2.5) { edge = time; send('edge'); } const f = floor(p.x, p.z), h = f.h + (f.kind === 'water' ? .045 * SIZE : STAND * SIZE);
    if (!air && p.y - h > .10) { air = true; vy = min(vy, .4); } if (air) { vy = max(vy - 9.81 * dt, -2.3); p.y += vy * dt; if (p.y - h > 6) { leave(6.5, -.05); kick.y = 0; return; } if (p.y <= h && vy <= 0) { air = false; p.y = h; vy = 0; T.land = .18; } }
    else p.y += (h - p.y) * ease(dt, 26); if (!air) { const was = g.state; g.state = f.kind === 'water' ? 'water' : f.kind === 'ground' ? 'ground' : 'perch'; g.on = f.kind; g.table = f.i; onCloth = f.kind === 'cloth'; if (g.state === 'water' && was !== 'water') { spray.splash(p, g.vel, .1); send('splash', { strength: .15 }); } }
    if (water) { p.y = h + sin(time * 1.7) * .008; if (abs(stepv) > .4 && time - skim > .55) { skim = time; spray.put(p.x, SEA + .01, p.z, .28, 0, 0, 1); } } g.speed = abs(stepv); g.vel.set(vx, vy, vz); g.dir.set(cos(g.heading), 0, -sin(g.heading)); g.height = p.y - f.h - off; g.bank += (0 - g.bank) * ease(dt, 9); g.pitch += (0 - g.pitch) * ease(dt, 9); amp += ((air ? .8 : 0) - amp) * ease(dt, 10); if (amp > .1) { ph += dt * 2 * PI * 4; }
  }

  // ---- posture
  function show(dt, I) {
    const flying = g.state === 'fly', water = g.state === 'water', v = g.speed, D = (k, w, s) => { P[k] += (w - P[k]) * (dt ? ease(dt, s) : 1); }, low = flying && g.height < 5 && v < 13, brake = flying && (I.back || low && v < 9), dive = flying && !I.back && smooth(-.35, -.9, g.pitch) * (I.up ? 0 : 1), open = flying || air;
    if (open) { const gust = sin(time * 1.3) * .5 + sin(time * 2.9 + 1) * .3; beat(P, ph, amp, .03 + gust * .035 + (brake ? .22 : 0), max(dive * .92, .10 + .05 * sin(time * .7) + smooth(20, 34, v) * .30 + g.rush * (1 - min(1, amp)) * .22, (1 - P.tuck) < .5 ? .6 : 0) * (brake ? .1 : 1)); P.bend += abs(yawRate) * .10 + (v > 24 ? sin(time * 41) * .025 * smooth(24, 42, v) : 0); P.twist += brake ? .22 : 0; P.asym += (clamp(g.bank * -.5 + sin(time * 2.1) * .06, -1, 1) - P.asym) * ease(dt, 8); } else { P.arm *= exp(-dt * 8); P.fold += (.9 - P.fold) * ease(dt, 14); P.asym *= exp(-dt * 8); }
    D('tuck', open ? 0 : T.land > .12 ? .25 : 1, open ? 13 : 8); D('spread', brake || T.land > 0 && !water ? 1 : flying ? clamp(.10 + abs(g.bank) * .38 + (I.up ? .25 : 0) - dive, 0, 1) : air ? .7 : .02, 7); D('tail', brake ? -.45 : flying ? clamp((T.dp || 0) * .3, -.3, .3) + (T.poop > 0 ? .55 : 0) : water ? .12 : T.poop > 0 ? .5 : .04, 9); D('legs', flying ? brake && g.height < 9 || T.off > .35 || T.peck > 0 ? 1 : 0 : water ? .15 : 1, flying ? 5 : 14);
    // head: level and steady whatever the body does
    look0.t -= dt; if (look0.t < 0) { look0.t = .5 + Math.random() * (flying ? 2.6 : 2.0); look0.y = (Math.random() - .5) * (flying ? .5 : 1.7); look0.h = (Math.random() - .5) * .25; } const moving = !flying && v > .15, bodyP = flying ? g.pitch * .92 + .05 + (brake ? .38 : 0) + (I.up ? .10 : 0) - surge * .10 : water ? .06 : .20; let lean = bodyP, neck = flying ? .04 : water ? .52 : .50, head = flying ? clamp(-lean * .55, -.35, .4) - .04 : -lean - neck + .04 + look0.h * (moving ? 0 : 1), yaw = flying ? clamp(yawRate * .22, -.5, .5) + look0.y * (I.dive ? 0 : .5) : moving ? clamp(yawRate * .1, -.4, .4) : look0.y, stretch = 0, bill = 0;
    if (moving && !water) { stretch = .012 * sin(P.step * 4 * PI) - .004; lean -= .05 * min(1, v); neck -= .08; head += .13; } if (!flying) still = moving ? 0 : still + dt; const tall = smooth(2, 5, still) * .5 + .5;
    if (!flying && !moving) { neck *= mix(.8, 1.06, tall); stretch += .008 * (tall - .5); }
    if (T.peck > 0) { const q = sin(PI * (1 - T.peck / .46)) ** .7; g.pecking = q; if (flying) { neck = mix(neck, -.75, q); head = mix(head, -.35, q); stretch = .03 * q; } else { lean = mix(lean, water ? -.12 : -.36, q); neck = mix(neck, -.56, q); head = mix(head, -.38, q); stretch = mix(stretch, .035, q); } yaw *= 1 - q; bill = .38 * smooth(.25, .8, q) * (T.peck > .2 ? 1 : .2); } else g.pecking = 0;
    if (T.cry > 0) { if (flying) { bill = .42 + .10 * sin(time * 38); head += .16; stretch += .012; } else { const q = 1.25 - T.cry, k = smooth(0, .2, q) * smooth(1.25, 1.0, q), up = smooth(.25, .5, q); neck = mix(neck, mix(-.05, .85, up), k); head = mix(head, mix(-.25, .15, up), k); stretch = mix(stretch, .028, k); bill = k * (.30 + .22 * abs(sin(q * 15))); yaw *= 1 - k; } }
    D('neck', neck, 14); D('head', head, 14); P.yaw += (yaw - P.yaw) * (dt ? ease(dt, 16) : 1); D('stretch', stretch, 20); D('bill', bill, 30); if (flying) P.stretch += surge * .006; T.dp = (g.pitch - (T.lp ?? g.pitch)) / max(dt, .005); T.lp = g.pitch; if (T.peck > 0) { P.neck = neck; P.head = head; }
    P.lean += (lean - P.lean) * (dt ? ease(dt, flying ? 9 : 12) : 1); P.high = STAND; const amt = clamp(abs(stepv) / .7, 0, 1.45); if (!flying && !air) { P.stride += (min(1.25, amt) - P.stride) * ease(dt, 12); P.step = (P.step + stepv * dt / (.242 * max(.55, P.stride) * SIZE) + 1) % 1; if (abs(yawRate) > .5 && amt < .2) { P.stride = max(P.stride, .35); P.step = (P.step + dt * 1.6) % 1; } } else P.stride *= exp(-dt * 9);
    // the ground falls away under a bird about to land: legs reach for it
    if (flying) P.high = STAND + .015; const bob = flying ? -.022 * cos(ph + .5) * amp : !air && !water ? .006 * abs(sin(P.step * 2 * PI)) * P.stride : 0; P.pos.copy(g.pos); P.pos.y += bob * SIZE; E.set(-g.bank * (flying ? 1 : .3) + (water ? sin(time * 1.3) * .03 : !flying ? sin(P.step * 2 * PI) * .055 * P.stride : 0), g.heading, P.lean, 'YZX'); P.q.setFromEuler(E); aim(); if (!flying && T.peck > 0) for (let i = 0, y = g.pos.y - (water ? .10 : STAND - .004) * SIZE; i < 3 && g.beak.y < y; i++) { P.neck += (y - g.beak.y) / (.24 * SIZE); aim(); } body.add(P); body.done(); if (!flying && !water && g.on !== 'post') shade.add(g.pos.x, g.pos.y - g.height - STAND * SIZE, g.pos.z, g.heading, SIZE, smooth(.5, 0, g.height)); shade.done();
  }
  /** Low and fast over the water: the down-wash lifts spray behind the bird. */
  function wash(dt) {
    if (g.state !== 'fly' || g.height > 2.6 || g.speed < 17 || shore(world, g.pos.x, g.pos.z) > -.5 || g.pos.y - SEA > 3.4) return; mist += dt * 620 * smooth(2.6, .4, g.height) * smooth(17, 30, g.speed); const R = Math.random, vx = g.vel.x, vz = g.vel.z;
    while (mist > 1) { mist--; const s = R() < .5 ? 0 : 1, t = tips[s], u = R(), x = mix(g.pos.x, t.x, .35 + u * .75), z = mix(g.pos.z, t.z, .35 + u * .75), w = s ? 1 : -1, l = hypot(vx, vz) || 1, o = .5 + R() * 1.1; spray.put(x - vx * .02, SEA + .02, z - vz * .02, vx * .62 + vz / l * w * -o, .9 + R() * 1.9, vz * .62 + vx / l * w * o, 0); if (R() < 0) spray.put(x, SEA + .04, z, vx * 2.1 + vz / l * w * -o * .6, .7 + R() * .9, vz * 2.1 + vx / l * w * o * .6, 3); }
    if (time - skim > .13) { skim = time; send('skim', { x: g.pos.x, z: g.pos.z, strength: .35 * smooth(2.6, .4, g.height) }); }
  }
  function aim() { headPoint(P, g.beak); tmp.set(...RIG.vent).multiplyScalar(SIZE).applyQuaternion(P.q); g.vent.copy(P.pos).add(tmp); }

  // ---- camera
  function camera(dt, now) {
    const flying = g.state === 'fly', v = g.speed, k = r => now ? 1 : ease(dt, r), hand = mouse < 1.2; mouse += dt; const lead = flying ? yawRate * .10 : 0; camYaw += wrap(aimYaw + lead - camYaw) * k(hand ? 16 : flying ? 4.2 : 3.4);
    const wp = flying ? mix(g.pitch * .72, aimPitch, hand || locked() && mouse < 4 ? .75 : .0) - .13 : aimPitch * .9 - .16; camPitch += (wp - camPitch) * k(hand ? 14 : 4.5); const near = !flying; camD += ((near ? g.state === 'water' ? 1.9 : 1.55 : 2.35 + v * .036 + surge * .75) - camD) * k(near ? 2.6 : surge > .02 ? 5 : 2.2); camH += ((near ? .34 : .46 + v * .004) - camH) * k(2.6); camRoll += ((flying ? -g.bank * .20 : 0) - camRoll) * k(4.5); fov += ((flying ? 60 + 18 * smooth(13, 41, v) + 9 * g.rush : 58) - fov) * k(surge > .02 ? 5.5 : 2.8);
    const cp = cos(camPitch), dx = cos(camYaw) * cp, dy = sin(camPitch), dz = -sin(camYaw) * cp, px = g.pos.x, py = g.pos.y + camH, pz = g.pos.z; let free = 1; const N = 9, m = .22, sx = sin(camYaw) * m, sz = cos(camYaw) * m;
    for (let i = 2; i <= N; i++) { const t = i / N, x = px - dx * camD * t, y = py - dy * camD * t, z = pz - dz * camD * t; const hs = max(floor(x, z).h, floor(x + sx, z + sz).h, floor(x - sx, z - sz).h); if (hs + .16 > y && hs - y > .5) { free = (i - 1.4) / N; break; } }
    camK = now ? free : free < camK ? mix(camK, free, ease(dt, 30)) : mix(camK, free, ease(dt, 2.4)); if (camK > free + .12) camK = free + .12; const d = camD * max(.24, camK); let x = px - dx * d, z = pz - dz * d, y = py - dy * d + (1 - camK) * .25; const fl = floor(x, z).h; if (fl - y < 1.5) y = max(y, fl + .26); for (let q = d; q > .2 && floor(x, z).h > y; ) { q *= .7; x = px - dx * q; y = py - dy * q + .1; z = pz - dz * q; } const lift = y - (py - dy * d), pitch = camPitch - lift * .22 / max(d, 1);
    const sh = flying ? smooth(28, 43, v) * .0022 + surge * .0016 + T.bonk * .02 : 0; { const lid = lidOver(x, z) - .14; if (y > lid && lid > g.pos.y) y = lid; } ctl.place(x, y, z, camYaw - PI / 2 + sin(time * 47) * sh, pitch + sin(time * 39 + 1) * sh); cam.rotation.z = camRoll; cam.fov = fov;
  }
  function update(dt) {
    spray.update(dt); if (!g.active) return; time += dt; gather(); for (const k of ['peck', 'cry', 'cryWait', 'poop', 'poopWait', 'bonk', 'land', 'off', 'surge', 'surgeWait']) if (T[k] > 0) T[k] = max(0, T[k] - dt); const I = input(); if (g.state === 'fly') fly(dt, I); else { walk(dt, I); surge = T.surge = 0; wasGo = I.go > .5; } { const f = g.state === 'fly' ? max(surge, smooth(27, 41, g.speed) * .8) : 0; g.rush += (f - g.rush) * ease(dt, f > g.rush ? 9 : 2.6); } g.heading = wrap(g.heading); aimYaw = g.heading + wrap(aimYaw - g.heading); show(dt, I); tipPoint(P, 1, tips[0]); tipPoint(P, -1, tips[1]); trails.update(dt, tips, g.state === 'fly' ? smooth(.12, .7, g.rush) : 0); wash(dt); camera(dt); PLAYER.pos.copy(g.pos); PLAYER.speed = g.speed; PLAYER.active = true;
  }
  g.spray = spray; g.trails = trails; Object.defineProperty(g, 'aim', { get: () => [aimYaw, aimPitch] }); Object.defineProperty(g, "goal", { get: () => goal }); return g;
}

// ---------------------------------------------------------------- the others
/** About 160 gulls: circling over the port, gliding along the quays, standing about, afloat. */
export function makeFlock({ scene, shadows, world, street, n = 160 }) {
  listen(world); const L = [6, 34, 110, 160].map((cap, q) => new Gulls(scene, shadows, material(), q, cap)), shade = new Shade(scene, 60), birds = [], api = { birds, built: false, update, scare, get tris() { return L.reduce((s, l) => s + l.g.instanceCount * l.tris, 0); } }; let seed = 911, spots = [], quay = [], time = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[rnd() * a.length | 0], range = (a, b) => a + rnd() * (b - a);
  function build() {
    const G = street.G, post = perches(street), lamps = post.filter(p => p.k !== 'bollard'), bol = post.filter(p => p.k === 'bollard' || !p.k), clear = (x, z) => !street.colliders.some(c => hypot(c.x - x, c.z - z) < c.r + .4) && !street.tables.some(t => hypot(t.x - x, t.z - z) < 1.2) && roofAt(world, x, z) < G(x, z) + .1, S = (x, y, z, k) => spots.push({ x, y, z, k, a: rnd() * 6.283, by: null });
    for (let i = 0; i < 26 && bol.length; i++) { const p = pick(bol); S(p.x, p.y, p.z, 'post'); } for (let i = 0; i < 26 && lamps.length; i++) { const p = pick(lamps); S(p.x, p.y, p.z, 'post'); }
    const market = []; for (let i = 0, t = 0; i < 34 && t < 900; t++) { const x = range(585, 640), z = range(-790, -745); if (world.sea(x, z) > 1.5 && shore(world, x, z) > 1.5 && clear(x, z) && !market.some(m => hypot(m[0] - x, m[1] - z) < .9)) { market.push([x, z]); S(x, G(x, z), z, 'ground'); i++; } }
    for (let i = 0, t = 0; i < 26 && t < 3000; t++) { const x = range(-200, 700), z = range(-960, -420), r = world.roof(x, z); if (r < G(x, z) + 6) continue; let bx = x, bz = z, by = -99; for (let k = 0; k < 40; k++) { const qx = x + range(-5, 5), qz = z + range(-5, 5), y = roofAt(world, qx, qz); if (y > by) { by = y; bx = qx; bz = qz; } } if (by > 0 && by < r + 4) { S(bx, by, bz, 'roof'); i++; } }
    for (let i = 0, t = 0; i < 18 && t < 4000; t++) { const x = range(-250, 600), z = range(-860, -500); if (world.sea(x, z) < -22) { S(x, SEA, z, 'water'); i++; } }
    // no two on one spot
    spots = spots.filter((s, i) => !spots.slice(0, i).some(q => hypot(q.x - s.x, q.z - s.z) < .5)); for (let i = spots.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [spots[i], spots[j]] = [spots[j], spots[i]]; } quay = bol.filter((_, i) => i % 5 === 0).map(b => { let x = b.x, z = b.z; for (let a = 0; a < 6.28; a += .52) if (world.sea(b.x + cos(a) * 12, b.z + sin(a) * 12) < -4) { x += cos(a) * 9; z += sin(a) * 9; break; } return { x, z }; }); if (!quay.length) quay = [{ x: 300, z: -800 }, { x: 560, z: -760 }];
    for (let i = 0; i < n; i++) { const b = { p: pose(range(.94, 1.07), rnd()), pos: new THREE.Vector3(), h: rnd() * 6.283, v: 11, vy: 0, bank: 0, ph: rnd() * 6, amp: 0, mode: 'fly', spot: null, t: rnd() * 20, burst: rnd() * 5, look: 0, lookY: 0, cr: range(13, 42) * (rnd() < .5 ? 1 : -1), alt: range(26, 80), kind: rnd() < .62 ? 'circle' : 'quay', cx: 0, cz: 0, cry: 0 }; if (i < min(spots.length, n * .62)) { b.spot = spots[i]; spots[i].by = b; sit(b); } else { orbit(b); const a = rnd() * 6.283; b.pos.set(b.cx + cos(a) * abs(b.cr), b.alt, b.cz + sin(a) * abs(b.cr)); b.h = -a - PI / 2 * sign(b.cr); } birds.push(b); }
    api.built = true;
  }
  const HUBS = [[600, -765, 14], [430, -800, 20], [330, -790, 24], [470, -640, 26], [180, -700, 30], [20, -720, 34], [330, -560, 24]]; function orbit(b) { const q = pick(quay), h = pick(HUBS); b.goal = q; b.cx = h[0] + range(-14, 14); b.cz = h[1] + range(-14, 14); b.alt = b.kind === 'circle' ? h[2] + range(-4, 26) : range(6, 14); }
  function sit(b) { const s = b.spot; b.mode = s.k === 'water' ? 'swim' : 'sit'; b.h = s.a; b.v = 0; b.bank = 0; b.pos.set(s.x, s.y + (s.k === 'water' ? .045 : STAND) * b.p.scale, s.z); }
  function rise(b, x, z) { const a = atan2(-(b.pos.z - z), b.pos.x - x) + range(-.7, .7); if (b.spot && b.mode !== 'fly') { b.spot.by = null; } b.mode = 'up'; b.t = 0; b.h = b.h + clamp(wrap(a - b.h), -1.9, 1.9); b.turn = a; b.v = 3.5; b.vy = range(2.6, 4.2); b.burst = 2.2; b.wait = range(9, 26); orbit(b); b.cx = mix(b.cx, b.pos.x, .7); b.cz = mix(b.cz, b.pos.z, .7); }
  /** Everything sitting within r of (x, z) takes off. */
  function scare(x, z, r = 8) { let c = 0; for (const b of birds) if ((b.mode === 'sit' || b.mode === 'swim') && !b.fear && (b.pos.x - x) ** 2 + (b.pos.z - z) ** 2 < r * r) { b.fear = .02 + rnd() * .35 + hypot(b.pos.x - x, b.pos.z - z) * .02; b.fx = x; b.fz = z; c++; } return c; }
  function steer(b, dt, h, alt, v) { const rate = clamp(wrap(h - b.h) * 1.3, -.95, .95); b.rate = (b.rate || 0) + (rate - (b.rate || 0)) * ease(dt, 2.2); b.h += b.rate * dt; b.bank += (clamp(Math.atan(b.v * b.rate / 9.81) * 1.25, -1.1, 1.1) - b.bank) * ease(dt, 4); b.v += (v - b.v) * ease(dt, 1.2); const lift = clamp((alt - b.pos.y) * .5, -2.6, 2.4); b.vy += (lift - b.vy) * ease(dt, 1.3); }
  function update(eye, dt) {
    if (!api.built) { if (street.built) build(); return; } time += dt; const P = PLAYER; if (P.active) { const r = P.speed > 5 ? 5.5 : P.speed > .3 ? 1.5 : 0; if (r) for (const b of birds) if ((b.mode === 'sit' || b.mode === 'swim') && !b.fear && abs(b.pos.y - P.pos.y) < 5 && (b.pos.x - P.pos.x) ** 2 + (b.pos.z - P.pos.z) ** 2 < r * r) { b.fear = rnd() * .12; b.fx = P.pos.x; b.fz = P.pos.z; } }
    for (const b of birds) { const p = b.p, d = b.pos.distanceTo(eye); if (d > 420 && b.mode !== 'fly') continue; b.t += dt; if (b.fear) { b.fear -= dt; if (b.fear <= 0) { b.fear = 0; if (b.mode === 'sit' || b.mode === 'swim') rise(b, b.fx, b.fz); } }
      let brake = 0; if (b.mode === 'sit' || b.mode === 'swim') still(b, dt); else {
        if (b.mode === 'land') { const s = b.spot, u = min(1, b.u += dt / b.T), a = b.A, q = u * u * (3 - 2 * u), Y = s.y + (s.k === 'water' ? .045 : STAND) * p.scale, h00 = 1 - q, w = u * (1 - u) * (1 - u) * b.T, ox = b.pos.x, oz = b.pos.z, oy = b.pos.y; b.pos.x = a.x * h00 + s.x * q + a.vx * w; b.pos.z = a.z * h00 + s.z * q + a.vz * w; b.pos.y = a.y * h00 + Y * q + sin(PI * u) * .5; const vx = b.pos.x - ox, vz = b.pos.z - oz; b.v = hypot(vx, vz) / max(dt, .001); if (b.v > .6) b.h += wrap(atan2(-vz, vx) - b.h) * ease(dt, 6); b.bank *= exp(-dt * 3); brake = smooth(.35, .75, u); b.burst = u > .3 ? 1 : 0; b.vy = (b.pos.y - oy) / max(dt, .001); if (u >= 1) { s.a = b.h; sit(b); } }
        else { if (b.mode === 'up') { b.h += clamp(wrap(b.turn - b.h) * 2, -2, 2) * dt; b.v += (10 - b.v) * ease(dt, 1.1); b.vy = mix(b.vy, 2.4, ease(dt, 1)); if (b.t > 2.4) b.mode = 'fly'; }
          else { let h, alt = b.alt + sin(time * .13 + p.seed * 40) * 5, v = 10.5 + p.seed * 2.5; const dx = b.pos.x - b.cx, dz = b.pos.z - b.cz, D = hypot(dx, dz); if (b.wait !== undefined && (b.wait -= dt) < 0 && !b.spot?.by) settleTo(b); if (b.want) { const s = b.want, sx = s.x - b.pos.x, sz = s.z - b.pos.z, sd = hypot(sx, sz); h = atan2(-sz, sx); alt = s.y + clamp(sd * .22, 2.5, 40); if (sd < 17 && b.pos.y - s.y < 14 && abs(wrap(h - b.h)) < .8) { b.mode = 'land'; b.u = 0; b.T = max(1.9, sd / 5.5); b.A = { x: b.pos.x, y: b.pos.y, z: b.pos.z, vx: cos(b.h) * b.v, vz: -sin(b.h) * b.v }; b.want = null; } else if (sd < 20) h += 1.1; }
            else if (b.kind === 'quay' && b.goal) { const gx = b.goal.x - b.pos.x, gz = b.goal.z - b.pos.z; h = atan2(-gz, gx); if (hypot(gx, gz) < 14) { for (let k = 0; k < 8; k++) { const q = pick(quay), l = hypot(q.x - b.pos.x, q.z - b.pos.z); b.goal = q; if (l > 40 && l < 170) break; } } }
            else { const tan = atan2(-dz, dx) + PI / 2 * sign(b.cr); h = tan + clamp((D - abs(b.cr)) / 22, -1.2, 1.2) * sign(b.cr); }
            // keep clear of the roofs ahead
            const ax = b.pos.x + cos(b.h) * 16, az = b.pos.z - sin(b.h) * 16, top = max(world.roof(ax, az), world.roof(b.pos.x, b.pos.z), world.ground(ax, az)); if (!b.want || b.want.y < top - 1) alt = max(alt, top + 6); steer(b, dt, h, alt, v); if (b.pos.y < top + 3 && !b.want) b.vy = max(b.vy, 3); }
          b.pos.x += cos(b.h) * b.v * dt; b.pos.z -= sin(b.h) * b.v * dt; b.pos.y += b.vy * dt; b.pos.y = max(b.pos.y, SEA + .3); b.burst -= dt; if (b.burst < -range(2, 9)) b.burst = range(.8, 2.6); }
        const work = b.burst > 0 || b.vy > 1.1 || b.v < 8; b.amp += ((work ? brake ? .8 : b.mode === 'up' ? 1 : .72 : 0) - b.amp) * ease(dt, 4); b.ph += dt * 2 * PI * (b.mode === 'up' || brake ? 3.7 : 2.9) * (b.amp > .04 ? 1 : 0); beat(p, b.ph, b.amp, .02 + sin(time * .9 + p.seed * 30) * .04 + brake * .2, .12 + .06 * sin(time * .5 + p.seed * 9)); p.tuck *= exp(-dt * 10); p.spread += ((brake ? 1 : .08 + abs(b.bank) * .3) - p.spread) * ease(dt, 5); p.legs += ((brake || b.mode === 'up' && b.t < .5 ? 1 : 0) - p.legs) * ease(dt, 5); p.tail = -brake * .4; p.neck += (.04 - p.neck) * ease(dt, 6); p.lean += (clamp(b.vy * .05, -.3, .35) + brake * .5 - p.lean) * ease(dt, 5); p.head = -p.lean * .6; p.yaw += (clamp((b.rate || 0) * .3, -.4, .4) - p.yaw) * ease(dt, 4); p.stride = 0; p.high = STAND; p.stretch = 0; }
      p.pos.copy(b.pos); E.set(-b.bank, b.h, p.lean, 'YZX'); p.q.setFromEuler(E); let q = d < 6 ? 0 : d < 30 ? 1 : d < 95 ? 2 : 3; while (q < 4 && !L[q].add(p)) q++; if (d < 40 && b.mode === 'sit' && b.spot.k !== 'post') shade.add(b.pos.x, b.pos.y - STAND * p.scale, b.pos.z, b.h, p.scale, 1 - d / 40); }
    shade.done(); for (const l of L) l.done();
  }
  function settleTo(b) { const free = spots.filter(s => !s.by && !(PLAYER.active && hypot(s.x - PLAYER.pos.x, s.z - PLAYER.pos.z) < 14)); if (!free.length) { b.wait = 8; return; } let best = null, m = 1e9; for (let k = 0; k < 6; k++) { const s = pick(free), l = hypot(s.x - b.pos.x, s.z - b.pos.z); if (l < m) { m = l; best = s; } } b.want = b.spot = best; best.by = b; b.wait = undefined; }
  function still(b, dt) {
    const p = b.p, swim = b.mode === 'swim', near = PLAYER.active && b.pos.distanceTo(PLAYER.pos) < 9; b.look -= dt; if (b.look < 0) { b.look = range(.5, near ? 1.5 : 4); b.lookY = near ? clamp(wrap(atan2(-(PLAYER.pos.z - b.pos.z), PLAYER.pos.x - b.pos.x) - b.h), -1.3, 1.3) + range(-.2, .2) : range(-1.1, 1.1); if (!swim && b.spot.k === 'ground' && rnd() < .3) b.walk = range(.6, 2); if (rnd() < .05) b.cry = 1.2; }
    const tall = near ? 1.1 : .55 + .5 * fr(p.seed * 7 + Math.floor(time * .1 + p.seed) * .37); const k = ease(dt, 8), lean = swim ? .06 : .19; p.arm *= 1 - k; p.hand *= 1 - k; p.fold += (.9 - p.fold) * k; p.tuck += (1 - p.tuck) * ease(dt, 7); p.legs = swim ? .1 : 1; p.high = STAND; p.spread *= 1 - k; p.tail += (.04 - p.tail) * k; p.bend *= 1 - k; b.amp *= 1 - k; p.asym = 0; let nk = .5 * tall, hd = -lean - nk + .04, bl = 0; if (b.cry > 0) { b.cry -= dt; const u = smooth(0, .3, b.cry) * smooth(1.2, .9, b.cry); nk = mix(nk, .8, u); hd = mix(hd, .1, u); bl = u * (.3 + .2 * abs(sin(b.cry * 14))); } p.lean += (lean - p.lean) * k; p.neck += (nk - p.neck) * k; p.head += (hd - p.head) * k; p.bill = bl; p.yaw += (b.lookY - p.yaw) * ease(dt, 13); p.stretch = (tall - .8) * .012;
    if (b.walk > 0) { b.walk -= dt; const s = b.spot; b.h += clamp(wrap(atan2(-(s.z - b.pos.z), s.x - b.pos.x) - b.h) * (hypot(s.x - b.pos.x, s.z - b.pos.z) > 1.2 ? 1 : 0) + sin(time * .7 + p.seed * 50) * .5, -1.5, 1.5) * dt; const v = .42; b.pos.x += cos(b.h) * v * dt; b.pos.z -= sin(b.h) * v * dt; b.pos.y = max(street.G(b.pos.x, b.pos.z), SEA) + STAND * p.scale; p.stride += (.62 - p.stride) * k; p.step = (p.step + v * dt / (.242 * .62 * p.scale)) % 1; p.stretch += .01 * sin(p.step * 4 * PI); } else p.stride *= 1 - k;
    if (swim) { b.h += sin(time * .11 + p.seed * 60) * .1 * dt; b.pos.x += cos(b.h) * .09 * dt; b.pos.z -= sin(b.h) * .09 * dt; b.pos.y = SEA + .045 * p.scale + sin(time * 1.6 + p.seed * 30) * .009; b.bank = sin(time * 1.2 + p.seed * 20) * .03; }
  }
  const fr = x => x - Math.floor(x); return api;
}
