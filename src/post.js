// The camera: steady anti-aliasing over time, contact shade and bounced light, glare, exposure and film.
import * as THREE from 'three';
import { U, hooks } from './shading.js';
const VS = 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const mat = (fs, u, d = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: 'precision highp float; precision highp int; precision highp sampler2D; in vec2 vUv; out vec4 o;\n' + fs, uniforms: u, defines: d, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
const val = v => ({ value: v }), v2 = () => val(new THREE.Vector2());

const LIN = /* glsl */`uniform sampler2D tD; uniform vec2 uNF; float vz(float d){
#ifdef REV
  float c = uNF.x/(uNF.y-uNF.x); return uNF.y*c/(d + c);
#else
  return uNF.x*uNF.y/(uNF.y - d*(uNF.y-uNF.x));
#endif
}
void main(){ ivec2 s = textureSize(tD, 0) - 1, p = ivec2(vUv*vec2(s + 1)) - 1; float z = 1e9; for (int i = 0; i < 4; i++) z = min(z, vz(texelFetch(tD, clamp(p + ivec2(i & 1, i >> 1), ivec2(0), s), 0).r)); o = vec4(z); }`;

// Horizon search with a 32-part mask of what is hidden (after Therrien, Levesque and Gilet, 2023): thin things shade thinly, and what hides the sky lends its own colour.
const GI = /* glsl */`uniform sampler2D tZ, tC; uniform vec2 uTan, uPx; uniform float uN; uniform int uSl;
vec3 P(vec2 u){ float z = textureLod(tZ, u, 0.).r; return vec3((u*2. - 1.)*uTan*z, z); }
float pop(uint x){ x = x - ((x >> 1u) & 0x55555555u); x = (x & 0x33333333u) + ((x >> 2u) & 0x33333333u); return float((((x + (x >> 4u)) & 0x0F0F0F0Fu)*0x01010101u) >> 24u); }
float ac(float x){ float a = abs(x), r = sqrt(max(0., 1. - a))*(1.5707288 + a*(-.2121144 + a*(.0742610 - .0187293*a))); return x < 0. ? 3.14159265 - r : r; }
void main(){
  vec3 p = P(vUv); if (p.z > 1400.){ o = vec4(0., 0., 0., 1.); return; }
  vec3 l = p - P(vUv - vec2(uPx.x, 0.)), r = P(vUv + vec2(uPx.x, 0.)) - p, d_ = p - P(vUv - vec2(0., uPx.y)), u = P(vUv + vec2(0., uPx.y)) - p, V = -normalize(p);
  vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d_.z) < abs(u.z) ? d_ : u)); if (dot(n, V) < 0.) n = -n;
  float R = clamp(p.z*.055, 1.3, 16.), h = min(R/(p.z*uTan.y)*.5, .30), dit = fract(52.9829189*fract(dot(gl_FragCoord.xy + 5.588238*uN, vec2(.06711056, .00583715)))), di2 = fract(dit*7.31 + uN*.618), th = .35 + p.z*.02;
  vec3 gi = vec3(0.); float ao = 0.; 
  for (int s = 0; s < uSl; s++){ float a = (float(s) + dit)*3.14159265/float(uSl); vec2 D = vec2(cos(a), sin(a)); vec3 D3 = vec3(D, 0.), ort = D3 - dot(D3, V)*V, ax = normalize(cross(D3, V)), pn = n - ax*dot(n, ax); float nA = sign(dot(ort, pn))*ac(clamp(dot(normalize(pn), V), -1., 1.)); uint occ = 0u;
    for (int side = -1; side < 2; side += 2) for (int j = 0; j < 5; j++){ float t = (float(j) + di2)/5.; vec2 q = vUv + float(side)*D*vec2(uTan.y/uTan.x, 1.)*h*(t*t + .012); if (any(greaterThan(abs(q - .5), vec2(.5)))) break;
      vec3 e = P(q) - p; float L = length(e); if (L > R*1.7) continue; e /= L; float f = ac(dot(e, V)), b = ac(dot(normalize(e*L - V*th), V)); vec2 w = clamp((float(side)*vec2(f, b) - nA + 1.5707963)/3.14159265, 0., 1.); if (w.x > w.y) w = w.yx;
      uint i0 = uint(w.x*31.99), c = uint(ceil((w.y - w.x)*32.)); if (dot(e, n) < .04) continue; uint m = (c >= 32u ? 0xFFFFFFFFu : ((1u << c) - 1u)) << i0, nw = m & ~occ; occ |= m; if (nw != 0u) gi += pop(nw)/32.*min(textureLod(tC, q, 0.).rgb, vec3(3.))*max(dot(n, e), 0.); }
    ao += 1. - pop(occ)/32.; }
  float k = smoothstep(900., 1400., p.z); o = vec4(gi/float(uSl)*1.35*(1. - k), mix(ao/float(uSl), 1., k)); }`;
const BLUR = /* glsl */`uniform sampler2D tA, tZ; uniform vec2 uPx; void main(){ float z = textureLod(tZ, vUv, 0.).r, w = 0.; vec4 s = vec4(0.); for (int y = -2; y < 3; y++) for (int x = -2; x < 3; x++){ vec2 q = vUv + vec2(x, y)*uPx; float k = exp(-abs(textureLod(tZ, q, 0.).r - z)/(z*.025 + .03))*(abs(x) == 2 ? .5 : 1.)*(abs(y) == 2 ? .5 : 1.); s += textureLod(tA, q, 0.)*k; w += k; } o = s/max(w, 1e-4); if (any(isnan(o)) || any(isinf(o))) o = vec4(0., 0., 0., 1.); }`;

// Each frame is taken a fraction of a pixel aside and blended with the last ones, moved to where the scene is now; what no longer matches its surroundings is dropped.
// The player's bird rides with the camera: it has a motion of its own (uRepB), and is marked in the result so that nothing behind it inherits its colour.
const TAA = /* glsl */`uniform sampler2D tC, tD, tH; uniform mat4 uRep, uRepB, uInv; uniform vec4 uRide; uniform vec2 uIn, uJ, uHs, uNF; uniform float uReset;
bool bad(float x){ return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u; }             // not a number, or endless; isnan() may be optimised away
vec3 T(vec3 c){ c = min(c, vec3(400.)); return c/(1. + max(c.r, max(c.g, c.b))); } vec3 iT(vec3 c){ return c/max(1. - max(c.r, max(c.g, c.b)), 2e-3); }
vec3 Y(vec3 c){ return vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0., -.5)), dot(c, vec3(-.25, .5, -.25))); } vec3 iY(vec3 c){ return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
vec3 hist(vec2 uv){ vec2 p = uv*uHs, c = floor(p - .5) + .5, f = p - c, w0 = f*(-.5 + f*(1. - .5*f)), w1 = 1. + f*f*(-2.5 + 1.5*f), w2 = f*(.5 + f*(2. - 1.5*f)), w3 = f*f*(-.5 + .5*f), w = w1 + w2, a = (c - 1.)/uHs, b = (c + w2/w)/uHs, d = (c + 2.)/uHs;
  vec4 s = vec4(T(textureLod(tH, b, 0.).rgb), 1.)*w.x*w.y + vec4(T(textureLod(tH, vec2(b.x, a.y), 0.).rgb), 1.)*w.x*w0.y + vec4(T(textureLod(tH, vec2(b.x, d.y), 0.).rgb), 1.)*w.x*w3.y + vec4(T(textureLod(tH, vec2(a.x, b.y), 0.).rgb), 1.)*w0.x*w.y + vec4(T(textureLod(tH, vec2(d.x, b.y), 0.).rgb), 1.)*w3.x*w.y; return max(s.rgb/s.w, 0.); }
vec3 clip(vec3 h, vec3 m, vec3 e){ vec3 d = h - m, a = abs(d)/max(e, vec3(1e-5)); float k = max(a.x, max(a.y, a.z)); return k > 1. ? m + d/k : h; }
// What the result's alpha says for the next frame: -1 the bird, else 32*kind + log2(1 + distance). Kinds: 0 the city, 1 water (drawn with alpha 0), 2 things that travel (alpha 4).
void main(){
  vec2 p = vUv*uIn; ivec2 c0 = ivec2(floor(p + uJ)), mx = ivec2(uIn) - 1; vec3 cur = vec3(0.), m1 = vec3(0.), m2 = vec3(0.); float w = 0., best = 0., near = -1., wet = 0., go = 0.; 
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++){ ivec2 c = clamp(c0 + ivec2(x, y), ivec2(0), mx); vec2 d = vec2(c) + .5 - uJ - p; float k = exp(-KERN*dot(d, d)); vec4 S = texelFetch(tC, c, 0); if (bad(S.r + S.g + S.b)) S.rgb = vec3(.02); vec3 s = Y(T(S.rgb)); wet += 1. - min(S.a, 1.); go = max(go, S.a); cur += s*k; w += k; best = max(best, k); m1 += s; m2 += s*s; float z = texelFetch(tD, c, 0).r;
#ifndef REV
    z = 1. - z;
#endif
    near = max(near, z); }
  cur /= w; m1 /= 9.; vec3 sd = sqrt(max(m2/9. - m1*m1, 0.));
#ifdef REV
  vec4 ndc = vec4(vUv*2. - 1., near, 1.); float cc = uNF.x/(uNF.y - uNF.x), z = uNF.y*cc/(near + cc);
#else
  vec4 ndc = vec4(vUv*2. - 1., 1. - near*2., 1.); float z = uNF.x*uNF.y/(uNF.y - (1. - near)*(uNF.y - uNF.x));
#endif
  vec4 q = uRep*ndc, W = uInv*ndc; vec2 pv = q.xy/q.w*.5 + .5; bool bird = uRide.w > 0. && distance(W.xyz/W.w, uRide.xyz) < uRide.w, moves = go > 1.5 && !bird; wet = bird || moves ? 0. : smoothstep(6.5, 8.8, wet); float kind = moves ? 2. : wet > .3 ? 1. : 0., mark = bird ? -1. : kind*32. + log2(1. + min(z, 60000.));
  if (uReset > .5 || q.w <= 0. || !bird && any(greaterThan(abs(pv - .5), vec2(.5)))){ o = vec4(iT(iY(cur)), mark); return; }
  vec3 h, hc; float a, mv = length((pv - vUv)*uHs), dv;
  if (bird){ vec3 e = sd + .002; h = Y(hist(pv)); hc = clip(h, m1, e); dv = length(h - hc); vec4 b = uRepB*ndc; vec2 pb = b.xy/b.w*.5 + .5; vec3 g = Y(hist(pb)), gc = clip(g, m1, e); if (length(g - gc) <= dv){ hc = gc; dv = length(g - gc); }        // feet on the ground: whichever fits
    a = mix(.14, .75, smoothstep(.02, .20, dv))*mix(.5, 1., best); }
  else {
    ivec2 g0 = ivec2(floor(pv*uHs - .5)), gm = ivec2(uHs) - 1; vec4 A; for (int i = 0; i < 4; i++) A[i] = texelFetch(tH, clamp(g0 + ivec2(i & 1, i >> 1), ivec2(0), gm), 0).a; vec4 K = floor(A/32.), L = A - K*32.; float Lp = log2(1. + min(q.w, 60000.)), f = 0.;                       // was the same thing there before?
    for (int i = 0; i < 4; i++) f += A[i] < -.5 ? 0. : kind == 1. ? (K[i] == 1. && abs(L[i] - Lp) < .30 ? 1. : 0.) : kind == 2. ? 1. : K[i] == 2. || L[i] < Lp - .22 ? 0. : 1.;
    float by = smoothstep(70., 22., z), un = 1. - min(f*.5, 1.);                                          // by: water close by, whose ripples change from frame to frame and carry no dither: it lives on the present
    vec3 e = sd*mix(moves ? .85 : 1.15, mix(mix(2.4, 1.9, clamp(mv*.2, 0., 1.)), 1.45, by), wet) + .002; h = Y(hist(pv)); hc = clip(h, m1, e); dv = length(h - hc);
    a = mix(.075, .14, clamp(mv*.06, 0., 1.))*mix(.35, 1., best); a = max(a, .24*smoothstep(12., 48., mv)*(1. - .6*wet)); a = mix(a, .35, smoothstep(.10, .45, dv)*(1. - wet)); a *= mix(1., .55, wet); a = max(a, mix(.20, .34, smoothstep(4., 24., mv))*by*wet); cur = mix(cur, m1, wet*mix(.6, .45, by));                                              // water is drawn with a dither: even it out
    if (moves) a = max(a, .62);                                                                            // cars, walkers and gulls: mostly this frame, whose edges are clean already
    if (un > 0.){ bool gone = min(min(A.x, A.y), min(A.z, A.w)) < -.5 || max(max(K.x, K.y), max(K.z, K.w)) == 2.; a = max(a, un*(kind == 1. || gone ? 1. : .5));                                   // something nearer has just moved off this spot
      if (kind == 1.){ vec3 v = m1*2.; float n = 2.; for (int i = 0; i < 8; i++){ float t = float(i)*.7854 + .3, r = i % 2 == 0 ? 2.2 : 3.8; vec4 S = texelFetch(tC, clamp(c0 + ivec2(round(vec2(cos(t)*1.6, sin(t))*r)), ivec2(0), mx), 0); if (S.a < .5){ v += Y(T(S.rgb)); n += 1.; } } cur = mix(cur, v/n, un*mix(.85, .10, by)); } else cur = mix(cur, m1, un*.35); } }
  o = vec4(iT(max(iY(mix(hc, cur, a)), 0.)), mark); if (bad(o.r + o.g + o.b)) o = vec4(m1.x == m1.x && !bad(m1.x + m1.y + m1.z) ? iT(iY(m1)) : vec3(0.), mark); }`;

const DOWN = /* glsl */`uniform sampler2D t; uniform vec2 uPx; uniform float uFirst; vec3 S(vec2 d){ vec3 c = min(textureLod(t, vUv + d*uPx, 0.).rgb, vec3(300.)); return c; }
void main(){ vec3 e = S(vec2(0.)), a = S(vec2(-1., -1.)), b = S(vec2(1., -1.)), c = S(vec2(-1., 1.)), d = S(vec2(1., 1.));
  if (uFirst > .5){ vec4 s = vec4(0.); vec3 q[5] = vec3[5](e, a, b, c, d); for (int i = 0; i < 5; i++){ float w = 1./(1. + max(q[i].r, max(q[i].g, q[i].b))*.25); s += vec4(q[i]*w, w); } o = vec4(s.rgb/s.w, 1.); return; }
  vec3 f = S(vec2(-2., 0.)) + S(vec2(2., 0.)) + S(vec2(0., -2.)) + S(vec2(0., 2.)), g = S(vec2(-2., -2.)) + S(vec2(2., -2.)) + S(vec2(-2., 2.)) + S(vec2(2., 2.)); o = vec4(e*.125 + (a + b + c + d)*.125 + f*.0625 + g*.03125, 1.); }`;
const UP = /* glsl */`uniform sampler2D t, tB; uniform vec2 uPx; uniform float uK; void main(){ vec3 c = textureLod(t, vUv, 0.).rgb*4.; for (int i = 0; i < 4; i++){ vec2 d = vec2(i & 1, i >> 1)*2. - 1.; c += textureLod(t, vUv + d*uPx, 0.).rgb + 2.*textureLod(t, vUv + (i < 2 ? vec2(d.x, 0.) : vec2(0., d.x))*uPx, 0.).rgb; } o = vec4(mix(textureLod(tB, vUv, 0.).rgb, c/16., uK), 1.); }`;
// a light meter that favours the middle and the ground, and looks away from the brightest and darkest parts
const EXPO = /* glsl */`uniform sampler2D t, tP; uniform float uBase, uK, uHi; void main(){ float s = 0., w = 0.; for (int y = 0; y < 9; y++) for (int x = 0; x < 16; x++){ vec2 q = (vec2(x, y) + .5)/vec2(16., 9.); float l = clamp(log2(dot(textureLod(t, q, 0.).rgb, vec3(.2126, .7152, .0722))*uBase + 1e-5), -5., 1.2), k = (1.2 - length((q - vec2(.5, .42))*vec2(1.1, 1.3)))*(q.y > .72 ? .45 : 1.); s += l*k; w += k; }
  float g = exp2(s/w), e = uBase*pow(clamp(.21/g, .5, uHi), .62), old = textureLod(tP, vec2(.5), 0.).r; o = vec4(old > 0. ? exp2(mix(log2(old), log2(e), uK)) : e); }`;
const OUT = /* glsl */`uniform sampler2D tC, tB, tE; uniform float uExp, uAO, uFade, uT, uNt, uShp, uRush; uniform vec3 uLk; uniform vec2 uPx, uWB;
vec3 agx(vec3 c){ c = mat3(.6274, .0691, .0164, .3293, .9195, .0880, .0433, .0113, .8956)*c; c = mat3(.856627153315983, .137318972929847, .11189821299995, .0951212405381588, .761241990602591, .0767994186031903, .0482516061458583, .101439036467562, .811302368396859)*c;
  c = clamp((log2(max(c, 1e-10)) + 12.47393)/(4.026069 + 12.47393), 0., 1.); vec3 x2 = c*c, x4 = x2*x2; c = 15.5*x4*x2 - 40.14*x4*c + 31.96*x4 - 6.868*x2*c + .4298*x2 + .1191*c - .00232;
  c = max(c, 0.); c = pow(c, vec3(uLk.x)); float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, uLk.y)*uLk.z, 0.);
  c = mat3(1.1271005818144368, -.1413297634984383, -.14132976349843826, -.11060664309660323, 1.157823702216272, -.11060664309660294, -.016493938717834573, -.016493938717834257, 1.2519364065950405)*c; c = pow(max(c, 0.), vec3(2.2)); return clamp(mat3(1.6605, -.1246, -.0182, -.5876, 1.1329, -.1006, -.0728, -.0083, 1.1187)*c, 0., 1.); }
vec3 S(vec2 d){ vec3 c = textureLod(tC, vUv + d*uPx, 0.).rgb; return c/(1. + dot(c, vec3(.3, .6, .1))); }
void main(){ vec3 e = S(vec2(0.)), a = S(vec2(0., -1.)), b = S(vec2(-1., 0.)), c = S(vec2(1., 0.)), d = S(vec2(0., 1.)), mn = min(e, min(min(a, b), min(c, d))), mx = max(e, max(max(a, b), max(c, d)));
  vec3 am = sqrt(clamp(min(mn, 1. - mx)/max(mx, 1e-4), 0., 1.)); float A = textureLod(tC, vUv, 0.).a; bool sea = A >= 32. && A < 64.; float w = -am.g*uShp*(sea ? 1.45 : 1.)*clamp((mx.g - mn.g)*22., .15, 1.); e = clamp((e + (a + b + c + d)*w)/(1. + 4.*w), mn*.9, mx*1.06); vec3 x = e/max(1. - dot(e, vec3(.3, .6, .1)), 1e-3);              // a light sharpening, as a camera does
  vec2 q = vUv - .5; float vig = .26;
  if (uRush > .01){ vec2 R = q*vec2(uPx.y/uPx.x, 1.); float k = smoothstep(.34, 1., length(R*vec2(1., q.y < 0. ? .30 : 1.))); if (sea) k *= .4;                      // the water keeps its ripples vig += .12*uRush;                                    // a burst of speed: the picture streams past at its edges, the middle stays sharp
    if (k > 0.){ float j = fract(52.9829189*fract(dot(gl_FragCoord.xy + 5.588238*uT, vec2(.06711056, .00583715)))); vec3 b = vec3(0.); for (int i = 0; i < 6; i++){ vec3 c = textureLod(tC, .5 + q*(1. - .09*uRush*k*(float(i) + j)/6.), 0.).rgb; b += c/(1. + dot(c, vec3(.3, .6, .1))); } b /= 6.; x = mix(x, b/max(1. - dot(b, vec3(.3, .6, .1)), 1e-3), min(1., k*uRush*7.)); } }
  vec3 g = textureLod(tB, vUv, 0.).rgb; float ev = uExp*textureLod(tE, vec2(.5), 0.).r; x = mix(x, g, .045); x *= ev*(1. - dot(q, q)*vig);
  x *= pow(clamp(dot(g, vec3(.2126, .7152, .0722))*ev/.34, .10, 5.), -.15*(1. - uNt));                                           // dodge and burn: large shaded parts open up, large bright parts keep their colour
  x *= vec3(uWB.x, 1., uWB.y);
  x = agx(x); float l = dot(x, vec3(.2126, .7152, .0722)); float n = fract(sin(dot(gl_FragCoord.xy + uT*13.7, vec2(12.9898, 78.233)))*43758.5453) + fract(sin(dot(gl_FragCoord.xy + uT*7.1, vec2(39.346, 11.135)))*24634.6345) - 1.;
  x = mix(12.92*x, 1.055*pow(max(x, 0.), vec3(1./2.4)) - .055, step(.0031308, x)); x += n*(.0085 + .010*uNt)*(1. - .6*l); o = vec4(x*uFade, 1.); }`;

const LEVELS = [ // drawn size, samples of bounced light (0: none), fewer samples for shadow edges and water mirrors, samples a pixel at edges
  [1, 1, 0, 4], [1, 1, 1, 2], [.92, 1, 1, 2], [.88, 0, 1, 2], [.82, 0, 1, 2]];
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export class Post {
  constructor(r) {
    this.r = r; const rev = r.state.buffers.depth.getReversed(), D = rev ? { REV: 1 } : {}, H = { depthBuffer: false, type: THREE.HalfFloatType }, rt = (o = H) => new THREE.WebGLRenderTarget(4, 4, o);
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.main.depthTexture = new THREE.DepthTexture(4, 4, rev ? THREE.FloatType : THREE.UnsignedIntType);
    this.z = rt({ ...H, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.gi = rt(); this.gi2 = rt(); this.h = [rt(), rt()]; this.d = Array.from({ length: 5 }, () => rt()); this.u = Array.from({ length: 4 }, () => rt()); this.e = [0, 1].map(() => rt({ ...H, format: THREE.RedFormat }));
    const dep = val(this.main.depthTexture), nf = this.nf = v2(), tan = this.tan = v2(), z = val(this.z.texture);
    this.mLin = mat(LIN, { tD: dep, uNF: nf }, D); this.mGI = mat(GI, { tZ: z, tC: val(this.d[0].texture), uTan: tan, uPx: v2(), uN: U.uJit, uSl: val(2) }); this.mBlur = mat(BLUR, { tA: val(this.gi.texture), tZ: z, uPx: v2() });
    this.mTAA = mat(TAA, { tC: val(this.main.texture), tD: dep, tH: val(null), uRep: val(new THREE.Matrix4()), uRepB: val(new THREE.Matrix4()), uInv: val(new THREE.Matrix4()), uRide: U.uRide, uIn: v2(), uJ: v2(), uHs: v2(), uNF: nf, uReset: val(1) }, { ...D, KERN: '3.2' });
    this.mDown = mat(DOWN, { t: val(null), uPx: v2(), uFirst: val(0) }); this.mUp = mat(UP, { t: val(null), tB: val(null), uPx: v2(), uK: val(.66) }); this.mExpo = mat(EXPO, { t: val(this.d[3].texture), tP: val(null), uBase: val(.7), uHi: val(2.4), uK: val(1) });
    this.mOut = mat(OUT, { tC: val(null), tB: val(this.u[1].texture), tE: val(null), uExp: val(1), uAO: val(1), uFade: val(1), uT: val(0), uNt: U.uNight, uPx: v2(), uWB: val(new THREE.Vector2(.965, 1.05)), uShp: val(.17), uRush: val(0), uLk: val(new THREE.Vector3(1.40, 1.35, 1.07)) }, {});
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene(); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mOut); this.q.frustumCulled = false; this.q.matrixAutoUpdate = false; this.scene.add(this.q);
    this.n = 0; this.reset = true; this.level = 0; this.vp = new THREE.Matrix4(); this.last = 0; this.dts = []; this.good = 0; this.wait = 3; this.calm = 0; this.ev = 1.12; this.rush = 0;                               // 0..1, set from outside: how hard the bird is accelerating
    this.bird = new THREE.Matrix4(); const qs = typeof location === 'undefined' ? '' : location.search; this.auto = !/[?&](free|film)\b/.test(qs);
    U.uGI.value = this.gi2.texture; U.uGIz.value = this.z.texture;
  }
  size(w, h) { this.w = w; this.h_ = h; this.fit(); }
  /** Sizes every buffer. The scene is drawn at no more than about two million pixels and brought up to the screen's size over several frames. */
  fit() {
    const { w, h_: h } = this, [s, sl, cheap, m4] = LEVELS[this.level], ms = w * h > 2.6e6 ? 2 : m4, k = Math.min(1, Math.sqrt(1.75e6 / (w * h))) * s, g = Math.min(1, Math.sqrt(3.7e6 / (w * h))), iw = Math.max(8, Math.round(w * k)), ih = Math.max(8, Math.round(h * k)), hw = Math.round(w * g), hh = Math.round(h * g), a = iw >> 1, b = ih >> 1;
    const fresh = hw !== this.hw || hh !== this.hh; this.iw = iw; this.ih = ih; this.hw = hw; this.hh = hh; if (this.main.samples !== ms) { this.main.dispose(); this.main.samples = ms; } this.main.setSize(iw, ih); for (const t of [this.z, this.gi, this.gi2]) t.setSize(a, b); for (const t of this.h) t.setSize(hw, hh);
    this.d.forEach((t, i) => t.setSize(Math.max(2, hw >> i + 1), Math.max(2, hh >> i + 1))); this.u.forEach((t, i) => t.setSize(Math.max(2, hw >> i + 1), Math.max(2, hh >> i + 1)));
    this.mGI.uniforms.uPx.value.set(1 / a, 1 / b); this.mBlur.uniforms.uPx.value.set(1 / a, 1 / b); this.mGI.uniforms.uSl.value = Math.max(1, sl); this.giOn = sl > 0; U.uCheap.value = cheap; const T = this.mTAA.uniforms; T.uIn.value.set(iw, ih); T.uHs.value.set(hw, hh); this.mOut.uniforms.uPx.value.set(1 / hw, 1 / hh); this.reset ||= fresh; this.regi = true; this.flat = false;                    // a change of quality keeps the picture gathered so far
  }
  /** Draws less when frames come late: costly effects go first, size last and never below 82%. Tries more again after a calm while, and waits longer each time that proves too much. */
  pace(now) {
    const dt = now - this.last; this.last = now; if (!this.auto || window.M?.hold || document.hidden || dt > 250) return; this.dts.push(dt); if (this.dts.length < 45) return;
    const m = this.dts.sort((a, b) => a - b)[22]; this.dts = []; this.calm++;
    if (m > 18.5 && this.level < LEVELS.length - 1) { if (this.rose && this.calm < 6) this.wait = Math.min(24, this.wait * 2); this.rose = false; this.level++; this.good = this.calm = 0; this.fit(); }
    else if (m < 17.6 && this.level) { if (++this.good >= this.wait) { this.level--; this.good = this.calm = 0; this.rose = true; this.fit(); } } else this.good = 0;
    if (this.calm > 40) { this.calm = 6; this.wait = Math.max(3, this.wait / 2); }
  }
  /** The player's bird: where it is, how it moved since the last frame, and where the last frame showed it. */
  ride(vp, cam) {
    const g = window.M?.gull, on = g?.active && g.pos.distanceTo(cam.position) < 12, R = U.uRide.value, S = U.uRideS.value; if (!on) { R.w = S.z = S.w = 0; this.was = null; U.uRideM.value.identity(); return; }
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-(g.bank || 0), g.heading || 0, g.state === 'fly' ? g.pitch || 0 : 0, 'YZX')).setPosition(g.pos), old = this.was || m; U.uRideM.value.copy(m).invert().premultiply(old);
    const p = new THREE.Vector4().setFromMatrixPosition(old).setW(1).applyMatrix4(this.vp), t = this.tan.value.y; S.set(p.x / p.w * .5 + .5, p.y / p.w * .5 + .5, 1.15 / (2 * t * Math.max(p.w, .5)), p.w + 1.2); R.set(g.pos.x, g.pos.y, g.pos.z, 1.1); this.was = m;
  }
  pass(m, t) { this.q.material = m; this.r.setRenderTarget(t); this.r.render(this.scene, this.cam); }
  time(k) { // GPU cost of each part, when post.gpu is an object
    const gl = this.r.getContext(), x = this.tx ??= gl.getExtension('EXT_disjoint_timer_query_webgl2'); if (!this.gpu || !x) return; if (this.tq) { gl.endQuery(x.TIME_ELAPSED_EXT); this.tw ??= []; this.tw.push([this.tk, this.tq]); this.tq = null; }
    if (k) { this.tk = k; this.tq = gl.createQuery(); gl.beginQuery(x.TIME_ELAPSED_EXT, this.tq); } while (this.tw?.length && gl.getQueryParameter(this.tw[0][1], gl.QUERY_RESULT_AVAILABLE)) { const [n, q] = this.tw.shift(), v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); (this.gpu[n] ??= []).push(v); }
  }
  render(scene, cam) {
    const r = this.r, now = performance.now(); this.pace(now); const n = ++this.n, P = cam.projectionMatrix, u = this.mTAA.uniforms; U.uJit.value = n % 64;
    const jx = halton(n % 16 + 1, 2) - .5, jy = halton(n % 16 + 1, 3) - .5; u.uJ.value.set(jx, jy); this.nf.value.set(cam.near, cam.far); const t = Math.tan(cam.fov * Math.PI / 360); this.tan.value.set(t * cam.aspect, t);
    const vp = new THREE.Matrix4().multiplyMatrices(P, cam.matrixWorldInverse); u.uRep.value.copy(vp).invert().premultiply(this.vp); U.uGIon.value = this.reset || this.regi ? 0 : 1; this.regi = false; this.ride(vp, cam); u.uInv.value.copy(vp).invert(); u.uRepB.value.copy(this.vp).multiply(U.uRideM.value).multiply(u.uInv.value); if (!this.giOn && !this.flat) { r.setRenderTarget(this.gi2); r.setClearColor(0, 1); r.clear(); r.setClearColor(0, 0); } this.flat = !this.giOn; U.uPVP.value.copy(this.vp); U.uPrev.value = this.h[n + 1 & 1].texture;
    this.time('hooks'); for (const f of hooks) f(r, cam);
    const e8 = P.elements[8], e9 = P.elements[9]; P.elements[8] -= jx * 2 / this.iw; P.elements[9] -= jy * 2 / this.ih; cam.projectionMatrixInverse.copy(P).invert();
    this.time('scene'); r.setRenderTarget(this.main); r.clear(); r.render(scene, cam); P.elements[8] = e8; P.elements[9] = e9; cam.projectionMatrixInverse.copy(P).invert();
    this.time('taa'); this.pass(this.mLin, this.z); const H = this.h[n & 1], O = this.h[n + 1 & 1]; u.tH.value = O.texture; u.uReset.value = this.reset ? 1 : 0; this.pass(this.mTAA, H);
    this.time('glare'); const D = this.mDown.uniforms; this.d.forEach((q, i) => { const s = i ? this.d[i - 1] : H; D.t.value = s.texture; D.uPx.value.set(1 / s.width, 1 / s.height); D.uFirst.value = i ? 0 : 1; this.pass(this.mDown, q); });
    if (this.giOn) { this.time('bounce'); this.pass(this.mGI, this.gi); this.pass(this.mBlur, this.gi2); this.time('glare'); }
    const W = this.mUp.uniforms; for (let i = 3; i > 0; i--) { const s = i === 3 ? this.d[4] : this.u[i + 1];            // the finest step would not show in glare this faint
      W.t.value = s.texture; W.tB.value = this.d[i].texture; W.uPx.value.set(1 / s.width, 1 / s.height); this.pass(this.mUp, this.u[i]); }
    const X = this.mExpo.uniforms, L = c => c.r * .2126 + c.g * .7152 + c.b * .0722, I = L(U.uSunCol.value) * Math.max(U.uSun.value.y, .12) + L(U.uAmb.value);
    X.uBase.value = this.ev * Math.pow(1.95 / Math.max(I, .02), I < .5 ? .52 : .62) * (I < .5 ? 1.146 : 1) * (1 + .32 * THREE.MathUtils.smoothstep(-I, -1, -.2)) * (1 - .7 * U.uNight.value); X.uHi.value = 2.4 - 1.3 * U.uNight.value; if (this.reset || n % 3 === 0) { this.ei = (this.ei || 0) ^ 1; X.tP.value = this.e[this.ei ^ 1].texture; X.uK.value = this.reset ? 1 : 1 - Math.exp(-(now - (this.t1 || now)) / 1000 * 1.6); this.t1 = now; this.pass(this.mExpo, this.e[this.ei]); }
    this.time('film'); const F = this.mOut.uniforms; F.uT.value = n % 97; F.uRush.value = Math.min(1, Math.max(0, this.rush || 0)); const c = cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(40).add(cam.position).applyMatrix4(this.vp), px = Math.hypot(c.x * this.hw, c.y * this.hh) / 2; F.uShp.value += (.165 + .03 * Math.min(1, px / 6) * Math.max(0, 1 - px / 40) - F.uShp.value) * .1;      // moving frames lose a little edge
    F.tC.value = H.texture; F.tE.value = this.e[this.ei].texture; this.pass(this.mOut, null); this.time(null); this.vp.copy(vp); this.reset = false;
  }
}
