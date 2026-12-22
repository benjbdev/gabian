// Terrain, streets, quays and the hills around the city. Round the Vieux-Port the ground is paved with scanned stone laid out by a plan (tools/street.py, tools/paving.py).
import * as THREE from 'three';
import { makeMaterial, U } from './shading.js';
import { stream } from './stream.js';

const N = 129;
const grid = {};
function index(step) {
  if (grid[step]) return grid[step]; const x = [];
  for (let j = 0; j < N - 1; j += step) for (let i = 0; i < N - 1; i += step) { const a = j * N + i, b = a + step, c = a + step * N, d = c + step; x.push(a, c, b, b, c, d); }
  const sk = N * N; for (let k = 0; k < N - 1; k += step) { const e = [[k, k + step, sk + k, sk + k + step], [(N - 1) * N + k + step, (N - 1) * N + k, sk + N + k + step, sk + N + k], [(k + step) * N, k * N, sk + 2 * N + k + step, sk + 2 * N + k], [k * N + N - 1, (k + step) * N + N - 1, sk + 3 * N + k, sk + 3 * N + k + step]]; for (const [a, b, c, d] of e) x.push(a, b, c, b, d, c); }
  return grid[step] = new THREE.BufferAttribute(new Uint16Array(x), 1);
}
export function terrainGeometry(H, n, step) {
  const g = new THREE.InstancedBufferGeometry(); g.instanceCount = 1; g.setAttribute('aH', new THREE.BufferAttribute(H, 1)); g.setAttribute('aN', new THREE.BufferAttribute(n, 4)); g.setIndex(index(step));
  let lo = 1e9, hi = -1e9; for (let i = 0; i < N * N; i++) { lo = Math.min(lo, H[i]); hi = Math.max(hi, H[i]); }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(256, (lo + hi) / 2, 256), Math.hypot(362, (hi - lo) / 2 + 2)); return g;
}
export const setStep = (g, s) => { if (g.index !== index(s)) g.setIndex(index(s)); };

// ---------------------------------------------------------------- the plan of the port
/** How far the carriageway lies below the pavement, metres. */
export const KERB = .12;
const none = (n, ...v) => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1); t.needsUpdate = true; return t; }, none3 = (...v) => { const t = new THREE.DataArrayTexture(new Uint8Array(v), 1, 1, 1); t.needsUpdate = true; return t; };
const PU = { uPlan: { value: none(4, 255, 255, 255, 0) }, uLab: { value: none(4, 0, 0, 0, 0) }, uTab: { value: none(4, 0, 0, 0, 0) }, uBox: { value: new THREE.Vector4(0, 0, 0, 0) }, uPaveA: { value: none3(128, 128, 128, 255) }, uPaveN: { value: none3(128, 128, 200, 255) } };
let P = null;
/** Bilinear reading of a plan layer: 'r' metres from the kerb (negative on the road), 'w' from the water, 'b' from a wall. Clamped at 3.2 m (walls 6.4). */
export function planAt(k, x, z) {
  if (!P) return 3.2; let u = (x - P.x) / P.cell - .5, v = (z - P.z) / P.cell - .5; if (u < 0 || v < 0 || u >= P.w - 1 || v >= P.h - 1) return 3.2; const i = u | 0, j = v | 0, o = (j * P.w + i) * 4 + (k === 'r' ? 0 : k === 'w' ? 1 : 2), a = P.px, n = P.w * 4; u -= i; v -= j;
  const q = (a[o] * (1 - u) + a[o + 4] * u) * (1 - v) + (a[o + n] * (1 - u) + a[o + n + 4] * u) * v; return k === 'b' ? q / 40 : (q - 128) / 40;
}
async function strip(url, srgb) {                                  // a column of squares becomes the layers of one texture
  const b = await createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), N = b.width, L = b.height / N, d = new Uint8Array(N * N * 4 * L), c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < L; i++) { x.drawImage(b, 0, -i * N); d.set(x.getImageData(0, 0, N, N).data, i * N * N * 4); await new Promise(r => setTimeout(r)); } b.close();
  const t = new THREE.DataArrayTexture(d, N, N, L); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return stream(t);
}
export const loadStrip = strip;
/** Loads the plan and its materials; the terrain uses them from then on. */
export async function loadPlan(base = './street/') {
  const [f, a, n] = await Promise.all([fetch(base + 'ground.bin').then(r => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), strip(base + 'pave_a.webp', true), strip(base + 'pave_n.jpg')]);
  const hl = new Uint32Array(f, 0, 1)[0], h = JSON.parse(new TextDecoder().decode(new Uint8Array(f, 4, hl))), n0 = h.w * h.h, src = new Uint8Array(f, 4 + hl), px = new Uint8Array(n0 * 4), lb = new Uint8Array(n0 * 2);
  for (let c = 0; c < 6; c++) { const o = c < 4 ? px : lb, s = c < 4 ? 4 : 2, k = c < 4 ? c : c - 4; for (let j = 0, i = 0, p = c * n0; j < h.h; j++) for (let x = 0, v = 0; x < h.w; x++, i++, p++) o[i * s + k] = v = (v + src[p]) & 255; }
  const tx = (d, w, hh, fmt, type) => { const t = new THREE.DataTexture(d, w, hh, fmt, type); t.needsUpdate = true; return t; }, plan = tx(px, h.w, h.h, THREE.RGBAFormat); plan.minFilter = plan.magFilter = THREE.LinearFilter;
  const tab = new Float32Array(1024); h.tab.forEach(([d, r, p], i) => tab.set([Math.cos(d * Math.PI / 180), Math.sin(d * Math.PI / 180), r, p], i * 4));
  PU.uPlan.value = plan; PU.uLab.value = tx(lb, h.w, h.h, THREE.RGFormat); PU.uTab.value = tx(tab, 256, 1, THREE.RGBAFormat, THREE.FloatType); PU.uPaveA.value = a; PU.uPaveN.value = n; PU.uBox.value.set(h.x, h.z, h.w * h.cell, h.h * h.cell); P = { ...h, px }; return P;
}
/** GLSL: paved(p, ...) gives colour, normal and roughness of the ground at world point p. Tile sizes follow tools/paving.py. */
const PAVE = /* glsl */`
uniform sampler2D uPlan, uLab, uTab; uniform vec4 uBox; uniform mediump sampler2DArray uPaveA, uPaveN;
struct Mat { vec3 a; vec2 n; float r; };
vec3 lamps(vec2 p, float rd){ if (uNight < .2) return vec3(0.); vec2 q = p/26.; float d = length(q - floor(q + .5))*26.; return vec3(1., .58, .24)*uNight*(exp(-d*d/70.)*1.3 + .16)*smoothstep(5.5, 0., abs(rd)); }      // street lamps pooling on the ground at night
vec2 gX, gY;                                                      // how the world point moves from pixel to pixel
Mat tile(float l, vec2 uv, vec2 s, vec2 d){                        // d: bearing the tile's u axis follows
  mat2 R = mat2(d.x, -d.y, d.y, d.x); vec2 dx = R*gX/s, dy = R*gY/s; vec3 n = textureGrad(uPaveN, vec3(uv/s, l), dx, dy).rgb; Mat m; m.a = textureGrad(uPaveA, vec3(uv/s, l), dx, dy).rgb; m.n = (n.rg*2. - 1.)*mat2(d.x, -d.y, d.y, d.x); m.r = n.b; return m; }
Mat mixm(Mat a, Mat b, float t){ return Mat(mix(a.a, b.a, t), mix(a.n, b.n, t), mix(a.r, b.r, t)); }
Mat loose(float l, vec2 uv, float s, vec2 d){                      // no repeat to see: two cuts of the scan, traded by noise
  float w = smoothstep(.40, .60, texture(uNoise, uv*.043).r + .25*(texture(uNoise, uv*.31).g - .5)); vec2 e = vec2(-d.y, d.x); return mixm(tile(l, uv, vec2(s), d), tile(l, vec2(uv.y, -uv.x)*.83 + 7.3, vec2(s), e), w); }
float line(float d, float w, float px){ return clamp((w - d)/max(px, .001) + .5, 0., 1.)*min(1., 2.*w/max(px, 2.*w)); }
Mat blocks(Mat m, vec2 uv, vec2 s, float w, float px, float vary){ // joints between plain blocks
  uv.x += s.x*hash1(floor(uv.y/s.y)*7.3); vec2 q = uv/s, e = (.5 - abs(fract(q) - .5))*s; float j = max(line(e.x, w, px), line(e.y, w, px)), id = hash2(floor(q)); m.a *= 1. + (id - .5)*vary*smoothstep(.6, .15, px); float c = 1. - smoothstep(0., .03, min(e.x, e.y)); m.a *= 1. - .18*c*smoothstep(.05, .01, px); m.a = mix(m.a, vec3(.055, .05, .042), j*.85); m.r = mix(m.r, .95, j); return m; }
vec3 bearing(vec2 pu, out float pm){                               // cos, sin and road material of the stretch this point belongs to, and its pavement
  vec2 sz = uBox.zw*2., q = pu*sz - .5; ivec2 i = ivec2(floor(q)); vec2 f = q - vec2(i); vec4 w = vec4((1. - f.x)*(1. - f.y), f.x*(1. - f.y), (1. - f.x)*f.y, f.x*f.y); vec4 L, M;
  for (int k = 0; k < 4; k++){ vec2 t = texelFetch(uLab, i + ivec2(k & 1, k >> 1), 0).rg; L[k] = floor(t.r*255. + .5); M[k] = t.g + .002; }
  float best = -1e9, l = 0.; for (int k = 0; k < 4; k++){ vec4 s = mix(-M, M, vec4(equal(L, vec4(L[k])))); float v = dot(w, s); if (v > best){ best = v; l = L[k]; } }
  vec4 t = texelFetch(uTab, ivec2(int(l), 0), 0); pm = t.w; return t.xyz; }
float specks(vec2 p, float cell, float r, float odds, float px){   // trodden gum, oil spots
  vec2 q = p/cell, i = floor(q); vec4 h = vec4(hash2(i), hash2(i + 17.3), hash2(i + 41.7), hash2(i + 73.1)); vec2 c = (i + .15 + .7*h.xy)*cell; float R = r*(.5 + .8*h.z), d = length((p - c)*vec2(1., .8 + .4*h.x)); return step(h.w, odds)*clamp((R - d)/max(px, .3*R) + .5, 0., 1.)*smoothstep(2.5*r, r, px); }
/** road: 1 on the carriageway. rd, wd, bd: metres from kerb, water, wall. */
Mat paved(vec2 p, vec4 pl, bool road, float green, float far_, float px, out float ao){
  green *= smoothstep(1.7, .9, pl.a)*smoothstep(1., 1.5, pl.r);
  float rd = pl.r, wd = pl.g, bd = pl.b, ln = pl.a, pm; vec3 b = bearing((p - uBox.xy)/uBox.zw, pm); vec2 d = b.xy, o = p - vec2(200., -650.), uv = vec2(dot(o, d), dot(o, vec2(-d.y, d.x))), vu = vec2(uv.y, -uv.x), e = vec2(-d.y, d.x); Mat m; ao = 1.;
  vec4 n1 = texture(uNoise, p*.021), n2 = texture(uNoise, p*.17), n0 = texture(uNoise, p*.0043); float near = smoothstep(.10, .02, px);
  if (road){
    float hump = exp(-pow((ln - .80)/.24, 2.)), mid = exp(-ln*ln/.09)*step(.001, ln);
    if (b.z < .5){ m = loose(3., uv, 3., d); vec2 q = uv/vec2(13., 4.1); vec2 i = floor(q), f = (fract(q) - .5)*vec2(13., 4.1); float h = hash2(i + 3.1); vec2 hs = vec2(.9 + 3.2*hash2(i + 9.), .5 + 1.1*hash2(i + 5.)); vec2 g = abs(f - vec2(h - .5, hash2(i) - .5)*vec2(4., 1.2)) - hs; float pd = max(g.x, g.y);   // trenches made good
      if (h < .34){ m.a *= mix(1., .70 + .9*fract(h*37.), clamp(.5 - pd/max(px, .01), 0., 1.)); m.a *= 1. - .55*line(abs(pd), .012, px); }
      float cr = abs(texture(uNoise, uv*vec2(.05, .034)).r + .12*texture(uNoise, uv*.6).g - .56); m.a *= 1. - .6*smoothstep(.0045, .0, cr)*smoothstep(.45, .6, n2.b)*near; m.a *= (.80 + .28*n1.r + .22*n0.g)*(1. - .20*hump - .22*mid*n2.g); m.r -= .10*hump;
      float slick = specks(p + 5.3, 2.3, .11, .30, px)*step(ln, .5); m.a *= 1. - .5*slick; m.r -= .25*slick; }
    else if (b.z < 1.5){ vec2 r = vec2(uv.x, rd + .017); r.x += floor(r.y*9.)*.037; float ed = clamp((rd + .455)/max(px, .012) + .5, 0., 1.); m = tile(0., vu, vec2(2.5), e); Mat s = tile(1., r, vec2(2.), d); s.a *= vec3(.60, .60, .61); m = mixm(m, s, ed); m.a *= 1.12*(.72 + .34*n1.r + .20*n2.r + .16*n0.g); m.a *= 1. - .24*hump*(.5 + n2.g) - .22*mid*n2.b; m.r -= .16*hump; }
    else { m = tile(2., vu*vec2(3.3, 1.25) , vec2(2.4), e); m.a *= vec3(.78, .64, .51)*(.82 + .3*n1.r + .1*n2.g); m.a *= 1. - .22*hump*(.4 + n2.g); m.n *= .8; }
    ao *= 1. - .30*smoothstep(-.35, 0., rd); m.a *= 1. - .35*smoothstep(-.22, -.02, rd)*(.4 + n2.g);                                        // dirt gathers in the gutter
  } else {
    if (pm < .5){ m = loose(3., uv, 3., d); m.a *= vec3(1.92, 1.86, 1.74)*(.84 + .22*n1.r + .14*n2.g); m.n *= .8; vec2 q = uv/vec2(7., 2.3); m.a *= 1. - .16*step(hash2(floor(q)), .22); }
    else if (pm < 1.5){ vec2 q = vu; q.x += 2.4*hash1(floor(q.y/2.4)*3.7); m = tile(2., q, vec2(2.4), e); m.a *= vec3(1.10, 1.06, 1.)*(.80 + .24*n1.g + .16*n2.r + .12*n0.r); }
    else if (pm < 2.5){ vec2 q = uv; m = blocks(loose(5., q, 2.4, d), vu, vec2(.92 + .0, .46), .0045, px, .16); m.a *= (.80 + .30*n1.r + .20*n2.g); }
    else if (pm < 3.5){ m = loose(3., uv, 3., d); m.a *= vec3(1.72, 1.08, .93)*(.78 + .26*n1.r + .22*n2.g); }
    else if (pm < 4.5){ m = tile(2., vu*vec2(3.3, 1.25), vec2(2.4), e); m.a *= vec3(.92, .76, .60)*(.84 + .26*n1.r + .1*n2.g); m.n *= .8; }
    else if (pm < 5.5){ m = blocks(loose(5., uv, 2.4, d), vu, vec2(.8, .5), .004, px, .18); m.a *= vec3(1.28, 1.24, 1.18)*(.82 + .24*n1.g + .14*n2.r); }
    else { m = loose(4., uv, 2., d); vec2 q = vec2(uv.x, .4); m = blocks(m, q, vec2(1.12, 90.), .004, px, .10); m.a *= .82 + .22*n1.g + .12*n2.g; m.a *= 1. - .35*smoothstep(.10, .0, wd)*n2.r; m.a *= 1. - .45*line(abs(wd - .75), .006, px); }
    if ((pm > .5 && pm < 2.5 || pm > 3.5 && pm < 4.5) && rd < .5){ float s = abs(rd - .43), bars = line(abs(s - .048), .009, px), slot = line(s, .034, px); if (b.z > .5){ m.a = mix(m.a, vec3(.012), slot*.95); m.a = mix(m.a, vec3(.17, .165, .16), bars); m.r = mix(m.r, .4, bars); } }   // slot drain behind the kerb
    float walk = pm > 5.5 ? .25 : 1., gum = specks(p, .30, .016, .30*walk, px) + specks(p*1.01 + 9.1, .52, .021, .35*walk, px); m.a *= 1. - .5*min(gum, 1.); float st = smoothstep(.60, .80, n2.g*.6 + n1.b*.5); m.a *= 1. - .22*st;
    float spill = specks(p + 3.7, 1.9, .16, .16*walk, px); m.a *= 1. - .22*spill*(.5 + n2.g); m.r -= .1*spill;
    float w = smoothstep(3.5, 7., far_)*smoothstep(.02, .10, green + .4*(n1.b - .5))*step(pm, .5); if (w > 0.){ Mat s = loose(7., uv, 2., d); m = mixm(m, s, w); }
    float gr = smoothstep(.34, .62, green + .25*(n2.r - .5))*step(pm, .5); if (gr > 0.){ Mat s = loose(6., uv, 2., d); s.a *= .75 + .5*n1.r; s.n *= 1.4; m = mixm(m, s, gr); }
    ao *= mix(.85, 1., smoothstep(0., 1.3, bd)); m.a *= 1. - .30*smoothstep(.45, .0, bd)*(.5 + n2.r);
  }
  m.a *= 1. + .22*(texture(uNoise, p*7.3).a - .5)*smoothstep(.004, .0012, px); return m; }
`;
const VS = /* glsl */`
in float aH; in vec4 aN; out vec3 vW; out vec3 vN; flat out int vLow; uniform vec4 uBox;
void main(){ int i = gl_VertexID; vec2 g; if (i < 16641) g = vec2(float(i%129), float(i/129)); else { int k = (i - 16641)%129, s = (i - 16641)/129; float f = float(k); g = s == 0 ? vec2(f, 0.) : s == 1 ? vec2(f, 128.) : s == 2 ? vec2(0., f) : vec2(128., f); }
  vLow = gl_InstanceID; vec4 w = modelMatrix*vec4(g.x*4., aH, g.y*4., 1.); if (vLow == 1) w.y -= ${KERB}; vW = w.xyz; vN = aN.xyz/127.; gl_Position = projectionMatrix*viewMatrix*w; }`;
const FS = PAVE + /* glsl */`
in vec3 vW; in vec3 vN; flat in int vLow; out vec4 o;
uniform sampler2D uOrtho, uGround, uSea; uniform vec4 uOM; uniform vec2 uT; uniform float uHas;
void main(){
  vec2 lp = vW.xz - uT, pe = min(vW.xz - uBox.xy, uBox.xy + uBox.zw - vW.xz); float zone = uBox.z > 0. ? smoothstep(2., 22., min(pe.x, pe.y)) : 0.; vec4 pl = vec4(3.2, 3.2, 6.4, 0.); gX = dFdx(vW.xz); gY = dFdy(vW.xz);
  if (zone > 0.){ pl = texture(uPlan, (vW.xz - uBox.xy)/uBox.zw)*255.; pl = vec4((pl.rg - 128.)/40., pl.b/40., pl.a/100.); }
  float nigh = step(length(uEye - vW), 190.); if (vLow == 1 ? zone <= 0. || pl.r > .06*nigh : zone > 0. && pl.r < .13*nigh) discard;      // pavement above, carriageway below, the kerb's stones between
  float sea = (texture(uSea, (vW.xz - vec2(-5120., -5120.))/vec2(10240., 11264.)).r*255. - 128.)*.5; vec4 g = vec4(0.);
  if (uHas > .5){ g = texture(uGround, (lp + .5)/513.)*255.; sea = (g.b - 128.)/8.; }
  if (zone > 0. ? pl.g < 0. : sea < 0.) discard;
  vec3 n = normalize(vN), ph = texture(uOrtho, (vW.xz - uOM.xy)*uOM.zw).rgb; float px = max(fwidth(vW.x), fwidth(vW.z));
  vec3 a = ph*1.55 + .008; float ao = 1., rough = .9, wet = 0.;
  if (zone > 0. && uHas > .5){
    float pg = sqrt(length(gX)*length(gY)), green = g.a/255.; float mao; Mat m = paved(vW.xz, pl, vLow == 1, green, (g.r - 128.)/14., max(length(gX), length(gY))*.35 + pg*.4, mao); float k = zone*smoothstep(1.9, .8, pg), fl = smoothstep(.45, .1, pg);
    a = mix(a, m.a, k); ao = mix(1., mao*mix(.8, 1., smoothstep(0., 5., g.g/16.)), k); rough = m.r; wet = k; n = normalize(n + vec3(m.n.x, 0., m.n.y)*k*fl);
  }
  if (uHas > .5 && zone < 1.){ vec3 a0 = a; float ao0 = ao; a = ph*1.55 + .008; ao = 1.;
    float rd = (g.r - 128.)/14., bd = g.g/16., green = g.a/255.; ao = mix(.5, 1., smoothstep(0., 5., bd));
    vec4 n1 = texture(uNoise, vW.xz*.021), n2 = texture(uNoise, vW.xz*.17), n3 = texture(uNoise, vW.xz*1.3);
    float pg = sqrt(length(dFdx(vW.xz))*length(dFdy(vW.xz))); float k = smoothstep(.9, .28, pg); float fine = smoothstep(.05, .012, px);
    vec3 tint = textureLod(uOrtho, (vW.xz - uOM.xy)*uOM.zw, 5.).rgb*1.6;
    // carriageway
    vec3 asph = vec3(.128, .125, .121)*(.74 + .34*n1.r + .22*n2.g)*(1. - fine*.35*(n3.a - .5)); float patch_ = smoothstep(.60, .62, texture(uNoise, vW.xz*.009 + .3).b); asph *= 1. - .22*patch_;
    float crack = smoothstep(.018, .0, abs(texture(uNoise, vW.xz*.045).r - .5))*fine; asph *= 1. - .5*crack; asph *= mix(1., .82, smoothstep(-.7, -.05, rd));
    // pavement: pale concrete and limestone, jointed
    vec2 sl = vW.xz*mat2(.94, .34, -.34, .94)/vec2(.9, .6); sl.x += .5*mod(floor(sl.y), 2.); vec2 e = abs(fract(sl) - .5); float joint = smoothstep(.485, .5, max(e.x, e.y))*fine; float id = hash2(floor(sl));
    vec3 pav = vec3(.335, .305, .262)*(.80 + .25*n1.g + .16*n2.r)*(1. + (id - .5)*.13*fine)*(1. - .4*joint); pav *= 1. - .07*smoothstep(.62, .72, n2.b)*fine;
    vec3 yard = mix(tint*1.15 + .04, vec3(.30, .26, .205), .55)*(.75 + .3*n2.g + .2*n1.r);
    vec3 grass = mix(vec3(.095, .125, .035), vec3(.20, .18, .085), n1.b)*(.55 + .6*n2.g + .5*(n3.g - .4)*fine);
    vec3 hard = mix(pav, yard, smoothstep(3.5, 7., rd)*smoothstep(.02, .10, green + .4*(n1.b - .5)));
    vec3 land = mix(hard, grass, smoothstep(.34, .62, green + .25*(n2.r - .5)));
    float w = max(px, .012), curb = clamp((rd + w*.5)/w, 0., 1.), stone = curb*(1. - smoothstep(.17, .17 + w, rd)); vec3 c = mix(asph, land, curb); c = mix(c, vec3(.40, .37, .32)*(.8 + .3*n2.g), stone*step(green, .75));
    c *= 1. - .5*(1. - smoothstep(0., .05 + w, abs(rd + .04)))*smoothstep(.2, .05, px);
    a = mix(a, c, k); ao *= mix(1., .92, 1. - curb); a = mix(a, a0, zone); ao = mix(ao, ao0, zone);
  } else if (uHas < .5) ao = .9;
  if (n.y < .80){ vec3 rock = vec3(.46, .42, .35)*(.55 + .7*texture(uNoise, vW.xz*.11 + vW.y*.13).r); a = mix(a, mix(rock, a, .45), smoothstep(.80, .62, n.y)*smoothstep(.5, .08, px)); }
  float sh = shadow(vW, n); vec3 c = wet > 0. ? pbr(a, clamp(mix(.9, rough, wet), .3, 1.), 0., n, vW, sh, ao) : lit(a, n, vW, sh, ao, 0.);
  // street lamps pooling on the road at night
  if (uNight > .2 && uHas > .5){ float rd = (g.r - 128.)/14.; c += a*lamps(vW.xz, rd); }
  else if (uNight > .2) c += a*vec3(1., .58, .26)*uNight*.22*step(length(ph), .75);
  o = vec4(haze(c, vW), 1.);
}`;
export const terrainMaterial = (uniforms) => makeMaterial({ vs: VS, fs: FS, uniforms: { ...PU, ...uniforms } });

/** Kerb stones: aK = metres along, metres across from the road's edge, 1 for the wide pale slabs of the quays. */
export const kerbMaterial = () => makeMaterial({ uniforms: PU, vs: 'in vec3 aK; in vec2 aD; out vec3 vW; out vec3 vN; out vec3 vK; out vec2 vD; void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; vN = normal; vK = aK; vD = aD; gl_Position = projectionMatrix*viewMatrix*w; }',
  fs: PAVE + `in vec3 vW; in vec3 vN; in vec3 vK; in vec2 vD; out vec4 o; void main(){ vec3 n = normalize(vN); vec2 d = normalize(vD); gX = vec2(dFdx(vK.x), dFdx(vK.y)); gY = vec2(dFdy(vK.x), dFdy(vK.y)); float px = max(length(gX), length(gY)); float w = step(.5, vK.z);
    Mat m = loose(w > .5 ? 4. : 5., vK.xy, 2., vec2(1., 0.)); m = blocks(m, vec2(vK.x, .4), vec2(w > .5 ? 1.1 : .95, 90.), .004, px, .22); vec4 n1 = texture(uNoise, vW.xz*.06), n2 = texture(uNoise, vW.xz*.7 + vW.y); m.a *= (w > .5 ? vec3(.74, .73, .71) : vec3(1.42, 1.38, 1.30))*(.76 + .3*n1.r + .2*n2.g);
    float up = n.y; m.a *= mix(.50 + .4*n2.r, 1., smoothstep(.2, .9, up)); m.a *= 1. - .3*specks(vW.xz, .30, .016, .3, px); float rub = smoothstep(.03, .0, abs(vK.y - .012))*smoothstep(.45, .7, n1.g*.6 + n2.r*.5); m.a = mix(m.a, vec3(.05), .5*rub);
    vec3 q = vec3(d.x*m.n.x - d.y*m.n.y, 0., d.y*m.n.x + d.x*m.n.y); n = normalize(n + q*.7*up*smoothstep(.1, .02, px)); float sh = shadow(vW, n), ao = mix(.72, 1., up); o = vec4(haze(pbr(m.a, .78, 0., n, vW, sh, ao) + m.a*lamps(vW.xz, 0.)*(.4 + .6*up), vW), 1.); }` });

/** The quay walls: big blocks of limestone, weed and tar towards the water. */
export const quayMaterial = () => makeMaterial({ uniforms: PU, side: THREE.DoubleSide, vs: 'out vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
  fs: PAVE + `in vec3 vW; out vec4 o; void main(){ vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(n, uEye - vW) < 0.) n = -n; vec2 t = normalize(vec2(-n.z, n.x)), q = vec2(dot(vW.xz, t), -vW.y); gX = vec2(dFdx(q.x), dFdx(q.y)); gY = vec2(dFdy(q.x), dFdy(q.y)); float px = max(length(gX), length(gY));
    Mat m = loose(4., q, 2., vec2(1., 0.)); m = blocks(m, q + vec2(0., .1), vec2(1.3, .5), .007, px, .30); float n1 = texture(uNoise, q*.13).r, n2 = texture(uNoise, q*.8).g, run = texture(uNoise, vec2(q.x*.9, q.y*.06)).g; m.a *= .66 + .4*n1; m.a *= 1. - .4*smoothstep(.45, .75, run)*smoothstep(1.9, .7, vW.y);
    float tide = vW.y + .28*n1 + .12*n2; vec3 weed = mix(vec3(.030, .040, .016), vec3(.075, .070, .045), n2); m.a = mix(weed, m.a, smoothstep(.66, .92, tide)); m.r = mix(.35, m.r, smoothstep(.62, .9, tide)); n = normalize(n + vec3(t.x*m.n.x, -m.n.y, t.y*m.n.x)*.9); float sh = shadow(vW, n), ao = mix(.45, .8, smoothstep(.4, 1.6, vW.y)); o = vec4(haze(pbr(m.a, clamp(m.r, .3, 1.), 0., n, vW, sh, ao), vW), 1.); }` });
export { PU as PLAN, PAVE };

// ---------------------------------------------------------------- the hills
export function makeFar(fh, tex) {
  const M = 512, S = 65536, cz = 512; const g = new THREE.PlaneGeometry(S, S, M - 1, M - 1); g.rotateX(-Math.PI / 2); const p = g.attributes.position;
  for (let i = 0; i < M * M; i++) { const h = fh[i] / 4, x = ((i % M) + .5) / M * S - S / 2, z = (Math.floor(i / M) + .5) / M * S - S / 2 + cz; const inside = x > -5060 && x < 5060 && z > -5060 && z < 6080; p.setXYZ(i, x, inside ? Math.min(h, 1) - 40 : h < .6 ? -30 : h, z); }
  g.computeVertexNormals(); g.computeBoundingSphere();
  const mat = makeMaterial({ vs: 'out vec3 vW; out vec3 vN; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normal; gl_Position = projectionMatrix*viewMatrix*w; }', uniforms: { uFar: { value: tex } },
    fs: `in vec3 vW; in vec3 vN; out vec4 o; uniform sampler2D uFar; void main(){ if (vW.y < .4 || (vW.x > -5120. && vW.x < 5120. && vW.z > -5120. && vW.z < 6144.)) discard; vec3 n = normalize(vN); n = normalize(vec3(n.x*1.35, n.y, n.z*1.35)); vec3 a = texture(uFar, (vW.xz - vec2(0., 512.))/65536. + .5).rgb*1.6 + .006;
      vec3 c = lit(a, n, vW, 1., .95, 0.) + a*vec3(1., .6, .28)*uNight*.18*step(vW.y, 220.)*smoothstep(.12, .3, a.r); o = vec4(haze(c, vW), 1.); }` });
  const X = g.index.array, cells = new Map(), out = new THREE.Group(), gone = i => p.getY(i) < .4, under = i => { const x = p.getX(i), z = p.getZ(i); return x > -5120 && x < 5120 && z > -5120 && z < 6144; };
  for (let i = 0; i < X.length; i += 3) { const t = [X[i], X[i + 1], X[i + 2]]; if (t.every(gone) || t.every(under)) continue; const k = Math.floor((X[i] % M) / 64) + Math.floor(X[i] / M / 64) * 8; let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(...t); }
  for (const l of cells.values()) { const q = new THREE.BufferGeometry(); q.setAttribute('position', p); q.setAttribute('normal', g.attributes.normal); q.setIndex(l); const b = new THREE.Box3(), v = new THREE.Vector3(); for (const i of l) b.expandByPoint(v.fromBufferAttribute(p, i)); q.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); const m = new THREE.Mesh(q, mat); m.matrixAutoUpdate = false; out.add(m); } return out;
}
