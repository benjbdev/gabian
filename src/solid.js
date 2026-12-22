// Modelled things: monuments, boats, cars, people. Coloured geometry with a surface pattern per vertex.
import * as THREE from 'three';
import { makeMaterial } from './shading.js';
export const P = { plain: 0, stripe: 1, stone: 2, gold: 3, lace: 4, metal: 5, glass: 6, lead: 7, mirror: 8, sheet: 9, lamp: 10, paint: 11 };
export const SURF = /* glsl */`
vec4 surface(int m, vec3 col, vec3 vL, vec3 vW, vec3 n, out float gloss, out vec3 em){
  gloss = 0.; em = vec3(0.); vec3 a = col; float px = max(fwidth(vL.y), .001); float nz = texture(uNoise, vL.xz*.09 + vL.y*.07).r, nf = texture(uNoise, (abs(n.x) > abs(n.z) ? vL.zy : vL.xy)*.5).g; float al = 1.;
  if (m == 1){ float t = fract(vL.y/1.3); float b = clamp((min(abs(t - .5), .5) - .25)/max(px/1.3, .02) + .5, 0., 1.); a = mix(col, vec3(.17, .20, .175), mix(b, .42, smoothstep(.5, 1.2, px))*step(abs(n.y), .6)); a *= .82 + .3*nz; }
  else if (m == 2){ vec2 q = abs(n.y) > .7 ? vL.xz : vec2(abs(n.x) > abs(n.z) ? vL.z : vL.x, vL.y); vec2 s = q/vec2(1.1, .48); s.x += .5*mod(floor(s.y), 2.); vec2 e = abs(fract(s) - .5); a *= (.78 + .3*nz + .12*nf)*(1. - .28*smoothstep(.45, .5, max(e.x*.98, e.y))*smoothstep(.16, .03, px))*(1. + (hash2(floor(s)) - .5)*.16*smoothstep(.3, .1, px)); }
  else if (m == 3){ gloss = 2.6; a = col*(.9 + .2*nf); } else if (m == 5){ gloss = .55; a *= .92 + .14*nz; } else if (m == 6){ gloss = 1.6; { vec2 wi = floor(vL.xy/vec2(2.4, 3.) + vL.z*.4); em = lampGlow(hash2(wi + 5.1), hash2(wi + 2.7))*lampOn(hash2(wi), .5)*.42*(.6 + .6*fract(vL.y/3.)); } }
  else if (m == 7){ gloss = .3; a *= .8 + .35*nz; } else if (m == 8){ gloss = 3.; } else if (m == 9){ a *= .94 + .1*nz; gloss = .06; em = a*uNight*.10*vec3(.7, .85, 1.); } else if (m == 10){ em = col*(.3 + 2.5*uNight); } else if (m == 11){ gloss = .95; }
  else if (m == 4){ vec2 q = (abs(n.y) > .7 ? vL.xz : vec2(abs(n.x) > abs(n.z) ? vL.z : vL.x, vL.y))*.42; float d = 1.; vec2 i = floor(q); float d2 = 9., d1 = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){ vec2 g = i + vec2(x, y); vec2 c = g + .5 + (vec2(hash2(g), hash2(g + 31.7)) - .5)*.95; float r = length((q - c)*vec2(1.25, .72)); if (r < d1){ d2 = d1; d1 = r; } else d2 = min(d2, r); } float w = fwidth(d2 - d1) + .02; al = 1. - smoothstep(.17 - w*.5, .17 + w*.5, d2 - d1); al = mix(al, .55, smoothstep(.3, .9, w)); a *= .8 + .3*nz; }
  return vec4(a, al); }`;
export function solidMaterial({ vs, uniforms = {}, side = THREE.FrontSide, extra = '' } = {}) {
  return makeMaterial({ uniforms, side, alphaToCoverage: true,
    vs: (vs || 'in vec3 color; in float aM; out vec3 vW; out vec3 vN; out vec3 vC; out vec3 vL; flat out int vM; void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; vN = mat3(modelMatrix)*normal; vC = color; vL = position; vM = int(aM + .5); gl_Position = projectionMatrix*viewMatrix*w; }'),
    fs: SURF + `in vec3 vW; in vec3 vN; in vec3 vC; in vec3 vL; flat in int vM; out vec4 o; void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; float g; vec3 em; vec4 s = surface(vM, vC, vL, vW, n, g, em); if (s.a < .04) discard; vec3 a = s.rgb; ${extra}
      if (vM == 8){ vec3 v = normalize(vW - uEye), r = reflect(v, n); vec3 floor_ = vec3(.36, .33, .29)*(uAmb*.7 + uSunCol*.35); o = vec4(haze(mix(mix(floor_, sky(r), smoothstep(-.02, .1, r.y)), a, .12), vW), 1.); return; }
      vec3 c = lit(a, n, vW, shadow(vW, n), .72 + .28*n.y, g*.5) + em; if (vM == 6){ vec3 v = normalize(vW - uEye); c = mix(c, sky(reflect(v, n)), .28 + .5*pow(1. - abs(dot(v, n)), 3.)); } o = vec4(haze(c, vW), s.a); }` });
}
/** Collects boxes, cylinders and the like into one mesh. */
export class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.t = []; this.M = new THREE.Matrix4(); this.s = []; this.col = new THREE.Color(1, 1, 1); this.pat = 0; this.tag = 0; }
  ink(hex, pat = 0) { this.col.set(hex); this.pat = pat; return this; }
  push() { this.s.push(this.M.clone()); return this; } pop() { this.M = this.s.pop(); return this; }
  move(x, y, z) { this.M.multiply(new THREE.Matrix4().makeTranslation(x, y, z)); return this; } turn(a) { this.M.multiply(new THREE.Matrix4().makeRotationY(a)); return this; } tip(a) { this.M.multiply(new THREE.Matrix4().makeRotationX(a)); return this; } roll(a) { this.M.multiply(new THREE.Matrix4().makeRotationZ(a)); return this; } scale(x, y, z) { this.M.multiply(new THREE.Matrix4().makeScale(x, y, z)); return this; }
  add(g) { const q = g.index ? g.toNonIndexed() : g, P = q.attributes.position, N = q.attributes.normal, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(this.M), flip = this.M.determinant() < 0; for (let i = 0; i < P.count; i++) { const k = flip ? i - i % 3 + 2 - i % 3 : i; v.fromBufferAttribute(P, k).applyMatrix4(this.M); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z); this.c.push(this.col.r, this.col.g, this.col.b); this.m.push(this.pat); this.t.push(this.tag); } return this; }
  box(x, y, z, sx, sy, sz) { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y + sy / 2, z); return this.add(g); }
  cyl(x, y, z, r0, r1, h, n = 16, open = false, th = 0, len = Math.PI * 2) { const g = new THREE.CylinderGeometry(r1, r0, h, n, 1, open, th, len); g.translate(x, y + h / 2, z); return this.add(g); }
  dome(x, y, z, r, k = 1, n = 20, part = .5) { const g = new THREE.SphereGeometry(r, n, 10, 0, Math.PI * 2, 0, Math.PI * part); g.scale(1, k, 1); g.translate(x, y, z); return this.add(g); }
  ball(x, y, z, r, n = 10) { const g = new THREE.SphereGeometry(r, n, Math.max(4, n >> 1)); g.translate(x, y, z); return this.add(g); }
  gable(x, y, z, len, wid, h) { const s = new THREE.Shape(); s.moveTo(-wid / 2, 0); s.lineTo(wid / 2, 0); s.lineTo(0, h); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }); g.translate(0, 0, -len / 2); g.rotateY(Math.PI / 2); g.translate(x, y, z); return this.add(g); }
  /** Upright wall along x, facing z, pierced by round-headed openings [centre, sill, width, height to the crown]. */
  arcade(x, y, z, len, h, thick, holes) { const s = new THREE.Shape(); s.moveTo(-len / 2, 0); s.lineTo(len / 2, 0); s.lineTo(len / 2, h); s.lineTo(-len / 2, h); s.closePath(); for (const [c, b, w, t] of holes) { const q = new THREE.Path(), r = w / 2; q.moveTo(c - r, Math.max(b, .01)); q.lineTo(c - r, t - r); q.absarc(c, t - r, r, Math.PI, 0, true); q.lineTo(c + r, Math.max(b, .01)); q.closePath(); s.holes.push(q); } const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 8 }); g.translate(x, y, z - thick / 2); return this.add(g); }
  bar(a, b, r, n = 6) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), n, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); return this.add(g); }
  tri(a, b, c) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); g.computeVertexNormals(); return this.add(g); }
  quad(a, b, c, d) { this.tri(a, b, c); return this.tri(a, c, d); }
  geometry(inst) { const g = inst ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aM', new THREE.Float32BufferAttribute(this.m, 1)); g.setAttribute('aTag', new THREE.Float32BufferAttribute(this.t, 1)); g.computeBoundingSphere(); return g; }
}
