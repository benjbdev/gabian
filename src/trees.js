// Every tree of the city, where the laser scan saw one: leaves up close, clumps farther off.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeMaterial, U } from './shading.js';
import { stream } from './stream.js';
const R = 135;
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const CELL = [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1]];                                                    // three plane branches, pine, cypress, palm frond
/** Scanned leaves laid out as branches (made by hand from CC0 scans, see public/light/CREDITS.txt). */
function texture(file, srgb) {
  const t = new THREE.Texture(); t.image = null; t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; if (file === 'bark') t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const v = { value: new THREE.DataTexture(new Uint8Array(srgb ? [110, 110, 110, 0] : [128, 128, 255, 255]), 1, 1) }; v.value.needsUpdate = true;
  const l = new THREE.ImageBitmapLoader(); l.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); l.load(`./light/${file}.webp`, b => { t.image = b; stream(t).then(() => { v.value = t; }); }, undefined, e => console.warn(file, e)); return v;
}
// crown space: x,z in -1..1 of the radius, y 0..1 from the foot of the crown to the top; trunk y is negative down to -1 (the ground)
function card(p, n, size, cell, out, upright = 0) {
  const up = Math.abs(n.y) > .9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), q = new THREE.Vector3(n.x + (rnd() - .5) * 1.5, n.y + (rnd() - .5) * 1.5, n.z + (rnd() - .5) * 1.5).normalize(), a = new THREE.Vector3().crossVectors(up, q).normalize(), b = new THREE.Vector3().crossVectors(q, a), t = upright ? (rnd() - .5) * .5 : rnd() * 6.283, c = Math.cos(t) * size, s = Math.sin(t) * size, i = out.p.length / 3;
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const m = u * c - v * s, k = u * s + v * c; out.p.push(p.x, p.y, p.z); out.o.push(a.x * m + b.x * k, a.y * m + b.y * k, a.z * m + b.z * k); out.n.push(n.x, n.y, n.z); out.u.push((CELL[cell][0] + u * .496 + .5) / 4, (CELL[cell][1] + .5 - v * .496) / 2); } out.x.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
// a branch from a to b; its texture runs along it (u: -1 and below marks wood)
function tube(out, a, b, r0, r1, v0 = 0, N = 7) {
  const i = out.p.length / 3, d = b.clone().sub(a), l = d.length(); d.normalize(); const s = new THREE.Vector3(d.y, -d.x, .01).normalize(), t = new THREE.Vector3().crossVectors(d, s);
  for (const [q, r, v] of [[a, r0, v0], [b, r1, v0 + l]]) for (let k = 0; k <= N; k++) { const an = k / N * 6.2832, n = s.clone().multiplyScalar(Math.cos(an)).addScaledVector(t, Math.sin(an)); out.p.push(q.x + n.x * r, q.y + n.y * r * .8, q.z + n.z * r); out.o.push(0, 0, 0); out.n.push(n.x, n.y, n.z); out.u.push(-1 - k / N, v); }
  for (let k = 0; k < N; k++) out.x.push(i + k, i + k + 1, i + N + 2 + k, i + k, i + N + 2 + k, i + N + 1 + k);
}
function trunk(out, rad, bend = 0, limbs = 0) {
  const f = new THREE.Vector3(bend, .12, 0), m = new THREE.Vector3(bend * .3, -.72, 0); tube(out, new THREE.Vector3(0, -1.05, 0), m, rad * 1.45, rad * 1.02, 0, 9); tube(out, m, f, rad * 1.02, rad * .78, .33, 9);
  for (let k = 0; k < limbs; k++) { const a = k / limbs * 6.283 + rnd(), l = .5 + rnd() * .25; tube(out, f.clone().setY(.02 + rnd() * .1), new THREE.Vector3(Math.cos(a) * l, .45 + rnd() * .3, Math.sin(a) * l), rad * .45, rad * .12); }
}
const geo = o => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('aO', new THREE.Float32BufferAttribute(o.o, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.u, 2)); g.setIndex(o.x); return g; };
const fresh = () => ({ p: [], o: [], n: [], u: [], x: [] });
// Plane trees as pollarded in the south: a short trunk, limbs that fork twice, leaves in clouds at the ends with sky between them.
function plane(cards, grow) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), o = fresh(), save = seed; seed = 4242; const f = V(.03, .06, 0), ends = [];
  { const m = V(.01, -.72, 0); tube(o, V(0, -1.05, 0), m, .108, .078, 0, 10); tube(o, m, f, .078, .066, .33, 10); }
  for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283 + rnd() * .7, l = k === 5 ? .12 : .30 + rnd() * .14, e = V(Math.cos(a) * l, .30 + rnd() * .20, Math.sin(a) * l), b = f.clone().lerp(e, .5); b.y -= .05; tube(o, f, b, .042, .034, 0, 6); tube(o, b, e, .034, .024, .3, 6);
    for (let q = 0; q < 3; q++) { const c = a + (q - 1) * .85 + (rnd() - .5) * .5, w = .22 + rnd() * .20, g = V(e.x + Math.cos(c) * w, Math.min(.93, e.y + .08 + rnd() * .32), e.z + Math.sin(c) * w), r = Math.hypot(g.x, g.z); if (r > .82) { g.x *= .82 / r; g.z *= .82 / r; } tube(o, e, g, .021, .006, .6, 5); ends.push([g, .20 + rnd() * .12]); } }
  for (let i = 0; i < cards; i++) { const [c, r] = ends[i % 18], n = V(rnd() - .5, rnd() - .36, rnd() - .5).normalize(), k = .55 + .5 * rnd(), q = V(c.x + n.x * r * k, Math.min(1.02, Math.max(-.02, c.y + n.y * r * .8 * k)), c.z + n.z * r * k); card(q, V(q.x, (q.y - .30) * 1.3, q.z).normalize().lerp(n, .5).normalize(), (.150 + .05 * rnd()) * grow, i % 7 % 3, o); }
  seed = save; return geo(o);
}
function species() {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), out = [plane(216, 1.32)];
  { const o = fresh(); trunk(o, .06, .12, 7); for (let i = 0; i < 260; i++) { const a = i * 2.39996, r = Math.sqrt((i + .5) / 260), k = .5 + .5 * Math.sin(a * 3 + r * 5), y = .28 + (1 - r * r) * .55 + .16 * k * rnd(), q = V(Math.cos(a) * r * .92, y, Math.sin(a) * r * .92); card(q, V(q.x * .7, .75, q.z * .7).normalize(), .16 + .06 * rnd(), 3, o); } out.push(geo(o)); }
  { const o = fresh(); trunk(o, .10); for (let i = 0; i < 230; i++) { const y = Math.pow(rnd(), .85), a = rnd() * 6.283, r = .92 * Math.pow(Math.sin(Math.min(1, .16 + y * .86) * Math.PI), .75) + .04, q = V(Math.cos(a) * r, y, Math.sin(a) * r); card(q, V(q.x, .25, q.z).normalize(), .36 + .1 * rnd(), 4, o, 1); } out.push(geo(o)); }
  { const o = fresh(); trunk(o, .085); for (let f = 0; f < 30; f++) { const a = f * 2.39996, lift = 1.15 - f / 30 * 1.75, w = .24, dx = Math.cos(a), dz = Math.sin(a), b = o.p.length / 3; let q = V(0, .12, 0), an = lift; for (let s = 0; s <= 6; s++) { const n = V(-dx * Math.sin(an), Math.cos(an), -dz * Math.sin(an)); for (const e of [-1, 0, 1]) { o.p.push(q.x - dz * w * e, q.y - (e ? .09 : 0), q.z + dx * w * e); o.o.push(0, 0, 0); o.n.push(n.x * .6 - dz * e * .5, .7, n.z * .6 + dx * e * .5); o.u.push((1.5 + e * .49) / 4, (1.99 - s / 6 * .98) / 2); } if (s < 6) for (const k of [0, 1]) { const c = b + s * 3 + k; o.x.push(c, c + 1, c + 4, c, c + 4, c + 3); } q = q.clone().add(V(dx * Math.cos(an) * .20, Math.sin(an) * .20, dz * Math.cos(an) * .20)); an -= .27 + f * .004; } } out.push(geo(o)); }
  out.push(plane(430, 1)); return out;                                                                         // the last: planes within a few steps
}
const DECODE = /* glsl */`
in vec3 aP; in vec2 aA; in vec3 aC; in float aT; uniform vec4 uNear; uniform float uTime;
void crown(out float h, out float r, out float foot, out float rn){ h = aA.x/8.; r = aA.y/30.; rn = fract(aP.x*.731 + aP.z*.377); foot = aT < .5 || aT > 3.5 ? h*.27 : aT < 1.5 ? h*.52 : aT < 2.5 ? h*.05 : h - r*.9; }
vec3 tint(float rn){ vec3 c = pow(aC/255., vec3(2.2)); float l = dot(c, vec3(.33)); c = mix(vec3(l), c, 1.25); vec3 base = aT < .5 || aT > 3.5 ? vec3(.090, .130, .036) : aT < 1.5 ? vec3(.070, .098, .038) : aT < 2.5 ? vec3(.040, .062, .028) : vec3(.095, .130, .048); return mix(base, c*1.5, .16)*(.86 + .30*rn)*vec3(1. + .18*(fract(rn*7.) - .5), 1., 1.); }`;
const FS_TREE = /* glsl */`in vec3 vW; in vec3 vN; in vec3 vC; in vec2 vU; in float vA; in vec3 vL; flat in float vK; out vec4 o; uniform sampler2D uLeaf, uLeafN, uBark;
void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing && vU.x > -.5) n = n; vec3 V = normalize(uEye - vW);
  if (vU.x < -.5){ float k = vK < .5 || vK > 3.5 ? 0. : vK < 1.5 ? 1. : vK < 2.5 ? 1. : 2.; vec2 q = vec2(-vU.x - 1., vU.y); float rep = k < .5 ? 2. : 1.; vec2 t = vec2((k + .004 + .992*fract(q.x*rep))/3., fract(q.y*(k < .5 ? 1.6 : 2.2))); vec4 b = textureGrad(uBark, t, dFdx(q)*vec2(rep/3., 1.6), dFdy(q)*vec2(rep/3., 1.6));
    vec3 a = b.rgb; if (k < .5){ vec2 m = vec2(q.x*1.7 + vL.x, q.y*2.6 + vL.z); float f = texture(uNoise, m*.21).r*.7 + texture(uNoise, m*.83).g*.3, g = texture(uNoise, m*.33 + .4).b; a = a*2.1; a = mix(a, vec3(.44, .41, .31)*(.72 + b.a*.4), smoothstep(.53, .56, f)); a = mix(a, vec3(.27, .27, .17)*(.7 + b.a*.4), smoothstep(.60, .62, g)); }         // plane bark peels in pale and olive plates
    else a *= 1.35; float h = b.a + (k < .5 ? .6*dot(a, vec3(.5)) : 0.), px = length(fwidth(vW)); n = bumpN(n, vW, h, .030*smoothstep(.03, .004, px)); o = vec4(haze(pbr(a, .88, 0., n, vW, shadow(vW, n), vA), vW), 1.); return; }
  vec4 t = texture(uLeaf, vU); vec2 sz = vec2(2048., 1024.); vec2 dx = dFdx(vU*sz), dy = dFdy(vU*sz); float lod = max(0., .5*log2(max(dot(dx, dx), dot(dy, dy)))), al = t.a*(1. + lod*.22); al = clamp((al - .45)/max(fwidth(al), .10) + .5, 0., 1.); if (al < .04) discard;        // small mips keep their cover
  vec3 a = vC*t.rgb*vec3(2.5, 2.7, 2.2), m = texture(uLeafN, vU).xyz*2. - 1.; vec3 e1 = dFdx(vW), e2 = dFdy(vW), fc = normalize(cross(e1, e2)); if (dot(fc, V) < 0.) fc = -fc; float det = dFdx(vU.x)*dFdy(vU.y) - dFdx(vU.y)*dFdy(vU.x); vec3 T = (e1*dFdy(vU.y) - e2*dFdx(vU.y))*sign(det + 1e-12), B = (e2*dFdx(vU.x) - e1*dFdy(vU.x))*sign(det + 1e-12);
  vec3 ln = normalize(normalize(T + 1e-9)*m.x - normalize(B + 1e-9)*m.y + fc*m.z); n = normalize(n*.62 + ln*.75);                                                // each leaf's own tilt over the round of the crown
  float sh = shadow(vW, n*.5); vec3 c = leafLit(a, n, vW, sh, vA); vec3 h = normalize(V + uSun); c += uSunCol*sh*pow(max(dot(ln, h), 0.), 40.)*.045 + skyIrr(ln)*.012*vA;                                    // a waxy shine
  o = vec4(haze(c, vW), al); }`;
const FS_CLUMP = /* glsl */`in vec3 vW; in vec3 vN; in vec3 vC; in vec3 vL; in float vA; out vec4 o;
void main(){ vec3 n = normalize(vN); float d = length(uEye - vW); float k = texture(uNoise, vW.xz*.11 + vW.y*.09).g, k2 = texture(uNoise, vW.xy*.31 + vW.z*.23).b; vec3 a = vC*(.50 + .62*k + .42*k2); n = normalize(n + (vec3(k, k2, k*k2*2.) - .5)*.9); float sh = shadow(vW, n); vec3 c = lit(a*.92, n, vW, sh, vA, 0.) + a*vec3(1.05, 1.1, .5)*uSunCol*.07*sh; o = vec4(haze(c, vW), 1.); }`;
export class Trees {
  constructor(scene, world, shadows, palms) {
    this.scene = scene; this.w = world; this.sh = shadows; this.c = new THREE.Vector2(1e9, 0); this.palms = palms;
    const uLeaf = texture('leaves', true), uLeafN = texture('leaves_n'), uBark = texture('bark', true);
    this.near = species().map((g, i) => {
      const cap = i === 4 ? 46 : i === 0 ? 1200 : i === 1 ? 1300 : 700; g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3)); g.setAttribute('aA', new THREE.InstancedBufferAttribute(new Uint8Array(cap * 2), 2)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Uint8Array(cap * 3), 3)); g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Uint8Array(cap).fill(i), 1)); g.instanceCount = 0;
      const m = new THREE.Mesh(g, makeMaterial({ uniforms: { uLeaf, uLeafN, uBark }, side: THREE.DoubleSide, alphaToCoverage: true, fs: FS_TREE,
        depthFs: 'in vec2 vU; out vec4 o; uniform sampler2D uLeaf; void main(){ if (vU.x > -.5 && texture(uLeaf, vU).a < .4) discard; o = vec4(1.); }',
        vs: DECODE + `in vec3 aO; out vec3 vW; out vec3 vN; out vec3 vC; out vec2 vU; out float vA; out vec3 vL; flat out float vK; void main(){ vK = aT; float h, r, f, rn; crown(h, r, f, rn); vec3 p = position; float a = rn*41., cs = cos(a), sn = sin(a); mat2 m = mat2(cs, sn, -sn, cs); float ch = aT > 2.5 && aT < 3.5 ? r : h - f;
          vec3 q = p.y < 0. ? vec3(p.x*min(r, 3.2), f*(1. + p.y), p.z*min(r, 3.2)) : vec3(p.x*r, f + p.y*ch, p.z*r); if (uv.x > -.5) q += aO*(aT > 1.5 && aT < 2.5 ? r : min(r, ch)); else if (p.y >= 0.) q = vec3(p.x*r, f + p.y*ch, p.z*r); q.xz = m*q.xz; float gu = .55 + .45*sin(uTime*.37 + aP.x*.021 + aP.z*.017), sw = max(q.y - 1.5, 0.)*.010*gu; q.x += (sin(uTime*1.3 + aP.x*.4 + q.y*.35) + .4)*sw; q.z += cos(uTime*1.05 + aP.z*.4 + q.x*.3)*sw; if (uv.x > -.5) q += vec3(sin(uTime*4.3 + dot(position, vec3(37., 51., 29.)) + uv.x*9.), sin(uTime*5.1 + dot(position, vec3(23., 11., 57.)) + uv.y*11.), cos(uTime*3.7 + position.x*61. + uv.y*7.))*.013*gu*length(aO)*6.;
          vW = aP + q; vN = normalize(vec3(m*normal.xz, normal.y).xzy); vC = tint(rn); vU = uv; vA = uv.x < -.5 ? .55 : mix(.45, 1., smoothstep(-.1, .80, p.y))*mix(.62, 1., smoothstep(.15, .8, length(p.xz))); vL = p; gl_Position = projectionMatrix*viewMatrix*vec4(vW, 1.); }` }));
      m.frustumCulled = false; scene.add(m); shadows.add(m); return m; });
    const lump = (l) => { const g = l.map(([x, y, z, r, d]) => { const s = new THREE.IcosahedronGeometry(r, d); s.translate(x, y, z); s.deleteAttribute('uv'); return s; }); return mergeGeometries(g); };
    this.mid = lump([[.02, .60, 0, .60, 1], [.42, .42, .22, .48, 1], [-.40, .46, .28, .47, 1], [-.02, .42, -.48, .47, 1]]); this.far = lump([[0, .52, 0, .86, 0]]); { const s = new THREE.OctahedronGeometry(.95, 0); s.translate(0, .52, 0); s.deleteAttribute('uv'); this.speck = s; }
    this.mat = makeMaterial({ fs: FS_CLUMP, vs: DECODE + `out vec3 vW; out vec3 vN; out vec3 vC; out vec3 vL; out float vA; void main(){ float h, r, f, rn; crown(h, r, f, rn); vec3 p = position; float a = rn*41., cs = cos(a), sn = sin(a); mat2 m = mat2(cs, sn, -sn, cs); p *= .84 + .32*fract(sin(dot(position, vec3(12.9, 78.2, 37.7)) + rn*7.)*437.5); vec3 q = vec3(p.x*r, f + p.y*(h - f), p.z*r); if (aT > 2.5) q.y = h - r*.4 + (p.y - .5)*r*.8; q.xz = m*q.xz; vW = aP + q; vL = p; vN = normalize(vec3(m*normal.xz, normal.y).xzy); vA = mix(.42, 1., smoothstep(0., .9, position.y)); vC = tint(rn);
      if (distance(aP.xz, uNear.xy) < uNear.z){ gl_Position = vec4(2., 2., 2., 0.); return; } gl_Position = projectionMatrix*viewMatrix*vec4(vW, 1.); }` });
    this.tiles = []; world.addEventListener('tile', e => this.add(e.detail));
  }
  add(t) {
    const pal = []; const P = this.palms; for (let i = 0; i < P.length; i += 2) if (P[i] >= t.x && P[i] < t.x + 512 && P[i + 1] >= t.z && P[i + 1] < t.z + 512) pal.push(P[i], P[i + 1]);
    let p = t.tp, a = t.ta; if (!p && !pal.length) return; const n0 = p ? p.length / 3 : 0, n = n0 + pal.length / 2;
    if (pal.length) { const q = new Float32Array(n * 3), b = new Uint8Array(n * 6); if (p) { q.set(p); b.set(a); } for (let i = 0; i < pal.length / 2; i++) { const k = n0 + i, x = pal[i * 2], z = pal[i * 2 + 1]; q.set([x, this.w.ground(x, z), z], k * 3); b.set([(8 + (x * 7.3 % 1 + 1) % 1 * 5) * 8, 2.7 * 30, 90, 110, 70, 3], k * 6); } p = q; a = b; }
    // near the port in quarters (views of one array: landmarks.js may yet take trees out of it), so that only the trees close by get the rounder crown; further off a whole tile at once
    const cut = Math.abs(t.x + 41) < 1000 && Math.abs(t.z + 906) < 900 ? 2 : 1, side = 512 / cut, own = Array.from({ length: cut * cut }, () => []); for (let i = 0; i < n; i++) own[Math.min(cut - 1, Math.max(0, Math.floor((p[i * 3 + 2] - t.z) / side))) * cut + Math.min(cut - 1, Math.max(0, Math.floor((p[i * 3] - t.x) / side)))].push(i);
    { const P2 = new Float32Array(n * 3), A2 = new Uint8Array(n * 6); let k = 0; for (const l of own) for (const i of l) { P2.set(p.subarray(i * 3, i * 3 + 3), k * 3); A2.set(a.subarray(i * 6, i * 6 + 6), k++ * 6); } p = P2; a = A2; } t.tp = p; t.ta = a; t.trees = []; let k0 = 0;
    own.forEach((l, c) => { const n = l.length, x = t.x + (c % cut + .5) * side, z = t.z + (Math.floor(c / cut) + .5) * side; if (!n) return; const P = p.subarray(k0 * 3, (k0 + n) * 3), ib = new THREE.InstancedInterleavedBuffer(a.subarray(k0 * 6, (k0 + n) * 6), 6), ip = new THREE.InstancedBufferAttribute(P, 3); k0 += n;
      let lo = 1e9, hi = 0; for (let i = 0; i < n; i++) { lo = Math.min(lo, P[i * 3 + 1]); hi = Math.max(hi, P[i * 3 + 1]); } const sph = new THREE.Sphere(new THREE.Vector3(x, (lo + hi) / 2 + 6, z), side * .71 + 12 + (hi - lo) / 2);
      const mk = base => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal); if (base.index) g.setIndex(base.index); g.setAttribute('aP', ip); g.setAttribute('aA', new THREE.InterleavedBufferAttribute(ib, 2, 0)); g.setAttribute('aC', new THREE.InterleavedBufferAttribute(ib, 3, 2)); g.setAttribute('aT', new THREE.InterleavedBufferAttribute(ib, 1, 5)); g.instanceCount = n; g.boundingSphere = sph; return g; };
      const m = new THREE.Mesh(mk(this.far), this.mat); m.userData.g = [mk(this.mid), m.geometry, mk(this.speck)]; m.userData.shade = m.geometry; this.scene.add(m); this.sh.add(m); m.userData.box = [x, z, side / 2]; t.trees.push(m); }); this.tiles.push(t); this.c.x = 1e9;
  }
  update(eye) {
    for (const t of this.tiles) for (const m of t.trees) { const [x, z, h] = m.userData.box, d = Math.hypot(Math.max(0, Math.abs(eye.x - x) - h), Math.max(0, Math.abs(eye.z - z) - h), Math.max(0, eye.y - 80)); m.geometry = m.userData.g[d < 240 ? 0 : d < 2600 ? 1 : 2]; m.visible = d < 6500; }
    if (eye.y - this.w.ground(eye.x, eye.z) > 170) { if (U.uNear.value.z) { U.uNear.value.z = 0; for (const m of this.near) m.geometry.instanceCount = 0; this.c.x = 1e9; } return; }
    if (Math.hypot(eye.x - this.c.x, eye.z - this.c.y) < 14) return; this.c.set(eye.x, eye.z);
    const cnt = [0, 0, 0, 0, 0], l = [], far = [[], [], [], [], []]; for (const t of this.tiles) { if (t.d > R) continue; for (let i = 0; i < t.tp.length / 3; i++) { const d = Math.hypot(t.tp[i * 3] - eye.x, t.tp[i * 3 + 2] - eye.z); if (d < R) l.push([d, t, i]); } }
    l.sort((a, b) => a[0] - b[0]); let rad = R;
    for (const [d, t, i] of l) { let k = t.ta[i * 6 + 5]; if (!k && d < (U.uCheap.value ? 24 : 42) && cnt[4] < 46) k = 4; const g = this.near[k].geometry, A = g.attributes, n = cnt[k]; if (n >= A.aP.count) { rad = d - .01; break; } cnt[k]++; far[k].push(d); A.aP.array.set(t.tp.subarray(i * 3, i * 3 + 3), n * 3); A.aA.array.set(t.ta.subarray(i * 6, i * 6 + 2), n * 2); A.aC.array.set(t.ta.subarray(i * 6 + 2, i * 6 + 5), n * 3); }
    this.near.forEach((m, k) => { m.geometry.instanceCount = cnt[k]; m.userData.far = far[k]; m.visible = cnt[k] > 0;                 // nearest first: the shadow maps draw no more of them than they can hold
      for (const a of ['aP', 'aA', 'aC']) m.geometry.attributes[a].needsUpdate = true; }); U.uNear.value.set(eye.x, eye.z, rad, 0);
  }
}
