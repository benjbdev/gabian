// Light, haze and shadows shared by every material in the city.
//
// Units: the sun and the sky are given as irradiance over pi, so a matt surface shows albedo * light.
// For materials:  lit(albedo, n, wp, shadow(wp, n), ao, gloss)              matt, with an optional glassy coat
//                 pbr(albedo, roughness, metalness, n, wp, shadow(wp, n), ao)  stone, paint, metal, plastic, skin, cloth
//                 leafLit(albedo, n, wp, sh, ao)                                 thin things the sun shines through: foliage, awnings, parasols, sails
//                 envSpec(r, roughness, wp)                                   what a mirror sees: sky, skyline, ground
//                 bumpN(n, wp, height, strength)                               a normal from any procedural height
import * as THREE from 'three';
import { airSteps, skyTex } from './env.js';

export const U = {
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
  uAmb: { value: new THREE.Color() }, uBounce: { value: new THREE.Color() }, uCld: { value: new THREE.Color() },
  uNight: { value: 0 }, uTime: { value: 0 }, uHaze: { value: 1 / 21000 }, uEye: { value: new THREE.Vector3() },
  uSky: { value: skyTex }, uSunH: { value: new THREE.Vector2(0, 1) }, uShc: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) }, uTown: { value: 1 },
  uSh0: { value: null }, uSh1: { value: null }, uSh2: { value: null }, uShD: { value: null }, uShDeep: { value: 1800 },
  uShM: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] }, uShT: { value: new THREE.Vector3(1, 1, 1) }, uShOn: { value: 1 },
  uGI: { value: null }, uGIz: { value: null }, uPVP: { value: new THREE.Matrix4() }, uGIon: { value: 0 }, uPrev: { value: null }, uJit: { value: 0 },      // last frame's bounced light and contact shade, its depth and its camera
  uRide: { value: new THREE.Vector4(0, 0, 0, 0) }, uRideM: { value: new THREE.Matrix4() }, uRideS: { value: new THREE.Vector4(0, 0, 0, 0) },            // the player's bird: place and reach, its last move undone, where the last frame showed it (x, y, reach, depth)
  uCheap: { value: 0 },                                     // 1 when post.js saves time: fewer samples
  uNoise: { value: null },
  uNear: { value: new THREE.Vector4(0, 0, 0, 0) },          // centre x, z and radius of the detailed trees; w spare
};
/** Work to do before the scene is drawn: f(renderer, camera). */
export const hooks = [];

export const COMMON = /* glsl */`
precision highp float; precision highp sampler2DShadow;
uniform vec3 uSun, uSunCol, uZen, uHor, uGlow, uAmb, uBounce, uEye; uniform float uNight, uTime, uHaze, uJit, uTown;
uniform sampler2D uNoise, uSky; uniform vec2 uSunH;
float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }
float hash2(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx + 33.33); return fract((q.x+q.y)*q.z); }
float dither(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy + 5.588238*uJit, vec2(.06711056, .00583715)))); }      // a dither that changes every frame; the camera averages it
/** Lamplight behind a window: amber to warm white, most of it dim. a, b: two random numbers. */
vec3 lampGlow(float a, float b){ return mix(vec3(1., .37, .085), vec3(1., .62, .30), a)*(.14 + .80*b*b); }
/** Is this lamp lit yet? They come on one by one as the light goes; h: a random number, share: how many in the end. */
float lampOn(float h, float share){ return smoothstep(0., .03, share*smoothstep(.22, .95, uNight) - h); }
float acosA(float x){ float a = abs(x), r = sqrt(1. - a)*(1.5707288 + a*(-.2121144 + a*(.0742610 - .0187293*a))); return x < 0. ? 3.14159265 - r : r; }
vec2 skyUV(vec3 d){ float e = 1.5707963 - acosA(clamp(d.y, -1., 1.)), l = length(d.xz); float a = l < 1e-4 ? 1.57 : acosA(clamp(dot(d.xz, uSunH)/l, -1., 1.)); return vec2(sqrt(a/3.14159265), .5 + .5*sign(e)*sqrt(abs(e)/1.5707963)); }
vec3 skyLod(vec3 d, float lod){ return textureLod(uSky, skyUV(d), lod).rgb; }
vec3 sky(vec3 d){ return skyLod(d, 0.); }
vec3 haze(vec3 c, vec3 wp){
  vec3 v = wp - uEye; float d = length(v); vec3 n = v/max(d, 1e-3);
  float h0 = max(uEye.y, 0.), dy = v.y;                       // haze thins out with height
  float t = abs(dy) < 1. ? d*exp(-h0/900.) : d*900./dy*(exp(-h0/900.) - exp(-(h0+dy)/900.));
  vec3 T = exp(-max(t, 0.)*uHaze*vec3(.80, .97, 1.28));                       // blue is lost first, and comes back as blue air
  return c*T + skyLod(normalize(vec3(n.x, .030, n.z)), 1.)*(1. - T);
}
`;
export const SHADOW = /* glsl */`
uniform sampler2DShadow uSh0, uSh1, uSh2; uniform sampler2D uShD; uniform mat4 uShM[3]; uniform vec3 uShT; uniform float uShOn, uShDeep, uCheap;
float shTap(int i, vec3 p){ return i == 0 ? texture(uSh0, p) : i == 1 ? texture(uSh1, p) : texture(uSh2, p); }
// How much of the sun's disc a point sees. Edges are sharp at the foot of what casts them and widen with distance.
float shadow(vec3 wp, vec3 n){
  if (uShOn < .5) return 1.;
  float dit = dither(), rot = 6.2831853*dit, nl = clamp(dot(n, uSun), 0., 1.), sl = sqrt(1. - nl*nl), cs = cos(rot), sn = sin(rot); mat2 R = mat2(cs, sn, -sn, cs);
  for (int i = 0; i < 3; i++){
    float t = i == 0 ? uShT.x : i == 1 ? uShT.y : uShT.z;
    vec3 p = (uShM[i]*vec4(wp + n*t*(.7 + 1.1*sl) + uSun*t*.6, 1.)).xyz; vec2 e2 = abs(p.xy - .5); float e = max(e2.x, e2.y);
    if (e < (i == 2 ? .49 : .43 + .055*dit) && abs(p.z - .5) < .5){
      vec3 N = mat3(uShM[i])*n; float w = 1./(t*2048.); N.xy *= t*t*4194304.; N.z *= uShDeep*uShDeep;                       // the surface's own slope in the shadow map, so wide edges don't stain it
      vec2 g = abs(N.z) > 1e-5 ? clamp(-N.xy/N.z, vec2(-6./(uShDeep*w)), vec2(6./(uShDeep*w))) : vec2(0.);
      float rad = i == 0 ? .16 : i == 1 ? max(.16, t*1.1) : t*1.5;
      if (i == 0 && t < .12 && uCheap > .5) rad = max(t*.9, .035); else if (i == 0 && t < .12){
        float zb = 0., k = 0.; for (int j = 0; j < 4; j++){ float a = float(j)*2.39996, q = sqrt((float(j) + .5)/4.)*.34*w; vec2 o = R*vec2(cos(a), sin(a))*q; float z = textureLod(uShD, p.xy + o, 0.).r;
          float d = (z - p.z - dot(o, g)); if (REVSIGN*d*uShDeep > .02 + t){ zb += REVSIGN*d; k += 1.; } }
        rad = k > 0. ? clamp(zb/k*uShDeep*.0056, t*.55, .34) : t*.7; if (k < .5) return texture(uSh0, p);
      }
      float s = 0.; int n_ = i > 0 || uCheap > .5 ? 4 : 6; for (int j = 0; j < n_; j++){ float a = float(j)*2.39996, q = sqrt((float(j) + .5)/float(n_))*rad*w; vec2 o = R*vec2(cos(a), sin(a))*q; s += shTap(i, vec3(p.xy + o, p.z + dot(o, g))); }
      s /= float(n_); return i == 2 ? mix(s, 1., smoothstep(.42, .49, e)) : s;
    }
  }
  return 1.;
}
uniform sampler2D uGI, uGIz; uniform mat4 uPVP; uniform float uGIon; uniform vec3 uShc[6]; uniform vec4 uRide; uniform mat4 uRideM;
/** Light bounced from nearby surfaces (rgb) and openness to the sky (a), measured in the last frame. */
vec4 nearLight(vec3 wp){
  if (uGIon < .5) return vec4(0., 0., 0., 1.); if (distance(wp, uRide.xyz) < uRide.w) wp = (uRideM*vec4(wp, 1.)).xyz; vec4 c = uPVP*vec4(wp, 1.); vec2 u = c.xy/c.w*.5 + .5; if (c.w < .05 || any(greaterThan(abs(u - .5), vec2(.5)))) return vec4(0., 0., 0., 1.);
  float z = textureLod(uGIz, u, 0.).r; return mix(vec4(0., 0., 0., 1.), textureLod(uGI, u, 0.), smoothstep(1., .5, abs(z - c.w)/(.05 + c.w*(.02 + c.w*.0016)))); }
/** The sky's diffuse light on a surface facing n. */
vec3 skyIrr(vec3 n){ float z = dot(n.xz, uSunH), y = n.y, x2 = max(0., 1. - y*y - z*z); return max(uShc[0] + uShc[1]*y + uShc[2]*z + uShc[3]*y*z + uShc[4]*(3.*z*z - 1.) + uShc[5]*(x2 - y*y), vec3(0.)); }
/** Light thrown back by the ground and the walls opposite: strong before a sunny square, weak in a shaded lane. */
vec3 groundLight(vec3 wp, vec3 n){
  float s = .62; if (uShOn > .5 && n.y < .7 && n.y > -.95){ float di = dither(), a = 6.2831853*di; vec2 j = vec2(cos(a), sin(a)); int i = fract(di*7.31) < .5 ? 0 : 1; s = 0.; { vec3 q = wp + n*vec3(1., .3, 1.)*(i == 0 ? 3.5 : 9.) + vec3(j.x, -2.5, j.y)*(i == 0 ? 1.6 : 4.5); vec3 p = (uShM[1]*vec4(q, 1.)).xyz; vec2 e = abs(p.xy - .5);
      if (max(e.x, e.y) < .48) s = texture(uSh1, p); else { p = (uShM[2]*vec4(q, 1.)).xyz; e = abs(p.xy - .5); s = max(e.x, e.y) < .49 ? texture(uSh2, p) : .62; } } }
  return uBounce*(.5 - .5*n.y + .10*(1. - abs(n.y)))*(.42 + .95*s); }
/** All light that does not come straight from the sun, times albedo. */
vec3 ambient(vec3 alb, vec3 n, vec3 wp, float ao){
  vec4 g = nearLight(wp); float o = min(ao, 1.)*g.a; vec3 m = max(vec3(o), ((alb*2.0404 - .3324)*o - (alb*4.7951 - .6417))*o*o + (alb*2.7552 + .6903)*o);          // light that bounces on inside a corner takes its colour
  return alb*(skyIrr(n)*m + groundLight(wp, n)*mix(vec3(1.), m, .8) + g.rgb*ao); }
/** What a mirror pointing along r sees; house fronts fill the horizon up to the slope top. */
vec3 skyline(vec3 r, float rough, vec3 wp, float top){
  vec3 c = skyLod(r, rough < .22 ? rough/.22 : rough < .42 ? 1. + (rough - .22)/.2 : rough < .68 ? 2. + (rough - .42)/.26 : 3. + (rough - .68)/.32); if (top < .01) return c;
  float az = atan(r.z, r.x), k = texture(uNoise, vec2(az*.9 + wp.x*.002, wp.z*.002)).r; top *= .7 + .6*k; float t = smoothstep(top*(1.25 + rough), top*(.75 - rough*.5), r.y)*smoothstep(-.25, .02, r.y);
  return mix(c, (uSunCol*(.22 + .30*max(dot(r.xz, -uSunH), 0.))*(.15 + .85*smoothstep(.05, .5, uSun.y)) + uAmb*.7)*vec3(.40, .36, .30)*(.75 + .5*k), t*.85); }
vec3 envSpec(vec3 r, float rough, vec3 wp){ return skyline(r, rough, wp, .30*uTown*smoothstep(60., 8., wp.y)); }
vec2 envBRDF(float nv, float rough){ vec4 r = rough*vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04); float a = min(r.x*r.x, exp2(-9.28*nv))*r.x + r.y; return vec2(-1.04, 1.04)*a + r.zw; }
vec3 sunSpec(vec3 F0, float rough, vec3 n, vec3 v){ vec3 h = normalize(v + uSun); float nl = max(dot(n, uSun), 0.), nv = max(dot(n, v), 1e-3), nh = max(dot(n, h), 0.), a = max(rough*rough, .0035), a2 = a*a, d = nh*nh*(a2 - 1.) + 1.;
  float D = a2/(d*d), V = .5/(nl*sqrt(nv*nv*(1. - a2) + a2) + nv*sqrt(nl*nl*(1. - a2) + a2) + 1e-4); return min((F0 + (1. - F0)*pow(1. - clamp(dot(v, h), 0., 1.), 5.))*D*V*nl, vec3(40.)); }
vec3 pbr(vec3 alb, float rough, float metal, vec3 n, vec3 wp, float sh, float ao){
  vec3 v = normalize(uEye - wp), F0 = mix(vec3(.04), alb, metal), d = alb*(1. - metal); float nv = clamp(dot(n, v), 1e-3, 1.); vec2 b = envBRDF(nv, rough); vec3 r = reflect(-v, n);
  float so = clamp(pow(nv + ao, exp2(-16.*rough - 1.)) - 1. + ao, 0., 1.);
  return d*uSunCol*max(dot(n, uSun), 0.)*sh + ambient(d, n, wp, ao) + uSunCol*sh*sunSpec(F0, rough, n, v) + envSpec(r, rough, wp)*(F0*b.x + b.y)*so; }
// matt; ao darkens the sky's light only; gloss lays a smooth clear coat on top
vec3 lit(vec3 alb, vec3 n, vec3 wp, float sh, float ao, float gloss){
  vec3 c = alb*uSunCol*max(dot(n, uSun), 0.)*sh + ambient(alb, n, wp, ao);
  if (gloss > 0.){ vec3 v = normalize(uEye - wp); float ro = mix(.42, .10, clamp(gloss*1.6, 0., 1.)), k = min(1., gloss*2.6); vec2 b = envBRDF(max(dot(n, v), 1e-3), ro);
    c += k*(uSunCol*sh*sunSpec(vec3(.04), ro, n, v) + envSpec(reflect(-v, n), ro, wp)*(.04*b.x + b.y)*ao); }
  return c;
}
/** Thin and seen from both sides: the sun shines through. sh as for lit; n on the viewer's side. */
vec3 leafLit(vec3 alb, vec3 n, vec3 wp, float sh, float ao){
  float d = dot(n, uSun); vec3 v = normalize(uEye - wp), thr = alb*alb/(dot(alb, vec3(.34)) + .02)*vec3(1.15, 1.25, .55); float f = pow(max(dot(-v, uSun), 0.), 6.);
  return uSunCol*sh*(alb*max(d, 0.) + thr*(max(-d, 0.)*.85 + .10)*(1. + f)) + ambient(alb, n, wp, ao) + thr*skyIrr(-n)*.35*ao; }
vec3 bumpN(vec3 n, vec3 wp, float h, float k){ vec3 dx = dFdx(wp), dy = dFdy(wp), a = cross(dy, n), b = cross(n, dx); float d = dot(dx, a); vec3 g = sign(d)*(dFdx(h)*a + dFdy(h)*b); return normalize(abs(d)*n - k*g + 1e-9); }
`;

const FS_DEPTH = 'precision highp float; out vec4 o; void main(){ o = vec4(gl_FragCoord.z); }';
// a cut-out's own depth shader, with the depth written out as well
const withZ = fs => { const o = (fs.match(/out\s+(?:\w+\s+)?vec4\s+(\w+)/) || [])[1]; return o ? fs.replace(/void\s+main\s*\(\s*\)/, 'void main_()') + `\nvoid main(){ main_(); ${o} = vec4(gl_FragCoord.z); }` : fs; };
let REV = 1;
/** A material and its shadow-casting twin from one vertex shader. The vertex shader must set gl_Position from viewMatrix and projectionMatrix. */
/** moving: a GLSL condition that is true on things that travel through the scene; they leave alpha 4 (their output must be `out vec4 o`), and post.js then trusts the past less there. */
export function makeMaterial({ moving = '', vs, fs, uniforms = {}, defines = {}, side = THREE.FrontSide, depthFs = null, shadowSide, ...rest }) {
  const u = { ...U, ...uniforms }; if (moving) fs = fs.replace(/void\s+main\s*\(\s*\)/, 'void main_()') + `\nvoid main(){ main_(); if (o.a > .97 && (${moving})) o.a = 4.; }`;
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;\n' + vs, fragmentShader: COMMON + SHADOW + fs, uniforms: u, defines: { REVSIGN: REV > 0 ? '1.' : '-1.', ...defines }, side, ...rest });
  m.userData.depth = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;\n' + vs, fragmentShader: depthFs ? COMMON + withZ(depthFs) : FS_DEPTH, uniforms: u,
    defines: { ...defines, DEPTH: 1 }, side: shadowSide ?? THREE.DoubleSide });
  return m;
}

const SIZE = 2048, BIAS = new THREE.Matrix4(), PM = new THREE.Matrix4(), FR = new THREE.Frustum(), BOX = new THREE.Scene(); BOX.matrixWorldAutoUpdate = false;
/** Reach in metres of one copy of an instanced model, Infinity for anything else. */
function small(m) { const g = m.geometry; if (!g.isInstancedBufferGeometry || m.frustumCulled) return Infinity; let r = g.userData.reach; if (r === undefined) { const p = g.attributes.position; r = Infinity; if (p && p.itemSize === 3 && !g.attributes.aP) { r = 0; for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getX(i), p.getY(i), p.getZ(i))); r = r > .01 ? r : Infinity; } g.userData.reach = r; } return r; }
export class Shadows {
  constructor(renderer) {
    this.r = renderer; this.rev = renderer.state.buffers.depth.getReversed(); REV = this.rev ? 1 : -1; this.casters = new Set(); this.frame = 0; this.key = [null, null, null]; this.job = null;
    const [c0, c1, c2, back] = [0, 1, 2, 2].map((i, n) => {
      const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, i ? { format: THREE.RedFormat, type: THREE.UnsignedByteType } : { format: THREE.RedFormat, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      const d = rt.depthTexture = new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType);
      d.compareFunction = this.rev ? THREE.GreaterEqualCompare : THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); cam.matrixAutoUpdate = true; cam.layers.set(1);
      if (n < 3) U['uSh' + i].value = d; if (!i) U.uShD.value = rt.texture; return { rt, cam };
    }); this.c = [c0, c1, c2]; this.back = back;
  }
  add(m) { m.layers.enable(1); this.casters.add(m); }
  remove(m) { this.casters.delete(m); }
  update(scene, eye, dir, height, sunMoved) {
    this.frame++; if (U.uShOn.value < .5) return;
    const k = Math.max(1, height / 38), R = [34 * k, 170 * k, 900 * Math.sqrt(k) + 260 * k].map(v => Math.min(v, 5200));
    const f = new THREE.Vector3(dir.x, 0, dir.z); if (f.lengthSq() < 1e-6) f.x = 1; f.normalize();
    const down = Math.max(0, -dir.y), sun = U.uSun.value, todo = [];
    // The near map is drawn every frame close to the ground and less often higher up; the two far ones when the eye or the sun has moved enough, never both in one frame.
    const slow = U.uCheap.value ? 2 : 1, every = [height < 7 ? 1 : height < 22 ? 2 : 3, 5 * slow, 60];
    for (let i = 0; i < 3; i++) {
      if (i === 2 && this.job && !sunMoved) continue; let { cam } = this.c[i]; const r = Math.pow(2, Math.ceil(Math.log2(R[i]) * 4) / 4), reach = Math.min(height / Math.max(down, .15), r * .8);
      const p = eye.clone().addScaledVector(f, Math.max(r * .72 * (1 - down), Math.min(reach, r * .5) * down)); p.y = Math.max(0, eye.y - height);
      const k = this.key[i]; if (k && k.r === r) { const go = k.p.distanceTo(p) / r, turn = k.sun.angleTo(sun), age = this.frame - k.at; if (go < [.04, .03 * slow, .07][i] && turn < [.01, .006, .008][i] && age < every[i]) continue; if (i === 2 && todo.includes(1) && go < .12 && turn < .02) continue; }
      const slowly = i === 2 && k && !sunMoved && k.p.distanceTo(p) < r * .4 && k.sun.angleTo(sun) < .03; if (i === 2) { this.job = null; if (slowly) cam = this.back.cam; }                 // the wide map is drawn on a second sheet, a part a frame, and shown when done
      const deep = Math.max(r * 2, 900); if (!i) U.uShDeep.value = deep * 2; cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.near = 0; cam.far = deep * 2; cam.up.set(0, 1, 0);
      cam.position.copy(p).addScaledVector(sun, deep); cam.lookAt(p); cam.updateMatrixWorld();
      const q = p.clone().applyMatrix4(cam.matrixWorldInverse), t = 2 * r / SIZE, off = new THREE.Vector3(q.x - Math.round(q.x / t) * t, q.y - Math.round(q.y / t) * t, 0);
      // snap to whole texels so edges don't crawl: measure the world origin instead of p
      const w = new THREE.Vector3().applyMatrix4(cam.matrixWorldInverse); off.set(w.x - Math.round(w.x / t) * t, w.y - Math.round(w.y / t) * t, 0).applyQuaternion(cam.quaternion);
      cam.position.add(off); cam.updateMatrixWorld(); cam._reversedDepth = this.rev; cam.updateProjectionMatrix();
      const key = { p, r, sun: sun.clone(), at: this.frame }, M = slowly ? new THREE.Matrix4() : U.uShM.value[i]; if (slowly) this.job = { ...this.back, key, M, t, fresh: true, left: new Set(this.casters) }; else { this.key[i] = key; U.uShT.value.setComponent(i, t); todo.push(i); }
      if (this.rev) BIAS.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, 1, 0, 0, 0, 0, 1); else BIAS.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
      M.copy(BIAS).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    }
    if (!this.job) { if (!todo.length) return; } else if (todo.includes(1) || !todo.length && this.frame & 1 && slow > 1) { if (!todo.length) return; } else todo.push(3);
    scene.updateMatrixWorld(); const old = [0, 1, 2].map(i => U['uSh' + i].value), raw = U.uShD.value, ren = this.r; for (let i = 0; i < 3; i++) U['uSh' + i].value = null; U.uShD.value = null; ren.setClearColor(0, 0);
    const shown = m => { for (let o = m; o; o = o.parent) if (!o.visible) return false; return true; };
    for (const i of todo) { const J = i === 3 ? this.job : null, { rt, cam } = J || this.c[i], key = J ? J.key : this.key[i], t = J ? J.t : U.uShT.value.getComponent(i), least = t * [0, 2.6, 1.9, 1.9][i], reach = Math.hypot(key.p.x - eye.x, key.p.z - eye.z) + key.r * 1.45 + 28, kids = [], undo = [];
      const f = FR.setFromProjectionMatrix(PM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth); let load = 0;
      for (const m of J ? J.left : this.casters) {
        if (J) { if (load > 6e5) break; J.left.delete(m); if (!this.casters.has(m)) continue; }
        if (!shown(m) || small(m) < least) continue; let g = m.geometry; if (m.frustumCulled && !f.intersectsObject(m)) continue;                                                       // what would cover a texel or two casts nothing worth drawing
        undo.push(m, m.material, g, g.instanceCount); m.material = m.material.userData.depth; if (i > 1 && m.userData.shade) g = m.geometry = m.userData.shade;
        const far = m.userData.far; if (far && far.length === g.instanceCount) { let n = far.length; while (n && far[n - 1] > reach) n--; g.instanceCount = n; }
        load += Math.min(g.drawRange.count, g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3 * (g.isInstancedBufferGeometry ? g.instanceCount : 1) + 4e3; kids.push(m); }
      BOX.children = kids; ren.setRenderTarget(rt); if (!J || J.fresh) ren.clear(); if (J) J.fresh = false; const nest = kids.filter(m => m.children.length).map(m => [m, m.children]); for (const n of nest) n[0].children = []; ren.render(BOX, cam); for (const n of nest) n[0].children = n[1];
      for (let k = 0; k < undo.length; k += 4) { const m = undo[k]; if (undo[k + 3] !== undefined) undo[k + 2].instanceCount = undo[k + 3]; m.material = undo[k + 1]; m.geometry = undo[k + 2]; }
      if (J && !J.left.size) { this.back = this.c[2]; this.c[2] = { rt, cam }; this.key[2] = key; old[2] = rt.depthTexture; U.uShM.value[2].copy(J.M); U.uShT.value.setComponent(2, t); this.job = null; } }
    BOX.children = []; for (let i = 0; i < 3; i++) U['uSh' + i].value = old[i]; U.uShD.value = raw; ren.setRenderTarget(null);
  }
}

// ---------------------------------------------------------------- the hour
const st = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let job = null, later = null; hooks.push(() => { if (!job) return; const t = performance.now(); let q; do q = job.next(); while (!q.done && performance.now() - t < .7); if (q.done) { job = null; later(q.value); } });
function use(L, d, night, moon) {
  const dusk = 1 + 1.6 * st(3, -4, d) * (1 - st(-4, -7, d)), k = st(-1.5, -5, d), grey = c => { const m = (c[0] + c[1] + c[2]) / 3; return c.map(v => (v * .80 + m * .20) * 1.22); };          // light clouds and dusty air whiten the skylight a little
  const col = (u, c, f = 1) => U[u].value.setRGB(c[0] * f, c[1] * f, c[2] * f);
  if (moon) U.uSunCol.value.setRGB(.034, .042, .058).multiplyScalar(k); else col('uSunCol', L.sun, st(-1.5, .6, d)); col('uCld', L.cloud); U.uCld.value.r += .030 * night; U.uCld.value.g += .021 * night; U.uCld.value.b += .015 * night;
  col('uHor', L.hor); col('uZen', L.zen); U.uGlow.value.setRGB(0, 0, 0); col('uAmb', grey(L.up), dusk); col('uBounce', L.down, dusk);
  [0, 1, 2, 5, 6, 8].forEach((q, i) => { const c = q ? L.sh[q].map(v => v * 1.22) : grey(L.sh[0]); U.uShc.value[i].set(c[0], c[1], c[2]).multiplyScalar(dusk); });
}
let built = 99;
export function setHour(h) {
  const lat = 43.3 * Math.PI / 180, dec = 17 * Math.PI / 180, H = (h - 13.65) / 24 * Math.PI * 2;      // early August, solar noon at 13:39
  const sy = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), d = Math.asin(sy) * 180 / Math.PI;
  const E = -Math.cos(dec) * Math.sin(H), N = Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(H), l = Math.hypot(E, N);
  const night = st(6, -5, d);
  U.uSunH.value.set(E / l, -N / l); U.uNight.value = night; const moon = d < -1.5;
  if (moon) U.uSun.value.set(.45, .62, .64).normalize(); else U.uSun.value.set(E, Math.max(sy, .035), -N).normalize();
  // the sky itself takes about ten milliseconds to work out: a small move of the sun is spread over many frames
  if (Math.abs(built - d) < .10) return d; const far = Math.abs(built - d) > .8; if (!far && job) return d; built = d; job = airSteps(sy, night);
  if (far) { let q; while (!(q = job.next()).done); job = null; use(q.value, d, night, moon); } else later = L => use(L, d, night, moon);
  return d;
}

/** Tiling noise: r soft, g fine, b blotches, a grain. */
export function makeNoise(renderer) {
  const N = 256, d = new Uint8Array(N * N * 4);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const val = (f) => { const g = new Float32Array(f * f).map(rnd); return (x, y) => { x = x / N * f; y = y / N * f; const i = x | 0, j = y | 0, u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), q = (p, r) => g[(r % f) * f + p % f];
    return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; }; };
  const fbm = (f, o) => { const l = []; for (let k = 0; k < o; k++) l.push(val(f << k)); return (x, y) => { let r = 0, w = .5, t = 0; for (const g of l) { r += g(x, y) * w; t += w; w *= .55; } return r / t; }; };
  const a = fbm(4, 5), b = fbm(16, 4), c = fbm(8, 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, k = v => Math.max(0, Math.min(255, ((v - .5) * 1.7 + .5) * 255)); d[i] = k(a(x, y)); d[i + 1] = k(b(x, y)); d[i + 2] = k(c(x, y)); d[i + 3] = rnd() * 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  U.uNoise.value = t; return t;
}
