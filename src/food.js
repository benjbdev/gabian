// What a gull lives on: food, rubbish and fish, drawn from one scanned and photographed set (tools/food.py), and the giant sardine.
import * as THREE from 'three';
import { makeMaterial, U } from './shading.js';
import { load } from './format.js';
import { stream } from './stream.js';

const V_IN = /* glsl */`in vec4 aN; in vec2 aT; in vec4 aC; out vec3 vW; out vec3 vN; out vec2 vT; out vec4 vC; out float vA;`;
const VS = /* glsl */`${V_IN} in vec4 iA; in vec4 iQ; vec3 turn(vec4 q, vec3 v){ return v + 2.*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
void main(){ vec4 w = vec4(turn(iQ, position)*iA.w + iA.xyz, 1.); vW = w.xyz; vN = turn(iQ, aN.xyz); vT = aT; vC = aC; vA = aN.w; gl_Position = projectionMatrix*viewMatrix*w; }`;
const GVS = /* glsl */`${V_IN} out vec3 vL; void main(){ vec4 w = modelMatrix*vec4(position, 1.); vL = position*30./38.; vW = w.xyz; vN = mat3(modelMatrix)*aN.xyz; vT = aT; vC = aC; vA = aN.w; gl_Position = projectionMatrix*viewMatrix*w; }`;
const LOOK = /* glsl */`in vec3 vW; in vec3 vN; in vec2 vT; in vec4 vC; in float vA; out vec4 o; uniform sampler2D uFood, uFoodN;
vec3 bent(vec3 n, vec3 t){ vec3 p1 = dFdx(vW), p2 = dFdy(vW); vec2 u1 = dFdx(vT), u2 = dFdy(vT); vec3 a = cross(p2, n), b = cross(n, p1), T = a*u1.x + b*u2.x, B = a*u1.y + b*u2.y; float m = max(dot(T, T), dot(B, B)); if (m < 1e-19) return n; t.xy *= step(.02, abs(t.xy)); float k = inversesqrt(m); return normalize(T*k*t.x + B*k*t.y + n*t.z); }
vec3 shine(vec3 a, vec3 n, float g, float ao, float metal){                              // a tighter, grease-like highlight on top of the city's plain one
  float sh = shadow(vW, normalize(vN)); vec3 v = normalize(uEye - vW), h = normalize(v + uSun); float nl = max(dot(n, uSun), 0.), nh = max(dot(n, h), 0.), f = pow(1. - max(dot(n, v), 0.), 5.); vec3 r = reflect(-v, n);
  vec3 c = lit(a*(1. - .8*metal), n, vW, sh, ao, 0.); c += a*uSunCol*sh*pow(max(dot(-uSun, v), 0.), 3.)*.06*(1. - metal);
  float e = mix(18., 260., g*g), s = (e + 8.)/25.*pow(nh, e)*nl; vec3 F = mix(vec3(.04 + .5*f), a, metal), env = mix(uBounce*2., sky(vec3(r.x, abs(r.y), r.z)), smoothstep(-.15, .2, r.y));
  return c + F*g*(uSunCol*sh*min(s, 6.) + env*ao*(.35 + .65*g)*1.6); }`;
const FS = LOOK + /* glsl */`void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 t = texture(uFoodN, vT).xyz*2. - 1.; n = bent(n, normalize(vec3(t.xy, max(t.z, .2)))); vec3 a = texture(uFood, vT).rgb*pow(vC.rgb, vec3(2.2)); float ao = vA*vA*.55 + vA*.45, metal = step(.93, vC.a);
  o = vec4(haze(shine(a, n, vC.a, ao, metal), vW), 1.); }`;
// The giant: the photograph again, with scales, slime and a waterline added because one walks on it.
const GFS = LOOK + /* glsl */`in vec3 vL; void main(){ vec3 n = normalize(vN); vec3 t = texture(uFoodN, vT).xyz*2. - 1.; vec3 a = texture(uFood, vT).rgb; float up = vN.y/max(length(vN.yz), .01), ridge = smoothstep(.50, .93, abs(up)); float body = smoothstep(-9.6, -8.6, vL.x)*smoothstep(8.2, 7.2, vL.x + .25*abs(vL.y));
  vec2 q = vec2(-vL.x*2.9, atan(vN.y, abs(vN.z))*5.4), b = vec2(0.); float edge = 1., id = 0., px = max(fwidth(q.x), fwidth(q.y)), k = smoothstep(.55, .10, px)*body;      // scales, each lying over the next one towards the tail
  for (int i = 0; i < 3; i++){ float c = floor(q.x) - 1. + float(i); vec2 m = vec2(c, floor(q.y + .5*mod(c, 2.)) + .5 - .5*mod(c, 2.)), d = (q - m)*vec2(.62, 1.25); float l = length(d); if (l < 1. && d.x > -.2){ b = d; edge = smoothstep(.62, 1., l); id = hash2(m + 7.); break; } }
  float nz = texture(uNoise, vL.xy*.13).r, nf = texture(uNoise, vL.xy*1.9).g, ng = texture(uNoise, vL.xy*vec2(1.3, 6.)).a; n = bent(n, normalize(vec3(t.xy*.7*(1. - ridge) + vec2(-b.x*.34 - edge*.30, b.y*.30)*k + (nf - .5)*.10, 1.)));
  a = mix(a, (up > 0. ? vec3(.035, .085, .115) : vec3(.42, .46, .47))*(.65 + .5*ng + .4*nz), ridge*.92*smoothstep(-12.5, -10., vL.x)*(up > 0. ? 1. : smoothstep(9.5, 7., vL.x)));   // the picture knows only the flank
  vec3 v = normalize(uEye - vW); float irid = dot(n, v)*1.6 + id*.35 + nz*1.2, silver = smoothstep(.05, .35, dot(a, vec3(.33)))*body; a = mix(a, vec3(dot(a, vec3(.3, .5, .2)))*vec3(1.02, 1.08, 1.12) + .05, .42*silver); a *= mix(1., (.84 + .30*id)*(1. - .55*edge), k)*(.84 + .32*nz)*(.90 + .10*nf + .10*ng); a *= mix(vec3(1.), .82 + .26*cos(6.283*(irid + vec3(0., .28, .55))), .45*k);
  float wet = smoothstep(1.35, .55, vW.y + nz*.3), algae = smoothstep(1.05, .5, vW.y + nf*.35); a = mix(a, a*vec3(.38, .46, .36), algae*.75);
  o = vec4(haze(shine(a, n, clamp(.60 + .3*wet - .25*nf + .15*id*k, 0., .92), vA, 0.), vW), 1.); }`;

/** How each thing is worth stealing: points, droppings it gives, name, and whether it leaves its plate behind. */
export const MENU = {
  frites: { pts: 40, ammo: 1, name: 'Fries' }, panisses: { pts: 60, ammo: 1, name: 'Panisses' }, pizza: { pts: 50, ammo: 1, name: 'Pizza slice', base: 'assiette' }, glace: { pts: 35, ammo: 1, name: 'Vanilla cone' }, sorbet: { pts: 35, ammo: 1, name: 'Raspberry cone' }, navettes: { pts: 45, ammo: 1, name: 'Navettes', base: 'assiette' }, croissant: { pts: 40, ammo: 1, name: 'Croissant', base: 'assiette' }, sandwich: { pts: 60, ammo: 2, name: 'Sandwich', base: 'assiette' },
  sardines: { pts: 80, ammo: 2, name: 'Grilled sardines', base: 'assiette', bill: 'poisson' }, bouillabaisse: { pts: 250, ammo: 3, name: 'BOUILLABAISSE!', base: 'bol', bill: 'poisson' }, poisson: { pts: 60, ammo: 2, name: 'Fresh fish' },
  chips: { pts: 15, ammo: 1, name: 'Dropped fries', trash: true }, kebab: { pts: 30, ammo: 1, name: 'Half a kebab', trash: true }, boite: { pts: 25, ammo: 1, name: 'Last slice in the box', trash: true, bill: 'pizza' }, arete: { pts: 10, ammo: 1, name: 'Fish bones', trash: true },
};
/** Extra models that are never eaten: assiette, bol, papier, sac, caisse. */
export function makeFood({ scene, shadows }) {
  const tex = (u, srgb) => { const t = new THREE.Texture(); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; const l = new THREE.ImageBitmapLoader(); l.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); l.load(u, b => { t.image = b; stream(t); }); return t; };
  const uniforms = { uFood: { value: tex('./food/food.webp', true) }, uFoodN: { value: tex('./food/food_n.webp') } }, mat = makeMaterial({ vs: VS, fs: FS, uniforms }), gmat = makeMaterial({ vs: GVS, fs: GFS, uniforms, side: THREE.DoubleSide });
  const api = { ready: false, items: new Set(), box: {}, add, remove, update, giant: null, top: null }, kinds = {}, CAP = 160, FAR = 95, q0 = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  load('./food/food.bin').then(d => {
    const S = d.sec, at = (a, n, norm) => new THREE.BufferAttribute(a, n, norm), P = new Float32Array(S.p.length / 4 * 3), base = { aN: at(S.n, 4, true), aT: at(S.t, 2, true), aC: at(S.c, 4, true) };
    for (const lods of Object.values(d.m)) for (const [vo, vn, , , k] of lods) for (let i = vo; i < vo + vn; i++) for (let j = 0; j < 3; j++) P[i * 3 + j] = S.p[i * 4 + j] / 32767 * k;
    const pos = at(P, 3), ix = ([vo, , io, n]) => at(Uint32Array.from(S.i.subarray(io, io + n), v => v + vo), 1);
    for (const [name, lods] of Object.entries(d.m)) {
      api.box[name] = lods[0].slice(5); if (name === 'geante') { giant(lods); continue; }
      kinds[name] = lods.map((l, i) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', pos); for (const k in base) g.setAttribute(k, base[k]); g.setIndex(ix(l)); const a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage), q = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', a); g.setAttribute('iQ', q); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.name = 'food ' + name; scene.add(m); if (!i) shadows.add(m); return { g, a, q, m, n: 0 }; });
    }
    function giant([hi, lo]) { const mk = l => { const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); for (const k in base) g.setAttribute(k, base[k]); g.setIndex(ix(l)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 21); return g; }; const m = api.giant = new THREE.Mesh(mk(hi), gmat); m.userData.lods = [m.geometry, mk(lo)]; m.matrixAutoUpdate = false; m.visible = false; m.name = 'sardine'; scene.add(m); shadows.add(m); api.giantVerts = P.subarray(hi[0] * 3, (hi[0] + hi[1]) * 3); }
    api.ready = true;
  }, e => console.error('food', e));
  /** Puts one thing in the world. a = heading; q overrides it; s = scale. Returns the live item: change x, y, z, q freely. */
  function add(type, x, y, z, a = 0, s = 1, q = null) { const it = { type, x, y, z, s, q: q ? q.clone() : new THREE.Quaternion().setFromAxisAngle(Y, a), v: null, w: null }; api.items.add(it); return it; }
  function remove(it) { if (it) api.items.delete(it); }
  /** Throws an item; floor(x, z, y) says where it comes to rest. */
  api.fling = (it, vx, vy, vz, spin, floor) => { it.v = new THREE.Vector3(vx, vy, vz); it.w = new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(spin * 2); it.floor = floor; it.bounces = 0; };
  const dq = new THREE.Quaternion(), ax = new THREE.Vector3(), up = new THREE.Vector3();
  function fly(it, dt) {
    it.v.y -= 9.8 * dt; it.x += it.v.x * dt; it.y += it.v.y * dt; it.z += it.v.z * dt; const w = it.w.length(); if (w > 1e-3) { dq.setFromAxisAngle(ax.copy(it.w).divideScalar(w), w * dt); it.q.premultiply(dq); } const f = it.floor(it.x, it.z, it.y);
    if (it.y <= f && it.v.y < 0) { it.y = f; if (++it.bounces > 3 || it.v.y > -.9) { it.v = null; const e = new THREE.Euler().setFromQuaternion(it.q, 'YXZ'), flip = up.set(0, 1, 0).applyQuaternion(it.q).y < -.2 && it.type === 'assiette'; it.q.setFromEuler(new THREE.Euler(flip ? Math.PI : 0, e.y, 0, 'YXZ')); if (flip) it.y += .018; it.onRest?.(); } else { it.v.multiplyScalar(.42); it.v.y = Math.abs(it.v.y); it.w.multiplyScalar(.5); } }
  }
  function update(eye, dt, dir) {
    if (!api.ready) return; for (const k in kinds) for (const l of kinds[k]) l.n = 0;
    for (const it of api.items) {
      if (it.v) fly(it, dt); if (it.hide) continue; const K = kinds[it.type]; if (!K) continue; const dx = it.x - eye.x, dy = it.y - eye.y, dz = it.z - eye.z, d = Math.hypot(dx, dy, dz), big = it.type === 'caisse' || it.type === 'sac' ? 2.2 : 1; if (d > FAR * big || d > 4 && dir && dx * dir.x + dy * dir.y + dz * dir.z < -.2 * d) continue;
      const l = K[d < 9 * (big > 1 ? 1.4 : 1) ? 0 : 1]; if (l.n >= CAP) continue; const s = it.s * Math.min(1, (FAR * big - d) / 8); l.a.setXYZW(l.n, it.x, it.y, it.z, s); l.q.setXYZW(l.n, it.q.x, it.q.y, it.q.z, it.q.w); l.n++;
    }
    for (const k in kinds) for (const l of kinds[k]) { l.g.instanceCount = l.n; l.m.visible = l.n > 0; if (l.n) { l.a.clearUpdateRanges(); l.a.addUpdateRange(0, l.n * 4); l.q.clearUpdateRanges(); l.q.addUpdateRange(0, l.n * 4); l.a.needsUpdate = l.q.needsUpdate = true; } }
    const G = api.giant; if (G && G.visible) { G.geometry = G.userData.lods[Math.hypot(G.position.x - eye.x, G.position.y - eye.y, G.position.z - eye.z) < 160 ? 0 : 1]; }
  }
  /** Lays the giant sardine in the water at (x, z) and works out a height map of its flank, so that one can land on it. */
  api.placeGiant = (x, y, z, heading, roll) => {
    const m = api.giant, N = 110, R = 21, H = new Float32Array(N * N).fill(-99); m.position.set(x, y, z); m.rotation.set(roll, heading, 0, 'YXZ'); m.updateMatrix(); m.updateMatrixWorld(true); m.visible = true; const v = new THREE.Vector3(), V = api.giantVerts, ix = m.geometry.index.array, o = ix.reduce((a, b) => Math.min(a, b), 1e9), W = []; for (let i = 0; i < V.length; i += 3) { v.set(V[i], V[i + 1], V[i + 2]).applyMatrix4(m.matrixWorld); W.push(v.x - x, v.y, v.z - z); }
    const c = u => (u / R * .5 + .5) * N - .5; for (let i = 0; i < ix.length; i += 3) { const [a, b, d] = [ix[i] - o, ix[i + 1] - o, ix[i + 2] - o], ax_ = c(W[a * 3]), az = c(W[a * 3 + 2]), bx = c(W[b * 3]), bz = c(W[b * 3 + 2]), dx = c(W[d * 3]), dz = c(W[d * 3 + 2]), D = (bz - dz) * (ax_ - dx) + (dx - bx) * (az - dz); if (Math.abs(D) < 1e-6) continue;
      for (let j = Math.max(0, Math.ceil(Math.min(az, bz, dz) - .01)); j <= Math.min(N - 1, Math.max(az, bz, dz) + .01); j++) for (let k = Math.max(0, Math.ceil(Math.min(ax_, bx, dx) - .01)); k <= Math.min(N - 1, Math.max(ax_, bx, dx) + .01); k++) { const s = ((bz - dz) * (k - dx) + (dx - bx) * (j - dz)) / D, t = ((dz - az) * (k - dx) + (ax_ - dx) * (j - dz)) / D; if (s < -.01 || t < -.01 || s + t > 1.01) continue; const y_ = s * W[a * 3 + 1] + t * W[b * 3 + 1] + (1 - s - t) * W[d * 3 + 1]; if (y_ > H[j * N + k]) H[j * N + k] = y_; } }
    /** Height of the fish over a point, or -99. */
    api.top = (px, pz) => { const u = c(px - x), w = c(pz - z), i = Math.floor(u), j = Math.floor(w); if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return -99; const a = H[j * N + i], b = H[j * N + i + 1], d = H[j * N + N + i], e = H[j * N + N + i + 1], f = u - i, g = w - j; if (Math.min(a, b, d, e) < -50) return Math.max(a, b, d, e) < .6 ? -99 : Math.max(a, b, d, e) > -50 && f > .2 && f < .8 ? Math.max(a, b, d, e) - .3 : -99; return a * (1 - f) * (1 - g) + b * f * (1 - g) + d * (1 - f) * g + e * f * g; };
    return m;
  };
  return api;
}

/** Soft rings of light over whatever is worth a visit, only close by. */
export function makeGlints(scene) {
  const N = 48, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); g.setIndex([0, 2, 1, 0, 3, 2]); const a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2); g.setAttribute('iA', a); g.setAttribute('iB', b); g.instanceCount = 0;
  const m = new THREE.Mesh(g, makeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vs: 'in vec4 iA; in vec2 iB; out vec2 q; out float s; flat out float rare; void main(){ q = position.xz; s = iB.x; rare = iB.y; gl_Position = projectionMatrix*viewMatrix*vec4(iA.xyz + position*iA.w, 1.); }',
    fs: 'in vec2 q; in float s; flat in float rare; out vec4 o; void main(){ float r = length(q), w = .5 + .5*sin(uTime*2.6), ring = exp(-pow((r - .72 - .05*w)/.055, 2.)) + .30*exp(-pow((r - .72)/.17, 2.)), a = atan(q.y, q.x), run = .55 + .45*sin(a*2. - uTime*1.7); vec3 c = mix(vec3(1., .86, .58), vec3(1., .66, .22), rare); o = vec4(c*ring*run*s*(.55 + 1.2*max(uSunCol.g, .15)), 1.); }' })); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 5; m.name = 'glints'; scene.add(m); let n = 0;
  return { begin() { n = 0; }, add(x, y, z, r, s, rare) { if (n < N && s > .01) { a.setXYZW(n, x, y, z, r); b.setXY(n++, s, rare ? 1 : 0); } }, end() { g.instanceCount = n; m.visible = n > 0; a.needsUpdate = b.needsUpdate = true; } };
}
