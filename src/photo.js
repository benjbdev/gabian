// Real facades round the Vieux-Port: open street photos, straightened, laid on real relief measured from the same photos (tools/relief.py, model.py, atlas.py).
// A front is a run of coplanar wall. Its record: o origin, u along, n outwards, y0/yt bottom and top of its picture, runs of wall with their own top line,
// openings (windows, loggias, doors, shops) that go in, and parts (ledges, balconies, shutters, awnings) that stand out.
import * as THREE from 'three';
import { makeMaterial, U } from './shading.js';
import { cutWalls, ROOM } from './facade.js';
import { M } from './sheet.js';
import { stream } from './stream.js';

const VS = /* glsl */`
in vec3 aN; in vec2 aT; in vec4 aR; in vec4 aC; out vec3 vW; out vec3 vN; out vec2 vT; flat out vec4 vR; out vec4 vC; out vec2 vL; in vec2 aL;
void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; vN = aN; vT = aT; vR = aR; vC = aC; vL = aL; gl_Position = projectionMatrix*viewMatrix*w; }`;
const IRON = /* glsl */`
// wrought iron as cover: p.x along, p.y up, both in metres; h the height of the rail; k picks the pattern
float ring(vec2 p, float r, float w){ return abs(length(p) - r) - w; }
float iron(vec2 p, float h, float k){
  float d = min(abs(p.y - h + .02) - .022, min(abs(p.y - .06) - .012, abs(p.y - h + .13) - .008)), e;
  if (k < .5){ float x = abs(fract(p.x/.115) - .5)*.115; d = min(d, max(x - .0075, max(p.y - h, .05 - p.y))); }
  else {
    float c = .36, x = (fract(p.x/c) - .5)*c, a = abs(x), m = h*.5 - .03; e = min(a - .007, abs(a - c*.5) - .007); d = min(d, max(e, max(p.y - h, .05 - p.y)));
    vec2 q = vec2(a - .09, p.y - m); e = min(ring(q, .078, .006), ring(q - vec2(0., .158), .06, .006)); e = min(e, ring(q + vec2(0., .158), .06, .006)); e = min(e, ring(q, .032, .008));
    if (k > 1.5) e = min(e, abs(abs(q.y)*.7 + abs(q.x)*1.1 - .10)*.8 - .006); d = min(d, max(e, max(p.y - h + .1, .07 - p.y)));
    d = min(d, ring(vec2(a - .045, p.y - h + .075), .034, .005)); d = min(d, ring(vec2(a - .135, p.y - h + .075), .034, .005));
  }
  return d;
}
float ironCover(vec2 p, float h, float k){ vec2 f = fwidth(p); float w = max(max(f.x, f.y)*.75, .0008), c = clamp(.5 - iron(p, h, k)/w, 0., 1.); return mix(c, k < .5 ? .22 : .42, smoothstep(.03, .10, w)); }`;
const FS = /* glsl */`
in vec3 vW; in vec3 vN; in vec2 vT; flat in vec4 vR; in vec4 vC; in vec2 vL; out vec4 o; uniform sampler2D uPage, uDet; uniform vec4 uRect; uniform vec2 uTexel;
vec3 pic(vec2 t){ return texture(uPage, uRect.xy + t*uRect.zw).rgb; }
float lum(vec3 c){ return dot(c, vec3(.3, .6, .1)); }
${ROOM}
void main(){
  int m = int(vC.a*255. + .5); vec3 n = normalize(vN), v = uEye - vW; float dist = length(v); v /= dist; if (dot(n, v) < 0. && m == ${M.cloth}) n = -n; vec2 px2 = fwidth(vL); float px = max(px2.x, px2.y);
  vec3 a = pic(vT); float ao = 1., gloss = 0., near = smoothstep(.022, .005, px), sun = 1.; vec3 em = vec3(0.); vec3 T = vec3(n.z, 0., -n.x); T = dot(T, T) > .01 ? normalize(T) : vec3(1., 0., 0.); vec3 B = cross(n, T);
  bool photo = m <= ${M.back} || m == ${M.door};
  if (photo && near > .01){                                              // the photo's own light and dark, read as small relief
    vec2 e = uTexel; float l0 = lum(a), hx = lum(pic(vT + vec2(e.x, 0.))) - lum(pic(vT - vec2(e.x, 0.))), hy = lum(pic(vT - vec2(0., e.y))) - lum(pic(vT + vec2(0., e.y))); float k = (m == ${M.wall} ? 1.1 : .5)/(l0 + .12)*near;
    n = normalize(n - clamp(hx*k, -.55, .55)*T - clamp(hy*k, -.55, .55)*B);
  }
  if (m == ${M.wall} || m == ${M.solid}){                                 // grain finer than the photo
    if (m == ${M.solid}) a = vC.rgb*(.86 + .28*texture(uNoise, vL*.7).g);
    vec4 d = texture(uDet, vL/1.6), d2 = texture(uDet, vL.yx/.43 + .3); float k = smoothstep(.02, .004, px); a *= 1. + ((d.b - .5)*.55 + (d2.b - .5)*.35)*k; vec2 nd = ((d.xy - .5)*1.3 + (d2.xy - .5)*.8)*k; n = normalize(n + nd.x*T + nd.y*B);
  } else if (m == ${M.pane} || m == ${M.back} || m == ${M.door}){
    float l = lum(a), gl = m == ${M.pane} ? smoothstep(.30, .12, l) : m == ${M.back} ? smoothstep(.10, .03, l)*.45 : 0.; vec3 gn = normalize(vN); float wob = texture(uNoise, vW.xz*.35 + vW.y*.21).r - .5; vec3 r = reflect(-v, normalize(gn + vec3(wob*.02, wob*.015, 0.)));
    float f = .04 + .96*pow(1. - max(dot(gn, v), 0.), 5.); em += envSpec(r, .06, vW)*f*gl + uSunCol*shadow(vW, gn)*sunSpec(vec3(.04), .07, gn, v)*gl; n = mix(n, gn, gl); a *= 1. - .25*gl;
    float on = step(hash1(vR.w*7.13 + floor(uTime/61. + vR.w*9.)), .20)*smoothstep(.25, 1., uNight), h4 = hash1(vR.w + 4.); vec2 q = vL/max(vR.yz, vec2(.1));   // a few rooms with their lamp on, warm and uneven, half drawn curtains
    if (m != ${M.door} && on > 0.){ float cu = smoothstep(.12 + .3*h4, .42 + .06*h4, abs(q.x - .5) + .012*sin(vL.x*46.)), lampy = exp(-3.2*length((q - vec2(.3 + .4*h4, .72))*vec2(.8, 1.1))); em += on*mix(vec3(1., .52, .20), vec3(1., .74, .46), h4)*(.035 + .30*lampy + .10*cu)*(.35 + 1.1*min(a, .8))*(.5 + .8*hash1(vR.w + 8.))*(m == ${M.back} ? .55 : 1.); }
    ao = .9;
  } else if (m == ${M.shop}){                                             // shop glass in a slim frame
    vec2 s = vR.yz, q = vL; float bays = max(1., floor(s.x/1.35 + .5)), bw = s.x/bays, x = mod(q.x, bw), bi = floor(q.x/bw), dr = step(abs(bi - floor(bays*hash1(vR.w))), .1), tr = s.y > 2.7 ? 2.25 : 9.;
    vec2 e = max(px2, vec2(.002)); float fr = clamp((.045 + .02*dr - min(x, bw - x))/e.x + .5, 0., 1.); fr = max(fr, clamp((.06 - min(s.y - q.y, 9.))/e.y + .5, 0., 1.)); fr = max(fr, clamp((mix(.42, .16, dr) - q.y)/e.y + .5, 0., 1.)); fr = max(fr, clamp((.035 - abs(q.y - tr))/e.y + .5, 0., 1.));
    float hd = dr*clamp((.018 - abs(x - bw*.82))/e.x + .5, 0., 1.)*step(.95, q.y)*step(q.y, 1.35); vec3 vi = -v, d = vec3(dot(vi, T), vi.y, -dot(vi, normalize(vN))); vec3 rc = room(q, s, normalize(d), vR.w, smoothstep(.2, .9, uNight)); 
    vec3 r = reflect(-v, normalize(vN)); float f = .05 + .95*pow(1. - max(dot(normalize(vN), v), 0.), 5.); vec3 sk = envSpec(r, .05, vW); em = (rc*(1. - f)*.95 + sk*f)*(1. - fr);
    float hf = hash1(vR.w*3.7 + 1.); vec3 fc = hf < .3 ? vC.rgb*.5 : hf < .5 ? vec3(.05, .09, .075) : hf < .68 ? vec3(.17, .08, .035) : hf < .84 ? vec3(.40, .38, .34) : vec3(.12, .025, .03);
    a = fc*fr*(.8 + .3*smoothstep(0., .03, min(x, bw - x))); a = mix(a, vec3(.5, .47, .4), hd); em *= 1. - hd; gloss = .35*fr;
  } else if (m == ${M.louvre}){ float s = fract(vL.y/.058), k = smoothstep(.03, .010, px); a *= mix(1., .62 + .55*s, k); n = normalize(n + B*(s - .35)*.9*k); }
  else if (m == ${M.paint}){ float s = fract(vL.y/.058), k = smoothstep(.03, .010, px); a = vC.rgb*(.82 + .3*texture(uNoise, vL*.9 + vW.xz*.1).g)*mix(.86, .60 + .55*s, k); n = normalize(n + B*(s - .35)*.9*k); gloss = .12; }
  else if (m == ${M.leaf}){                                               // a panelled house door under a small light
    vec2 s = vR.yz, q = vL, c = vec2(s.x*.5, .8), g = vec2(abs(q.x - s.x*.5), q.y); float tr = s.y - .5, w = max(px, .002), b = 0., e = min(min(g.x - .02, s.x*.5 - .10 - g.x), min(fract(g.y/(tr/3.)) - .06, .94 - fract(g.y/(tr/3.)))*tr/3.);
    b = smoothstep(.0, .035, e); a = vC.rgb*(.75 + .35*b)*(.85 + .3*texture(uNoise, vL*vec2(2., .3)).g); if (abs(g.x) < .006 && q.y < tr) a *= .25; n = normalize(n + B*(.5 - fract(q.y/(tr/3.)))*.25*(1. - b)); gloss = .2;
    if (q.y > tr + .06 && g.x < s.x*.5 - .08 && q.y < s.y - .06){ a = vec3(.02); vec3 r = reflect(-v, normalize(vN)); em = envSpec(r, .06, vW)*(.05 + .95*pow(1. - max(dot(normalize(vN), v), 0.), 5.)) + vec3(1., .7, .4)*.12*uNight; }
  }
  else if (m == ${M.cloth}) a = vC.rgb*.55*(.9 + .2*texture(uNoise, vL*.5).r);
  else if (m == ${M.iron}){ a = vC.rgb*(.8 + .4*texture(uNoise, vL*3.).g); gloss = .25; }
  else if (m == ${M.room}){ a = vC.rgb; ao = .55; }
  ao *= vR.x;
  float sh = shadow(vW, normalize(vN)); vec3 c = (m == ${M.cloth} ? leafLit(a, n, vW, sh, ao) : m == ${M.iron} ? pbr(a, .5, .2, n, vW, sh, ao) : pbr(a, mix(.88, .35, gloss), 0., n, vW, sh, ao)) + em;
  o = vec4(haze(c, vW), 1.);
}`;
const FS_IRON = /* glsl */`
in vec3 vW; in vec3 vN; in vec2 vT; flat in vec4 vR; in vec4 vC; in vec2 vL; out vec4 o; ${IRON}
void main(){ float k = ironCover(vL, vR.y, vR.z); if (k < .02) discard; vec3 n = normalize(vN), v = normalize(uEye - vW); if (dot(n, v) < 0.) n = -n; vec3 a = vC.rgb*(.75 + .5*texture(uNoise, vL*2.3).g); o = vec4(haze(lit(a, n, vW, shadow(vW, n), 1., .2), vW), k); }`;
const DEPTH_IRON = /* glsl */`in vec3 vW; in vec3 vN; in vec2 vT; flat in vec4 vR; in vec4 vC; in vec2 vL; out vec4 o; ${IRON}
void main(){ if (ironCover(vL, vR.y, vR.z) < .22 + .5*fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))*step(.02, fwidth(vL.x))) discard; o = vec4(1.); }`;

/** The buffers of a packed sheet. */
export function sheetGeometry(p) {
  const g = new THREE.BufferGeometry(), A = (n, a, k, u) => g.setAttribute(n, new THREE.BufferAttribute(a, k, u)); A('position', p.P, 3); A('aR', p.R, 4); A('aL', p.L, 2); A('aT', p.T, 2); A('aN', p.N, 3, true); A('aC', p.C, 4, true); g.setIndex(new THREE.BufferAttribute(p.X, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(p.s[0], p.s[1], p.s[2]), p.s[3]); for (const k in g.attributes) g.attributes[k].onUpload(function () { this.array = null; }); return g;
}
const jobs = new Map(); let W = null, turn = 0;
/** Has a worker build walls: { front } or { walls }. Gives { A, I }, packed sheets. */
export const work = m => new Promise((ok, no) => { if (!W) W = [0, 1].map(() => { const w = new Worker(new URL('./dress.js', import.meta.url), { type: 'module' }); w.onmessage = e => { const j = jobs.get(e.data.id); jobs.delete(e.data.id); if (e.data.err) j[1](e.data.err); else j[0](e.data); }; return w; }); const id = ++turn; jobs.set(id, [ok, no]); W[id % W.length].postMessage({ id, ...m }); });

const ironMaterial = () => IRONMAT ||= makeMaterial({ vs: VS, fs: FS_IRON, depthFs: DEPTH_IRON, side: THREE.DoubleSide, alphaToCoverage: true,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });   // coverage from alpha, yet the alpha kept says solid
let IRONMAT = null; const uDet = { value: null };
/** The same surfaces without a photo, for facadekit.js. */
export function kitMaterials() { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); t.needsUpdate = true; return { iron: ironMaterial(), solid: makeMaterial({ vs: VS, fs: FS, uniforms: { uPage: { value: t }, uRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uTexel: { value: new THREE.Vector2(.5, .5) }, uDet } }) }; }

const PAGES = './facades/';
const loadTex = (url, srgb = true, wrap) => new Promise((ok, no) => { const l = new THREE.ImageBitmapLoader(); l.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); l.load(url, b => { const t = new THREE.Texture(b); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; stream(t).then(ok); }, undefined, no); });
export async function makePhotoWalls(scene) {
  const d = await (await fetch(PAGES + 'fronts.json')).json(), group = new THREE.Group(); scene.add(group); cutWalls(d.cover);
  const [low, det] = await Promise.all([Promise.all(Array.from({ length: d.low }, (_, i) => loadTex(`${PAGES}low${i}.webp`))), loadTex(PAGES + 'plaster.webp', false, true)]), fronts = []; uDet.value = det;
  // one material for all the pierced iron, one a front for the rest (its picture)
  const iron = ironMaterial();
  const packs = d.fronts.map(f => work({ front: f })); let k = 0;
  for (const f of d.fronts) {
    const { A, I } = await packs[k++]; if (!A) continue;
    const S = d.size, [pg, x, y, w, h] = f.low, lo = { page: low[pg], rect: new THREE.Vector4(x / S, y / d.pageH[pg], w / S, h / d.pageH[pg]), px: new THREE.Vector2(1.2 / w, 1.2 / h) }, u = { uPage: { value: lo.page }, uRect: { value: lo.rect }, uTexel: { value: lo.px }, uDet };
    const m = new THREE.Mesh(sheetGeometry(A), makeMaterial({ vs: VS, fs: FS, uniforms: u })); m.matrixAutoUpdate = false; group.add(m); const i = I ? new THREE.Mesh(sheetGeometry(I), iron) : null; if (i) { i.matrixAutoUpdate = false; group.add(i); } const c = m.geometry.boundingSphere; fronts.push({ f, m, i, u, lo, c: c.center, r: c.radius, hi: null });
  }
  const sh = globalThis.M?.shadows; if (sh) for (const q of fronts) { sh.add(q.m); if (q.i) sh.add(q.i); }
  // sharp pictures for what is near, dropped again when far
  let busy = 0, bytes = 0, tick = 0; const MAX = 330e6;
  group.userData.stream = eye => {
    if (tick++ % 12) return; for (const q of fronts) { q.d = Math.max(0, q.c.distanceTo(eye) - q.r); if (q.i) q.i.visible = q.d < 330; }
    const want = fronts.filter(q => !q.hi && !q.wait && q.d < 190).sort((a, b) => a.d - b.d);
    for (const q of want) { if (busy >= 3) break; const size = q.f.w * q.f.h * 5.34; if (bytes + size > MAX) { const far = fronts.filter(p => p.hi && p.d > q.d + 25).sort((a, b) => b.d - a.d)[0]; if (!far) break; drop(far); if (bytes + size > MAX) continue; }
      busy++; q.wait = true; bytes += size; loadTex(`${PAGES}${q.f.id}.webp`).then(t => { busy--; q.wait = false; q.hi = t; q.u.uPage.value = t; q.u.uRect.value = new THREE.Vector4(0, 0, 1, 1); q.u.uTexel.value = new THREE.Vector2(1.2 / q.f.w, 1.2 / q.f.h); }, () => { busy--; bytes -= size; }); }
    for (const q of fronts) if (q.hi && q.d > 330) drop(q);
  };
  function drop(q) { bytes -= q.f.w * q.f.h * 5.34; q.hi.image.close?.(); q.hi.dispose(); q.hi = null; q.u.uPage.value = q.lo.page; q.u.uRect.value = q.lo.rect; q.u.uTexel.value = q.lo.px; }
  const first = fronts[0]?.m; if (first) first.onBeforeRender = () => {}; group.userData.fronts = fronts; group.userData.bytes = () => bytes; streams.push(group.userData.stream); return group;
}
export const streams = [];
